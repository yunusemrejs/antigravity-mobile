package io.github.yunusemrejs.antigravitymobile.data

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class PairingUriParserTest {

    @Test
    fun `parses HTTPS Cloudflare tunnel QR URI with fragment parameters`() {
        val raw = "https://bright-orbit-42.trycloudflare.com/#pair=7k9m-p2x4&v=1&fp=0123456789abcdef&name=Yunus%20MacBook%20Pro"
        val result = PairingUriParser.parse(raw)

        assertTrue("Expected success, got ${result.exceptionOrNull()}", result.isSuccess)
        val payload = result.getOrThrow()
        assertEquals("https://bright-orbit-42.trycloudflare.com", payload.baseUrl)
        assertEquals("7K9M-P2X4", payload.code)
        assertEquals(1, payload.version)
        assertEquals("0123456789abcdef", payload.fingerprint)
        assertEquals("Yunus MacBook Pro", payload.hostName)
    }

    @Test
    fun `parses agmobile custom scheme deep link for local RFC1918 LAN bridge`() {
        val raw = "agmobile://pair?url=http%3A%2F%2F192.168.1.42%3A18765&code=ab34cd56&v=1&fp=ABCDEF0123456789&name=Studio-Mac"
        val result = PairingUriParser.parse(raw)

        assertTrue("Expected success, got ${result.exceptionOrNull()}", result.isSuccess)
        val payload = result.getOrThrow()
        assertEquals("http://192.168.1.42:18765", payload.baseUrl)
        assertEquals("AB34-CD56", payload.code)
        assertEquals(1, payload.version)
        assertEquals("abcdef0123456789", payload.fingerprint)
        assertEquals("Studio-Mac", payload.hostName)
    }

    @Test
    fun `normalizes Crockford Base32 lookalikes O I L and strips whitespace`() {
        val normalized = PairingUriParser.normalizePairingCode("  o i l 2 - 3 4 5 6  ")
        assertTrue(normalized.isSuccess)
        assertEquals("0112-3456", normalized.getOrThrow())
    }

    @Test
    fun `rejects unsafe or unknown URI schemes`() {
        val unsafeUris = listOf(
            "javascript:alert(1)#pair=ABCD-2345",
            "file:///etc/passwd#pair=ABCD-2345",
            "ftp://192.168.1.10/#pair=ABCD-2345",
            "agmobile://evil?url=https://a.trycloudflare.com&code=ABCD-2345",
            "data:text/html;base64,PHNjcmlwdD4=",
            "",
        )
        for (uri in unsafeUris) {
            val result = PairingUriParser.parse(uri)
            assertTrue("Expected failure for '$uri'", result.isFailure)
        }
    }

    @Test
    fun `rejects cleartext HTTP for public internet hosts while permitting RFC1918 and loopback`() {
        assertTrue(PairingUriParser.isCleartextAllowedHost("127.0.0.1"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("localhost"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("10.0.2.2"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("10.24.0.9"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("172.16.4.12"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("172.31.255.1"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("192.168.0.100"))
        assertTrue(PairingUriParser.isCleartextAllowedHost("workstation.local"))

        assertFalse(PairingUriParser.isCleartextAllowedHost("172.15.0.1"))
        assertFalse(PairingUriParser.isCleartextAllowedHost("172.32.0.1"))
        assertFalse(PairingUriParser.isCleartextAllowedHost("8.8.8.8"))
        assertFalse(PairingUriParser.isCleartextAllowedHost("example.trycloudflare.com"))

        val publicHttp = PairingUriParser.parse("http://example.trycloudflare.com/#pair=ABCD-2345&v=1")
        assertTrue("Public HTTP must be rejected", publicHttp.isFailure)

        val localHttp = PairingUriParser.parse("http://127.0.0.1:18765/#pair=ABCD-2345")
        assertTrue("Loopback HTTP should be accepted", localHttp.isSuccess)
        assertNull(localHttp.getOrThrow().fingerprint)
    }

    @Test
    fun `rejects embedded credentials and malformed pairing codes`() {
        val withCreds = PairingUriParser.normalizeBaseUrl("https://user:secret@example.trycloudflare.com")
        assertTrue(withCreds.isFailure)

        val badCode = PairingUriParser.normalizePairingCode("SHORT")
        assertTrue(badCode.isFailure)

        val invalidCharCode = PairingUriParser.normalizePairingCode("ABCD-EFGU") // U is excluded from Crockford Base32
        assertTrue(invalidCharCode.isFailure)
    }
}
