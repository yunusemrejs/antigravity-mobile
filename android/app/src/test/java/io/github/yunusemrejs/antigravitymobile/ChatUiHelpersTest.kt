package io.github.yunusemrejs.antigravitymobile.ui.components

import io.github.yunusemrejs.antigravitymobile.data.Session
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Instant
import java.time.ZoneOffset

class ChatUiHelpersTest {

    @Test
    fun `groups sessions chronologically into Pinned Today Yesterday Previous 7 Days and Older`() {
        val now = Instant.parse("2026-11-30T14:00:00Z")
        val sessions = listOf(
            Session(id = "s-pinned", title = "Pinned Chat", pinned = true, updatedAt = "2026-11-10T10:00:00Z"),
            Session(id = "s-today", title = "Today Chat", updatedAt = "2026-11-30T09:15:00Z"),
            Session(id = "s-yesterday", title = "Yesterday Chat", updatedAt = "2026-11-29T18:30:00Z"),
            Session(id = "s-week", title = "Week Chat", updatedAt = "2026-11-25T12:00:00Z"),
            Session(id = "s-older", title = "Older Chat", updatedAt = "2026-11-01T08:00:00Z"),
            Session(id = "s-archived", title = "Archived Chat", archived = true, updatedAt = "2026-11-30T13:00:00Z"),
        )

        val groups = groupSessionsChronologically(sessions, now = now, zoneId = ZoneOffset.UTC)
        assertEquals(
            listOf("Pinned", "Today", "Yesterday", "Previous 7 Days", "Older"),
            groups.map { it.label },
        )
        assertEquals(listOf("s-pinned"), groups[0].sessions.map { it.id })
        assertEquals(listOf("s-today"), groups[1].sessions.map { it.id })
        assertEquals(listOf("s-yesterday"), groups[2].sessions.map { it.id })
        assertEquals(listOf("s-week"), groups[3].sessions.map { it.id })
        assertEquals(listOf("s-older"), groups[4].sessions.map { it.id })
        assertTrue(groups.flatMap { it.sessions }.none { it.id == "s-archived" })
    }

    @Test
    fun `formats model tier display labels cleanly`() {
        assertEquals("Pro", modelDisplayLabel("pro"))
        assertEquals("Flash", modelDisplayLabel("flash"))
        assertEquals("Flash Lite", modelDisplayLabel("flash_lite"))
        assertEquals("Flash Lite", modelDisplayLabel("gemini-2.5-flash-lite"))
        assertEquals("Pro", modelDisplayLabel(null))
    }
}
