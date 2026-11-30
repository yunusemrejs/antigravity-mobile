package io.github.yunusemrejs.antigravitymobile.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import android.util.Size
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Key
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.Refresh
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.google.zxing.BarcodeFormat
import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.MultiFormatReader
import com.google.zxing.NotFoundException
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import io.github.yunusemrejs.antigravitymobile.data.PairingPayload
import io.github.yunusemrejs.antigravitymobile.data.PairingUriParser
import io.github.yunusemrejs.antigravitymobile.ui.components.AntigravityLogoMark
import io.github.yunusemrejs.antigravitymobile.ui.theme.LocalAntigravityStatusColors
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

/**
 * Thread-safe QR scan gate that prevents 30fps duplicate-submission loops on the same failed QR
 * while ALWAYS allowing immediate re-scanning of a new/different QR code after any failure or cancel.
 */
internal class QrRescanGate(
    private val sameQrCooldownMs: Long = 4_000L,
) {
    private var inFlight: Boolean = false
    private var activeQr: String? = null
    private var lastFailedQr: String? = null
    private var lastFailedAtMs: Long = 0L

    @Synchronized
    fun tryAcquire(rawQr: String, nowMs: Long = System.currentTimeMillis()): Boolean {
        if (inFlight) return false
        if (rawQr == lastFailedQr && (nowMs - lastFailedAtMs) < sameQrCooldownMs) {
            return false
        }
        inFlight = true
        activeQr = rawQr
        return true
    }

    @Synchronized
    fun onPairingFinished(failed: Boolean, nowMs: Long = System.currentTimeMillis()) {
        if (failed && activeQr != null) {
            lastFailedQr = activeQr
            lastFailedAtMs = nowMs
        } else if (!failed) {
            lastFailedQr = null
            lastFailedAtMs = 0L
        }
        inFlight = false
        activeQr = null
    }

    @Synchronized
    fun reset() {
        inFlight = false
        activeQr = null
        lastFailedQr = null
        lastFailedAtMs = 0L
    }
}

@Composable
fun QrPairScreen(
    isPairing: Boolean,
    errorMessage: String?,
    pairingAttemptId: Long = 0L,
    onPairPayload: (PairingPayload) -> Unit,
    onManualPair: (baseUrl: String, code: String) -> Unit,
    onCancelPairing: () -> Unit = {},
    onClearError: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var selectedTab by rememberSaveable { mutableIntStateOf(0) }
    var manualResetNonce by remember { mutableIntStateOf(0) }
    val statusColors = LocalAntigravityStatusColors.current

    Column(
        modifier = modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 20.dp, vertical = 16.dp),
    ) {
        // Brand Header
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier.padding(top = 6.dp, bottom = 16.dp),
        ) {
            Surface(
                color = statusColors.composerPill,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.size(46.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    AntigravityLogoMark(size = 30.dp)
                }
            }
            Spacer(modifier = Modifier.width(12.dp))
            Column {
                Text(
                    text = "Antigravity Mobile",
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.onBackground,
                )
                Text(
                    text = "Pair with your desktop Antigravity bridge",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }

        // Mode Tabs: Camera QR vs Manual Code
        TabRow(
            selectedTabIndex = selectedTab,
            containerColor = MaterialTheme.colorScheme.surfaceContainer,
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(12.dp)),
        ) {
            Tab(
                selected = selectedTab == 0,
                onClick = {
                    selectedTab = 0
                    onClearError()
                },
                text = { Text("Scan QR") },
                icon = { Icon(Icons.Rounded.CameraAlt, contentDescription = null, modifier = Modifier.size(18.dp)) },
            )
            Tab(
                selected = selectedTab == 1,
                onClick = {
                    selectedTab = 1
                    onClearError()
                },
                text = { Text("Manual Code") },
                icon = { Icon(Icons.Rounded.Key, contentDescription = null, modifier = Modifier.size(18.dp)) },
            )
        }

        Spacer(modifier = Modifier.height(14.dp))

        if (!errorMessage.isNullOrBlank()) {
            Card(
                colors = CardDefaults.cardColors(containerColor = statusColors.errorContainer),
                border = BorderStroke(1.dp, statusColors.error.copy(alpha = 0.45f)),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 12.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                ) {
                    Icon(
                        imageVector = Icons.Rounded.ErrorOutline,
                        contentDescription = null,
                        tint = statusColors.error,
                        modifier = Modifier.size(20.dp),
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = errorMessage,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurface,
                        modifier = Modifier.weight(1f),
                    )
                    if (selectedTab == 0 && !isPairing) {
                        TextButton(
                            onClick = {
                                manualResetNonce += 1
                                onClearError()
                            },
                        ) {
                            Text("Retry")
                        }
                    }
                }
            }
        }

        if (selectedTab == 0) {
            CameraQrScannerTab(
                isPairing = isPairing,
                hasError = !errorMessage.isNullOrBlank(),
                pairingAttemptId = pairingAttemptId,
                resetNonce = manualResetNonce,
                onQrPayload = onPairPayload,
                onCancelPairing = {
                    manualResetNonce += 1
                    onCancelPairing()
                },
                onManualRescan = {
                    manualResetNonce += 1
                    onClearError()
                },
                onSwitchToManual = { selectedTab = 1 },
                modifier = Modifier.weight(1f),
            )
        } else {
            ManualPairingTab(
                isPairing = isPairing,
                onSubmit = onManualPair,
                modifier = Modifier.weight(1f),
            )
        }

        Spacer(modifier = Modifier.height(10.dp))

        // Security note footer
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.Center,
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 4.dp),
        ) {
            Icon(
                imageVector = Icons.Rounded.Shield,
                contentDescription = null,
                tint = statusColors.running,
                modifier = Modifier.size(16.dp),
            )
            Spacer(modifier = Modifier.width(6.dp))
            Text(
                text = "256-bit Bearer token stored in Android Keystore",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun CameraQrScannerTab(
    isPairing: Boolean,
    hasError: Boolean,
    pairingAttemptId: Long,
    resetNonce: Int,
    onQrPayload: (PairingPayload) -> Unit,
    onCancelPairing: () -> Unit,
    onManualRescan: () -> Unit,
    onSwitchToManual: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val latestOnQrPayload by rememberUpdatedState(onQrPayload)
    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    var cameraError by remember { mutableStateOf<String?>(null) }
    var invalidQrNotice by remember { mutableStateOf<String?>(null) }
    var lastDetectedHost by remember { mutableStateOf<String?>(null) }
    val rescanGate = remember { QrRescanGate() }
    val cameraProviderRef = remember { AtomicReference<ProcessCameraProvider?>(null) }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasCameraPermission = granted
    }

    // Unlock scanner on EVERY pairing state or attempt transition (even fast same-frame failures!)
    LaunchedEffect(isPairing, pairingAttemptId, hasError) {
        if (!isPairing) {
            rescanGate.onPairingFinished(failed = hasError)
        }
    }

    // Explicit user retry/cancel clears same-QR cooldown immediately
    LaunchedEffect(resetNonce) {
        if (resetNonce > 0) {
            rescanGate.reset()
            invalidQrNotice = null
        }
    }

    if (!hasCameraPermission) {
        Card(
            colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
            shape = RoundedCornerShape(18.dp),
            modifier = modifier.fillMaxWidth(),
        ) {
            Column(
                verticalArrangement = Arrangement.Center,
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp),
            ) {
                Icon(
                    imageVector = Icons.Rounded.CameraAlt,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.size(48.dp),
                )
                Spacer(modifier = Modifier.height(14.dp))
                Text(
                    text = "Camera Access for QR Pairing",
                    style = MaterialTheme.typography.titleMedium,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(6.dp))
                Text(
                    text = "Point your camera at the QR code shown in Antigravity Mobile Hub or `npx antigravity-mobile pair`.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
                Spacer(modifier = Modifier.height(20.dp))
                Button(
                    onClick = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                ) {
                    Text("Allow Camera Access")
                }
                Spacer(modifier = Modifier.height(10.dp))
                OutlinedButton(
                    onClick = onSwitchToManual,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(48.dp),
                ) {
                    Text("Enter URL & Code Manually")
                }
            }
        }
        return
    }

    val analyzerExecutor = remember { Executors.newSingleThreadExecutor() }
    val zxingReader = remember {
        MultiFormatReader().apply {
            setHints(
                mapOf(
                    DecodeHintType.POSSIBLE_FORMATS to listOf(BarcodeFormat.QR_CODE),
                    DecodeHintType.CHARACTER_SET to "UTF-8",
                    DecodeHintType.TRY_HARDER to true,
                )
            )
        }
    }

    DisposableEffect(lifecycleOwner) {
        onDispose {
            rescanGate.reset()
            runCatching { cameraProviderRef.getAndSet(null)?.unbindAll() }
            analyzerExecutor.shutdown()
        }
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(Color.Black),
    ) {
        AndroidView(
            factory = { ctx ->
                val previewView = PreviewView(ctx).apply {
                    implementationMode = PreviewView.ImplementationMode.COMPATIBLE
                    scaleType = PreviewView.ScaleType.FILL_CENTER
                }

                val cameraProviderFuture = ProcessCameraProvider.getInstance(ctx)
                cameraProviderFuture.addListener(
                    {
                        runCatching {
                            val cameraProvider = cameraProviderFuture.get()
                            cameraProviderRef.set(cameraProvider)
                            val preview = Preview.Builder().build().also {
                                it.surfaceProvider = previewView.surfaceProvider
                            }

                            val resolutionSelector = ResolutionSelector.Builder()
                                .setResolutionStrategy(
                                    ResolutionStrategy(
                                        Size(1280, 720),
                                        ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER,
                                    )
                                )
                                .build()

                            val imageAnalysis = ImageAnalysis.Builder()
                                .setResolutionSelector(resolutionSelector)
                                .setBackpressureStrategy(ImageAnalysis.STRATEGY_KEEP_ONLY_LATEST)
                                .build()

                            imageAnalysis.setAnalyzer(analyzerExecutor) { imageProxy ->
                                try {
                                    val decodedText = decodeQrFromImageProxy(imageProxy, zxingReader)
                                        ?: return@setAnalyzer
                                    val parseResult = PairingUriParser.parse(decodedText)
                                    val parsed = parseResult.getOrNull()
                                    if (parsed == null) {
                                        val msg = parseResult.exceptionOrNull()?.message
                                            ?: "Not an Antigravity pairing QR code"
                                        ContextCompat.getMainExecutor(ctx).execute {
                                            invalidQrNotice = msg
                                        }
                                        return@setAnalyzer
                                    }

                                    if (rescanGate.tryAcquire(decodedText)) {
                                        ContextCompat.getMainExecutor(ctx).execute {
                                            invalidQrNotice = null
                                            lastDetectedHost = parsed.hostName ?: "Antigravity Bridge"
                                            latestOnQrPayload(parsed)
                                        }
                                    }
                                } finally {
                                    zxingReader.reset()
                                    imageProxy.close()
                                }
                            }

                            cameraProvider.unbindAll()
                            cameraProvider.bindToLifecycle(
                                lifecycleOwner,
                                CameraSelector.DEFAULT_BACK_CAMERA,
                                preview,
                                imageAnalysis,
                            )
                        }.onFailure { err ->
                            cameraError = err.message ?: "Unable to open rear camera"
                        }
                    },
                    ContextCompat.getMainExecutor(ctx),
                )
                previewView
            },
            modifier = Modifier.fillMaxSize(),
        )

        // Reticle overlay
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier.fillMaxSize(),
        ) {
            Box(
                modifier = Modifier
                    .size(230.dp)
                    .border(
                        width = 2.5.dp,
                        color = if (isPairing) {
                            LocalAntigravityStatusColors.current.running
                        } else if (hasError) {
                            LocalAntigravityStatusColors.current.waiting
                        } else {
                            MaterialTheme.colorScheme.primary
                        },
                        shape = RoundedCornerShape(22.dp),
                    )
            )
        }

        // Bottom caption / status pill with 1-tap Cancel or Scan Again
        Surface(
            color = Color(0xD9171717),
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(16.dp)
                .fillMaxWidth(),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.Center,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            ) {
                if (isPairing) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(18.dp),
                        strokeWidth = 2.dp,
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text(
                        text = "Pairing with ${lastDetectedHost ?: "Bridge"}…",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Color.White,
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = onCancelPairing) {
                        Text("Cancel", color = Color(0xFFFCA5A5))
                    }
                } else if (!cameraError.isNullOrBlank()) {
                    Text(
                        text = cameraError.orEmpty(),
                        style = MaterialTheme.typography.bodyMedium,
                        color = LocalAntigravityStatusColors.current.error,
                        textAlign = TextAlign.Center,
                    )
                } else if (!invalidQrNotice.isNullOrBlank()) {
                    Text(
                        text = invalidQrNotice.orEmpty(),
                        style = MaterialTheme.typography.bodyMedium,
                        color = LocalAntigravityStatusColors.current.waiting,
                        textAlign = TextAlign.Center,
                    )
                } else if (hasError) {
                    Text(
                        text = "Point at a new QR code to retry",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Color(0xFFE2E8F0),
                        modifier = Modifier.weight(1f),
                    )
                    TextButton(onClick = onManualRescan) {
                        Icon(
                            imageVector = Icons.Rounded.Refresh,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(16.dp),
                        )
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Rescan", color = Color.White)
                    }
                } else {
                    Text(
                        text = "Align the QR code from Antigravity Mobile Hub inside the frame",
                        style = MaterialTheme.typography.bodyMedium,
                        color = Color(0xFFE2E8F0),
                        textAlign = TextAlign.Center,
                    )
                }
            }
        }
    }
}

/**
 * Pure Apache-2.0 ZXing Core QR decoder operating directly on the CameraX YUV_420_888
 * luminance (Y) plane. Supports both standard dark-on-light and inverted dark-mode QR codes.
 */
private fun decodeQrFromImageProxy(
    imageProxy: ImageProxy,
    reader: MultiFormatReader,
): String? {
    val yPlane = imageProxy.planes.firstOrNull() ?: return null
    val width = imageProxy.width
    val height = imageProxy.height
    if (width <= 0 || height <= 0) return null

    val buffer = yPlane.buffer
    val rowStride = yPlane.rowStride
    val pixelStride = yPlane.pixelStride
    val yBytes = ByteArray(width * height)

    if (pixelStride == 1 && rowStride == width && buffer.remaining() >= yBytes.size) {
        buffer.get(yBytes, 0, yBytes.size)
    } else {
        val limit = buffer.limit()
        var outIndex = 0
        for (row in 0 until height) {
            val rowStart = row * rowStride
            for (col in 0 until width) {
                val srcIndex = rowStart + col * pixelStride
                yBytes[outIndex++] = if (srcIndex < limit) buffer.get(srcIndex) else 0
            }
        }
    }

    val source = PlanarYUVLuminanceSource(
        yBytes,
        width,
        height,
        0,
        0,
        width,
        height,
        false,
    )

    val normalResult = runCatching {
        reader.decodeWithState(BinaryBitmap(HybridBinarizer(source))).text
    }.getOrElse { err ->
        if (err is NotFoundException) null else null
    }
    if (!normalResult.isNullOrBlank()) return normalResult

    reader.reset()
    return runCatching {
        reader.decodeWithState(BinaryBitmap(HybridBinarizer(source.invert()))).text
    }.getOrNull()?.takeIf { it.isNotBlank() }
}

@Composable
private fun ManualPairingTab(
    isPairing: Boolean,
    onSubmit: (baseUrl: String, code: String) -> Unit,
    modifier: Modifier = Modifier,
) {
    var bridgeUrl by rememberSaveable { mutableStateOf("") }
    var code by rememberSaveable { mutableStateOf("") }
    var localValidationError by remember { mutableStateOf<String?>(null) }

    fun attemptSubmit() {
        val urlResult = PairingUriParser.normalizeBaseUrl(bridgeUrl)
        if (urlResult.isFailure) {
            localValidationError = urlResult.exceptionOrNull()?.message
            return
        }
        val codeResult = PairingUriParser.normalizePairingCode(code)
        if (codeResult.isFailure) {
            localValidationError = codeResult.exceptionOrNull()?.message
            return
        }
        localValidationError = null
        onSubmit(urlResult.getOrThrow(), codeResult.getOrThrow())
    }

    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceContainer),
        shape = RoundedCornerShape(18.dp),
        modifier = modifier.fillMaxWidth(),
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
        ) {
            Text(
                text = "Manual Pairing",
                style = MaterialTheme.typography.titleMedium,
            )
            Spacer(modifier = Modifier.height(6.dp))
            Text(
                text = "Enter your bridge URL (HTTPS tunnel or local Wi-Fi LAN) and the single-use 8-character code.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(modifier = Modifier.height(18.dp))

            OutlinedTextField(
                value = bridgeUrl,
                onValueChange = {
                    bridgeUrl = it
                    localValidationError = null
                },
                label = { Text("Bridge URL") },
                placeholder = { Text("https://xxxx.trycloudflare.com or http://192.168.1.42:18765") },
                leadingIcon = { Icon(Icons.Rounded.Link, contentDescription = null) },
                singleLine = true,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Next,
                ),
                modifier = Modifier.fillMaxWidth(),
            )

            Spacer(modifier = Modifier.height(14.dp))

            OutlinedTextField(
                value = code,
                onValueChange = { raw ->
                    val filtered = raw.uppercase().filter { it.isLetterOrDigit() || it == '-' }.take(9)
                    code = filtered
                    localValidationError = null
                },
                label = { Text("Pairing Code (XXXX-XXXX)") },
                placeholder = { Text("ABCD-2345") },
                leadingIcon = { Icon(Icons.Rounded.Key, contentDescription = null) },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(
                    fontFamily = FontFamily.Monospace,
                    fontWeight = FontWeight.SemiBold,
                ),
                keyboardOptions = KeyboardOptions(
                    capitalization = KeyboardCapitalization.Characters,
                    keyboardType = KeyboardType.Ascii,
                    imeAction = ImeAction.Done,
                ),
                keyboardActions = KeyboardActions(onDone = { attemptSubmit() }),
                modifier = Modifier.fillMaxWidth(),
            )

            if (!localValidationError.isNullOrBlank()) {
                Spacer(modifier = Modifier.height(10.dp))
                Text(
                    text = localValidationError.orEmpty(),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                )
            }

            Spacer(modifier = Modifier.height(22.dp))

            Button(
                onClick = ::attemptSubmit,
                enabled = !isPairing && bridgeUrl.isNotBlank() && code.isNotBlank(),
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp),
            ) {
                if (isPairing) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.dp,
                        color = MaterialTheme.colorScheme.onPrimary,
                    )
                    Spacer(modifier = Modifier.width(10.dp))
                    Text("Exchanging Pairing Code…")
                } else {
                    Text("Pair This Device")
                }
            }
        }
    }
}
