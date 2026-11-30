# Android Setup Guide (Instant PWA & Native Kotlin App)

You can control Google Antigravity from any Android phone in **two ways**:

1. **Instant Android PWA (Zero Install — 10 Seconds):** Scan the QR code from Antigravity's Side Pane with your Android camera or Chrome. Tap **Add to Home screen** for a full-screen Material You experience.
2. **Native Android Companion App (Kotlin + Jetpack Compose):** Install the APK from GitHub Releases or build from `android/` (`io.github.yunusemrejs.antigravitymobile`). Built with **100% OSI-approved open-source dependencies** (CameraX + Apache-2.0 ZXing Core — zero proprietary Google Play Services / proprietary barcode SDKs), so it runs cleanly on standard Android, AOSP, GrapheneOS, and F-Droid builds.

> **Disclaimer:** Independent, unofficial open-source companion app (`MIT License`). Not affiliated with or endorsed by Google LLC or Android.

---

## Option A: Instant Android PWA (Recommended First Step)

No APK sideloading, Play Store account, or Android Studio required.

### 1. Generate a QR Code on Your Workstation

Either:
- Open the **Antigravity Mobile** panel in Antigravity IDE (`agm_open_mobile_hub`), **or**
- Run in your terminal:
  ```bash
  # Opt-in same Wi-Fi LAN network
  npx antigravity-mobile pair --lan

  # Opt-in anywhere over 4G/5G (uses Cloudflare Quick Tunnel, subject to Cloudflare ToS)
  npx antigravity-mobile pair --tunnel
  ```

### 2. Scan with Your Android Phone

1. Point your Android camera (or QR scanner) at the QR code and tap the link (`https://<host>/#pair=XXXX-XXXX&v=1&fp=...` or `http://<lan-ip>:18765/#pair=...`).
2. The PWA opens in Chrome, automatically exchanges the single-use pairing code for a 256-bit Bearer token, strips `#pair=...` from the URL bar, and connects to the live SSE stream.
3. Optional — install as an app icon: in Chrome menu (`⋮`), tap **Add to Home screen** -> **Install**.
4. Optional — enable notifications: open the **Alerts** tab and enable browser notifications.

### USB-Only Pairing (Loopback Default — No Wi-Fi or Tunnel Required)

If your workstation and Android phone are on isolated networks, connect via USB with Android Debugging enabled:

```bash
adb reverse tcp:18765 tcp:18765
npx antigravity-mobile pair --local --port 18765
```

Then open `http://127.0.0.1:18765` on your Android phone and enter the 8-character pairing code (`XXXX-XXXX`).

---

## Option B: Native Android App (APK Install or Build from Source)

### 1. Install Prebuilt APK from GitHub Releases

1. Download the latest `antigravity-mobile-v*-debug.apk` and `SHA256SUMS.txt` from [GitHub Releases](https://github.com/yunusemrejs/antigravity-mobile/releases).
2. Verify integrity before installing:
   ```bash
   sha256sum -c SHA256SUMS.txt
   ```
3. Install over USB with `adb`:
   ```bash
   adb install -r antigravity-mobile-v1.0.0-debug.apk
   ```
   Or copy the APK to your Android phone and open it to install (grant **Install unknown apps** for your file manager/browser).

### 2. Build from Source (`android/`)

#### Toolchain Requirements

- **JDK 17** (Eclipse Temurin 17 / OpenJDK 17+)
- **Android Studio Ladybug (2024.2+)** or Android SDK command-line tools (`compileSdk 35`, `minSdk 26`, `targetSdk 35`)
- **Gradle 8.9** (`android/gradle/wrapper/gradle-wrapper.properties` pins Gradle 8.9 without committing binary `.jar` blobs; Android Studio downloads it automatically and CI runs Gradle 8.9 via `gradle/actions/setup-gradle`)

Key stack versions (`android/gradle/libs.versions.toml` — 100% OSI-clean, see [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md)):
- Package / Application ID: `io.github.yunusemrejs.antigravitymobile`
- Android Gradle Plugin `8.7.2` · Kotlin `2.0.21` · Jetpack Compose BOM `2024.10.01` (Material 3 Dynamic Color)
- OkHttp `4.12.0` + `okhttp-sse` · Kotlinx Serialization `1.7.3` · Kotlinx Coroutines `1.9.0`
- CameraX `1.4.0` + **ZXing Core `3.5.3` (Apache-2.0)** (`PlanarYUVLuminanceSource` -> `HybridBinarizer` -> `MultiFormatReader`)
- AndroidX Security Crypto `1.1.0` (`EncryptedSharedPreferences` backed by Android Keystore `AES256_GCM`)

#### Open in Android Studio

1. Launch Android Studio -> **Open** -> select `android/` inside the repository.
2. Let Gradle Sync resolve dependencies from Maven Central and Google Maven.
3. Connect an Android device (Android 8.0 / API 26+) or start an emulator, then press **Run (`app`)**.

#### Build & Test from Terminal

```bash
cd android

# Generate the Gradle wrapper once if ./gradlew is not present locally
gradle wrapper --gradle-version 8.9

# Run Kotlin JVM unit tests (PairingUriParserTest + ModelsSerializationTest)
./gradlew testDebugUnitTest

# Build debug APK
./gradlew assembleDebug

# Install directly to a connected Android device
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

### 3. Pair the Native App

- **In-app CameraX + ZXing QR Scanner:** Launch **Antigravity Mobile**, grant `CAMERA` permission, and point at the QR code in Antigravity's Side Pane (**Antigravity Mobile**) or terminal (`npx antigravity-mobile pair`).
- **System Deep Link:** Scanning an `agmobile://pair?url=...&code=...&v=1&fp=...&name=...` or `https://*.trycloudflare.com/#pair=...` QR code opens `MainActivity` directly and completes pairing automatically.
- **Manual Entry:** Switch to the **Manual** tab on the pairing screen, enter the Bridge URL (e.g. `http://192.168.1.42:18765` or `https://<subdomain>.trycloudflare.com`) and the `XXXX-XXXX` code.

---

## Android Permissions Explained

| Permission | Why It Is Needed |
| --- | --- |
| `INTERNET` | Connect to your local LAN bridge or Cloudflare Tunnel (`REST` + `SSE`) |
| `CAMERA` | Scan QR codes directly inside the app via CameraX + Apache-2.0 ZXing Core (optional if pairing manually or via deep link) |
| `POST_NOTIFICATIONS` | Show Android 13+ alerts when Antigravity sessions complete, error, or request attention |
| `FOREGROUND_SERVICE` | Keep the optional live SSE monitor (`AntigravityMonitorService`) responsive when tracking long-running swarms |

---

## Network & Cleartext Policy

- **Release builds (`app/src/main/res/xml/network_security_config.xml`):** `<base-config cleartextTrafficPermitted="false">` enforces HTTPS for all public hosts (`*.trycloudflare.com`, custom domains) with an allowlist limited to loopback and local mDNS (`localhost`, `127.0.0.1`, `10.0.2.2`, `*.local`, `*.lan`, `*.home.arpa`).
- **Debug builds (`app/src/debug/res/xml/network_security_config.xml`):** Permits raw RFC1918 LAN IPv4 addresses during local Wi-Fi development while keeping public tunnel hosts pinned to HTTPS.
- **Kotlin Defense-in-Depth:** Both `PairingUriParser` and `BridgeApiClient` reject `http://` for any non-loopback, non-RFC1918, non-local-mDNS host.

---

## Troubleshooting

| Symptom | Fix |
| --- | --- |
| **LAN QR URL times out on Android** | Confirm phone and workstation are on the same Wi-Fi SSID (disable AP isolation / guest Wi-Fi), check workstation firewall allows TCP `18765`, or switch to `--tunnel`. |
| **Android emulator can't reach host `127.0.0.1`** | Use `http://10.0.2.2:18765` in manual pairing, or run `adb reverse tcp:18765 tcp:18765`. |
| **`401 Pairing code expired or already used`** | Pairing codes are single-use with a 5-minute TTL. Click **Regenerate QR** in Antigravity Side Pane or re-run `npx antigravity-mobile pair`. |
| **`429 Too Many Requests` during pairing** | Rate limit (8 bad attempts / 5 min per IP) tripped; wait 5 minutes and scan a fresh QR code. |
| **PWA won't prompt for notifications on HTTP LAN** | Browsers restrict Web Notifications to secure origins (`https://` or `http://localhost`). Use `--tunnel`, Tailscale HTTPS, `adb reverse`, or the native Android APK. |
