package io.github.yunusemrejs.antigravitymobile.data

import java.net.URI
import java.net.URLDecoder
import java.nio.charset.StandardCharsets

data class PairingPayload(
    val baseUrl: String,
    val code: String,
    val version: Int = 1,
    val fingerprint: String? = null,
    val hostName: String? = null,
)

object PairingUriParser {
    private val CROCKFORD_CODE_REGEX = Regex("^[0-9A-HJKMNP-TV-Z]{8}$")
    private val FINGERPRINT_HEX_REGEX = Regex("^[0-9a-fA-F]{16,64}$")
    private val IPV4_REGEX = Regex("^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$")

    /**
     * Parses either:
     * 1. `agmobile://pair?url=<encoded>&code=<XXXX-XXXX>&v=1&fp=<hex>&name=<encoded>`
     * 2. `https://<host>[:port]/#pair=<XXXX-XXXX>&v=1&fp=<hex>&name=<encoded>`
     *    (or `http://` ONLY for loopback, RFC1918 private IPv4, or `.local`/`.lan`/`.home.arpa`).
     */
    fun parse(rawInput: String): Result<PairingPayload> {
        val trimmed = rawInput.trim()
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("Pairing URI is empty"))
        }

        val uri = runCatching { URI(trimmed) }.getOrElse {
            return Result.failure(IllegalArgumentException("Malformed pairing URI", it))
        }

        val scheme = uri.scheme?.lowercase()
            ?: return Result.failure(IllegalArgumentException("Missing URI scheme"))

        return when (scheme) {
            "agmobile" -> parseDeepLink(uri)
            "https", "http" -> parseWebPairingUri(uri)
            else -> Result.failure(
                IllegalArgumentException("Unsupported URI scheme '$scheme'; expected agmobile, https, or local http")
            )
        }
    }

    private fun parseDeepLink(uri: URI): Result<PairingPayload> {
        val host = uri.host?.lowercase()
        if (host != "pair") {
            return Result.failure(
                IllegalArgumentException("Unsupported agmobile host '${uri.host.orEmpty()}'; expected 'pair'")
            )
        }

        val params = parseQueryString(uri.rawQuery.orEmpty())
        val rawUrl = params["url"]
            ?: return Result.failure(IllegalArgumentException("Missing 'url' parameter in agmobile://pair URI"))
        val rawCode = params["code"] ?: params["pair"]
            ?: return Result.failure(IllegalArgumentException("Missing 'code' parameter in agmobile://pair URI"))

        val baseUrl = normalizeBaseUrl(rawUrl).getOrElse { return Result.failure(it) }
        val normalizedCode = normalizePairingCode(rawCode).getOrElse { return Result.failure(it) }
        val version = parseVersion(params["v"]).getOrElse { return Result.failure(it) }
        val fingerprint = parseFingerprint(params["fp"]).getOrElse { return Result.failure(it) }
        val hostName = params["name"]?.trim()?.takeIf { it.isNotEmpty() }

        return Result.success(
            PairingPayload(
                baseUrl = baseUrl,
                code = normalizedCode,
                version = version,
                fingerprint = fingerprint,
                hostName = hostName,
            )
        )
    }

    private fun parseWebPairingUri(uri: URI): Result<PairingPayload> {
        val fragment = uri.rawFragment.orEmpty()
        val query = uri.rawQuery.orEmpty()

        val params = buildMap {
            if (query.isNotBlank()) putAll(parseQueryString(query))
            if (fragment.isNotBlank()) putAll(parseQueryString(fragment.removePrefix("?")))
        }

        val rawCode = params["pair"] ?: params["code"]
            ?: return Result.failure(IllegalArgumentException("Missing '#pair=' code in pairing URL"))

        val origin = buildOriginFromUri(uri).getOrElse { return Result.failure(it) }
        val baseUrl = normalizeBaseUrl(origin).getOrElse { return Result.failure(it) }
        val normalizedCode = normalizePairingCode(rawCode).getOrElse { return Result.failure(it) }
        val version = parseVersion(params["v"]).getOrElse { return Result.failure(it) }
        val fingerprint = parseFingerprint(params["fp"]).getOrElse { return Result.failure(it) }
        val hostName = params["name"]?.trim()?.takeIf { it.isNotEmpty() }

        return Result.success(
            PairingPayload(
                baseUrl = baseUrl,
                code = normalizedCode,
                version = version,
                fingerprint = fingerprint,
                hostName = hostName,
            )
        )
    }

    /**
     * Validates and normalizes a Bridge base URL (for both QR URIs and manual entry).
     * Rejects non-HTTP(S) schemes, embedded credentials, and cleartext HTTP to public hosts.
     */
    fun normalizeBaseUrl(rawUrl: String): Result<String> {
        val trimmed = rawUrl.trim().trimEnd('/')
        if (trimmed.isEmpty()) {
            return Result.failure(IllegalArgumentException("Bridge URL is required"))
        }

        val uri = runCatching { URI(trimmed) }.getOrElse {
            return Result.failure(IllegalArgumentException("Invalid Bridge URL", it))
        }

        val scheme = uri.scheme?.lowercase()
        if (scheme != "https" && scheme != "http") {
            return Result.failure(
                IllegalArgumentException("Bridge URL must use https:// or local LAN http://")
            )
        }

        if (!uri.rawUserInfo.isNullOrEmpty()) {
            return Result.failure(IllegalArgumentException("Embedded credentials in Bridge URL are not allowed"))
        }

        val host = uri.host?.lowercase()
            ?: return Result.failure(IllegalArgumentException("Bridge URL is missing a valid host"))

        if (scheme == "http" && !isCleartextAllowedHost(host)) {
            return Result.failure(
                IllegalArgumentException(
                    "Cleartext HTTP is restricted to local LAN/loopback hosts; use HTTPS for '$host'"
                )
            )
        }

        val port = uri.port
        if (port != -1 && (port < 1 || port > 65535)) {
            return Result.failure(IllegalArgumentException("Bridge URL port out of range: $port"))
        }

        val formattedHost = if (host.contains(':') && !host.startsWith("[")) "[$host]" else host
        val portSuffix = when {
            port == -1 -> ""
            scheme == "https" && port == 443 -> ""
            scheme == "http" && port == 80 -> ""
            else -> ":$port"
        }

        val cleanPath = uri.rawPath.orEmpty().trimEnd('/')
        if (cleanPath.contains("..")) {
            return Result.failure(IllegalArgumentException("Bridge URL path contains traversal sequence"))
        }

        return Result.success("$scheme://$formattedHost$portSuffix$cleanPath")
    }

    /**
     * Normalizes an 8-character Crockford Base32 pairing code into canonical `XXXX-XXXX`.
     * Strips hyphens/spaces, uppercases, maps Crockford lookalikes (O->0, I/L->1), and validates charset.
     */
    fun normalizePairingCode(rawCode: String): Result<String> {
        val cleaned = rawCode
            .trim()
            .uppercase()
            .replace("-", "")
            .replace(" ", "")
            .replace('O', '0')
            .replace('I', '1')
            .replace('L', '1')

        if (!CROCKFORD_CODE_REGEX.matches(cleaned)) {
            return Result.failure(
                IllegalArgumentException(
                    "Invalid pairing code; expected 8 Crockford Base32 characters (XXXX-XXXX)"
                )
            )
        }

        return Result.success("${cleaned.substring(0, 4)}-${cleaned.substring(4, 8)}")
    }

    /**
     * Returns true iff cleartext `http://` is permitted for [host]:
     * - Loopback (`localhost`, `127.0.0.1`, `::1`, `10.0.2.2`)
     * - RFC1918 private IPv4 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`)
     * - Local link/mDNS suffixes (`.local`, `.lan`, `.home.arpa`)
     */
    fun isCleartextAllowedHost(host: String): Boolean {
        val normalized = host.trim().lowercase().removePrefix("[").removeSuffix("]")
        if (normalized.isEmpty()) return false

        if (normalized == "localhost" || normalized == "127.0.0.1" || normalized == "::1" || normalized == "10.0.2.2") {
            return true
        }

        if (normalized.endsWith(".local") || normalized.endsWith(".lan") || normalized.endsWith(".home.arpa")) {
            return true
        }

        val match = IPV4_REGEX.matchEntire(normalized) ?: return false
        val octets = match.groupValues.drop(1).mapNotNull { it.toIntOrNull() }
        if (octets.size != 4 || octets.any { it !in 0..255 }) return false

        val (a, b, _, _) = octets
        return when {
            a == 10 -> true // 10.0.0.0/8
            a == 172 && b in 16..31 -> true // 172.16.0.0/12
            a == 192 && b == 168 -> true // 192.168.0.0/16
            a == 127 -> true // 127.0.0.0/8 loopback
            else -> false
        }
    }

    private fun buildOriginFromUri(uri: URI): Result<String> {
        val scheme = uri.scheme?.lowercase()
            ?: return Result.failure(IllegalArgumentException("Missing scheme"))
        val host = uri.host
            ?: return Result.failure(IllegalArgumentException("Missing host"))
        val portPart = if (uri.port != -1) ":${uri.port}" else ""
        return Result.success("$scheme://$host$portPart")
    }

    private fun parseVersion(rawVersion: String?): Result<Int> {
        if (rawVersion.isNullOrBlank()) return Result.success(1)
        val parsed = rawVersion.trim().toIntOrNull()
            ?: return Result.failure(IllegalArgumentException("Invalid protocol version '$rawVersion'"))
        if (parsed != 1) {
            return Result.failure(IllegalArgumentException("Unsupported pairing version $parsed"))
        }
        return Result.success(parsed)
    }

    private fun parseFingerprint(rawFp: String?): Result<String?> {
        if (rawFp.isNullOrBlank()) return Result.success(null)
        val trimmed = rawFp.trim().lowercase()
        if (!FINGERPRINT_HEX_REGEX.matches(trimmed)) {
            return Result.failure(IllegalArgumentException("Invalid server fingerprint format"))
        }
        return Result.success(trimmed)
    }

    private fun parseQueryString(raw: String): Map<String, String> {
        if (raw.isBlank()) return emptyMap()
        val result = LinkedHashMap<String, String>()
        for (pair in raw.split('&')) {
            if (pair.isBlank()) continue
            val idx = pair.indexOf('=')
            val rawKey = if (idx >= 0) pair.substring(0, idx) else pair
            val rawVal = if (idx >= 0) pair.substring(idx + 1) else ""
            val key = decodeComponent(rawKey)
            val value = decodeComponent(rawVal)
            if (key.isNotEmpty()) {
                result[key] = value
            }
        }
        return result
    }

    private fun decodeComponent(value: String): String =
        runCatching { URLDecoder.decode(value, StandardCharsets.UTF_8.name()) }.getOrDefault(value)
}
