package io.github.yunusemrejs.antigravitymobile.ui.screens

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class QrRescanGateTest {

    @Test
    fun `allows immediate scan of a second different QR code right after first pairing fails`() {
        val gate = QrRescanGate(sameQrCooldownMs = 4_000L)
        val qr1 = "http://192.168.1.10:18765/#pair=AAAA-1111"
        val qr2 = "https://fresh.trycloudflare.com/#pair=BBBB-2222"

        // First scan acquires lock
        assertTrue(gate.tryAcquire(qr1, nowMs = 1_000L))
        // While in flight, both QR1 and QR2 wait
        assertFalse(gate.tryAcquire(qr1, nowMs = 1_050L))
        assertFalse(gate.tryAcquire(qr2, nowMs = 1_050L))

        // First pairing attempt fails quickly (even in the same millisecond)
        gate.onPairingFinished(failed = true, nowMs = 1_100L)

        // Same failed QR is cooled down so the camera doesn't spam retries at 30fps
        assertFalse(gate.tryAcquire(qr1, nowMs = 1_200L))
        // A brand-new second QR is accepted IMMEDIATELY with zero delay
        assertTrue(gate.tryAcquire(qr2, nowMs = 1_200L))
    }

    @Test
    fun `allows retrying the same QR after cooldown or explicit reset`() {
        val gate = QrRescanGate(sameQrCooldownMs = 4_000L)
        val qr1 = "http://192.168.1.10:18765/#pair=AAAA-1111"

        assertTrue(gate.tryAcquire(qr1, nowMs = 10_000L))
        gate.onPairingFinished(failed = true, nowMs = 10_100L)
        assertFalse(gate.tryAcquire(qr1, nowMs = 12_000L))

        // Explicit user "Rescan" / "Retry" clears cooldown immediately
        gate.reset()
        assertTrue(gate.tryAcquire(qr1, nowMs = 12_050L))

        // Cooldown expiry also allows retrying naturally
        gate.onPairingFinished(failed = true, nowMs = 12_100L)
        assertTrue(gate.tryAcquire(qr1, nowMs = 16_200L))
    }
}
