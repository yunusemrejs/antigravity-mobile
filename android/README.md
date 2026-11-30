# Antigravity Mobile — Native Android Companion

Native Kotlin + Jetpack Compose + Material 3 companion app for **Antigravity Mobile** (`io.github.yunusemrejs.antigravitymobile`), built exclusively with **100% OSI-approved open-source dependencies** (zero proprietary Play Services / ML Kit dependencies; compatible with standard Android, AOSP, GrapheneOS, and F-Droid):

- **CameraX + ZXing Core (Apache-2.0) QR Auto-Pairing**: Scan either the `https://<tunnel>/#pair=...` or `agmobile://pair?url=...&code=...` QR code emitted by the Antigravity Mobile Hub, or pair manually with a Bridge URL and 8-character Crockford Base32 code (`XXXX-XXXX`).
- **Deep Link Support**: Handles `agmobile://pair?...` and `https://*.trycloudflare.com/#pair=...` directly via `MainActivity`.
- **Encrypted Token Storage**: Persists `{ baseUrl, token, deviceId, hostName, fingerprint }` using `EncryptedSharedPreferences` (`androidx.security:security-crypto:1.1.0`) backed by Android Keystore (`AES256_GCM`), excluded from cloud and device-transfer backups.
- **Transport Security**:
  - Release builds (`app/src/main/res/xml/network_security_config.xml`) set `<base-config cleartextTrafficPermitted="false">` (HTTPS enforced for all public tunnel hosts) with an allowlist for loopback and local mDNS (`localhost`, `127.0.0.1`, `10.0.2.2`, `*.local`, `*.lan`, `*.home.arpa`).
  - Debug builds (`app/src/debug/res/xml/network_security_config.xml`) permit raw RFC1918 LAN IPv4 addresses during local Wi-Fi development while keeping Cloudflare tunnel hosts pinned to HTTPS.
  - Both `PairingUriParser` and `BridgeApiClient` additionally enforce in Kotlin that `http://` is permitted **only** for loopback, RFC1918 private subnets (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), and `.local`/`.lan`/`.home.arpa` hosts.
- **Live SSE Streaming & Foreground Notifications**: Streams `/api/v1/stream` via OkHttp SSE (`EventSource`) and surfaces Android notification alerts via `AntigravityMonitorService` when sessions finish, error, or request approval.
- **ChatGPT Mobile-Style Native Compose UI**: Chat-first root wrapped in Material 3 `ModalNavigationDrawer` (`ChatSidebarSheet` with Search, Swarms, Agents, Control & MCP, Projects folders, and chronological Pinned/Today/Yesterday/Previous 7 Days/Older chat history), centered Model Pill (`Antigravity · Pro ▾` bottom sheet for `pro`/`flash`/`flash_lite`), floating pill `ChatComposerPill`, dedicated `ProjectWorkspaceScreen`, editorial Markdown + copyable code blocks + quiet `"Worked with N tools ›"` disclosure, Swarm board room with `@worker` chips, and grouped Control & MCP settings (Plugins/Skills, MCP Server Refresh, Paired Devices revoke, Alert log, Unpair).

> **Disclaimer:** Independent open-source community project (`MIT License`). Not affiliated with or endorsed by Google LLC or Android.

## Prerequisites

- **JDK 17** (OpenJDK 17+)
- **Android SDK** with Platform API 35 (`android-35`) and Build-Tools 35.x
- **Android Studio Ladybug (2024.2+)** or **Gradle 8.9**

## Generating `gradlew` & Building

This repository ships `gradle/wrapper/gradle-wrapper.properties` pinned to **Gradle 8.9** without committing binary `.jar` blobs.

1. **In Android Studio**: Open `/android` directly — Android Studio downloads Gradle 8.9 automatically and syncs `gradle/libs.versions.toml`.
2. **From the command line** (if Gradle 8.9 is installed locally, e.g. via `brew install gradle` or SDKMAN):

```bash
cd android
gradle wrapper --gradle-version 8.9
./gradlew testDebugUnitTest
./gradlew assembleDebug
```

## Installing on a Physical Android Device or Emulator

```bash
# Install debug APK via ADB
adb install -r app/build/outputs/apk/debug/app-debug.apk

# Optional: forward local bridge port over USB for 127.0.0.1 testing
adb reverse tcp:18765 tcp:18765
```

## Toolchain & OSI-Approved Dependency Versions

| Component | Version | License |
|---|---|---|
| Gradle | `8.9` | Apache-2.0 |
| Android Gradle Plugin | `8.7.2` | Apache-2.0 |
| Kotlin | `2.0.21` | Apache-2.0 |
| Jetpack Compose BOM | `2024.10.01` | Apache-2.0 |
| OkHttp & OkHttp-SSE | `4.12.0` | Apache-2.0 |
| AndroidX CameraX | `1.4.0` | Apache-2.0 |
| ZXing Core (`com.google.zxing:core`) | `3.5.3` | Apache-2.0 |
| Kotlinx Serialization / Coroutines | `1.7.3` / `1.9.0` | Apache-2.0 |
| AndroidX Security Crypto | `1.1.0` | Apache-2.0 |
| `compileSdk` / `targetSdk` / `minSdk` | `35` / `35` / `26` | — |
