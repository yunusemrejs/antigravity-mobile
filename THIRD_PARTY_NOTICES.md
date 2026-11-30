# Third-Party Notices & Open-Source Licenses

**Antigravity Mobile** (`https://github.com/yunusemrejs/antigravity-mobile`) is licensed under the [MIT License](./LICENSE) (`Copyright (c) 2026 Yunus Emre Kara`).

> **Non-Affiliation Notice:** Antigravity Mobile is an independent, unofficial open-source community project. It is not affiliated with, endorsed by, or sponsored by Google LLC, Anthropic PBC, OpenAI, Cloudflare Inc., or any other trademark holder.

---

## 1. Node.js Runtime & Mobile Web PWA (Zero Third-Party Runtime Dependencies)

The Node.js local bridge (`server/`), universal CLI (`bin/`), Antigravity lifecycle hooks (`hooks/`), and instant Android Progressive Web App (`mobile-web/`) have **zero third-party runtime dependencies**. They use exclusively built-in Node.js `>=18` standard modules (`node:http`, `node:crypto`, `node:fs`, `node:path`, `node:os`, `node:child_process`, `node:net`) and standard browser ES2022 Web APIs.

---

## 2. Antigravity MCP App Bundle (`ui/hub.html`) & Build Tooling

The pre-compiled single-file Side Pane UI (`ui/hub.html`) bundles the client runtime of `@modelcontextprotocol/ext-apps` using `esbuild` at build time.

| Package | Version | License | Scope | Copyright / Upstream |
| --- | --- | --- | --- | --- |
| `@modelcontextprotocol/ext-apps` | `^2.0.4` | MIT / Apache-2.0 (transitioning) | Bundled inside `ui/hub.html` | Model Context Protocol a Series of LF Projects, LLC (Model Context Protocol / Anthropic & contributors) |
| `esbuild` | `^0.28.2` | MIT | Build-time `devDependency` only (not shipped at runtime) | Evan Wallace |

### `@modelcontextprotocol/ext-apps` License Notice

```text
The MCP project is undergoing a licensing transition from the MIT License to
the Apache License, Version 2.0 ("Apache-2.0"). All new code and specification
contributions to the project are licensed under Apache-2.0. Contributions made
by authors who originally licensed their work under the MIT License and who
have not yet granted explicit permission to relicense remain licensed under
the MIT License.

MIT License

Copyright (c) 2024-2025 Model Context Protocol a Series of LF Projects, LLC.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

Apache License, Version 2.0 — https://www.apache.org/licenses/LICENSE-2.0
```

### `esbuild` License Notice (Build-Time Only)

```text
MIT License

Copyright (c) 2020 Evan Wallace

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

---

## 3. Native Android Companion App (`android/`) — 100% OSI-Approved Open-Source Dependencies

The native Android app (`io.github.yunusemrejs.antigravitymobile`) uses exclusively OSI-approved open-source dependencies and **zero proprietary Google Play Services or proprietary barcode SDKs**. QR decoding uses 100% Apache-2.0 **ZXing Core** paired with AndroidX **CameraX `ImageAnalysis`**, enabling full compatibility with AOSP, GrapheneOS, and F-Droid builds.

| Library | Coordinate / Artifact | Version | License | Upstream / Copyright |
| --- | --- | --- | --- | --- |
| **AndroidX Core, Lifecycle, Activity** | `androidx.core:core-ktx`, `androidx.lifecycle:*`, `androidx.activity:activity-compose` | `1.15.0` / `2.8.7` / `1.9.3` | Apache-2.0 | The Android Open Source Project |
| **AndroidX Jetpack Compose & Material 3** | `androidx.compose:compose-bom`, `androidx.compose.ui:*`, `androidx.compose.material3:material3`, `androidx.navigation:navigation-compose` | BOM `2024.10.01` / Nav `2.8.4` | Apache-2.0 | The Android Open Source Project |
| **AndroidX CameraX** | `androidx.camera:camera-{core,camera2,lifecycle,view}` | `1.4.0` | Apache-2.0 | The Android Open Source Project |
| **AndroidX Security Crypto** | `androidx.security:security-crypto` | `1.1.0` | Apache-2.0 | The Android Open Source Project |
| **ZXing Core** | `com.google.zxing:core` | `3.5.3` | Apache-2.0 | ZXing Authors (`github.com/zxing/zxing`) |
| **OkHttp & OkHttp-SSE** | `com.squareup.okhttp3:okhttp`, `com.squareup.okhttp3:okhttp-sse` | `4.12.0` | Apache-2.0 | Square, Inc. |
| **Kotlin, Kotlinx Serialization & Coroutines** | `org.jetbrains.kotlin:*`, `org.jetbrains.kotlinx:kotlinx-serialization-json`, `org.jetbrains.kotlinx:kotlinx-coroutines-android` | `2.0.21` / `1.7.3` / `1.9.0` | Apache-2.0 | JetBrains s.r.o. |
| **JUnit 4** *(unit tests only)* | `junit:junit` | `4.13.2` | EPL-1.0 | JUnit Team (test scope only; not packaged in APK) |

### Apache License 2.0 Summary Notice

All Apache-2.0 components listed above are licensed under the **Apache License, Version 2.0** (January 2004). You may obtain a copy of the License at:

<https://www.apache.org/licenses/LICENSE-2.0>

Unless required by applicable law or agreed to in writing, software distributed under the Apache-2.0 License is distributed on an **"AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND**, either express or implied.

---

## 4. Optional External Tools (Not Bundled)

- **`cloudflared` (Cloudflare Tunnel CLI):** Not bundled or redistributed by Antigravity Mobile. Invoked **only** when the user explicitly enables Cloudflare Quick Tunnel mode (`--tunnel` / `mode: "tunnel"`). Use of Cloudflare Quick Tunnels is strictly opt-in and governed by Cloudflare's own Terms of Service.
- **`adb` (Android Debug Bridge):** Optional local developer tool not bundled with this package.
