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
    fun `formats Antigravity models and clamps effort levels cleanly`() {
        assertEquals("Gemini 4 Neon", modelDisplayLabel("gemini-4-neon-high"))
        assertEquals("Claude Opus 5.5", modelDisplayLabel("claude-opus-5-5-high"))
        assertEquals("Gemini 3.8 Flash", modelDisplayLabel("gemini-3.8-flash-medium"))
        assertEquals("GPT-OSS 120B", modelDisplayLabel("gpt-oss-120b-medium"))
        assertEquals("Orchestrator", modelDisplayLabel("gemini-pro-orchestrator"))
        assertEquals("Gemini 4 Neon", modelDisplayLabel(null))

        val split = splitModelAndEffort("gemini-4-neon-xhigh")
        assertEquals("gemini-4-neon", split.baseId)
        assertEquals("xhigh", split.effort)
        assertEquals("Gemini 4 Neon · XHigh", shortModelName("gemini-4-neon-xhigh"))

        // Switching from xhigh to a model capped at high clamps cleanly to high
        assertEquals("claude-opus-5-5-high", composeModelId("claude-opus-5-5", "xhigh"))
        // GPT-OSS 120B supports medium only
        assertEquals("gpt-oss-120b-medium", composeModelId("gpt-oss-120b", "high"))
        // Orchestrator carries no effort suffix
        assertEquals("gemini-pro-orchestrator", composeModelId("gemini-pro-orchestrator", "high"))
    }

    @Test
    fun `parses unified git diff lines with accurate old and new line numbers`() {
        val sampleDiff = """
            diff --git a/server/app.mjs b/server/app.mjs
            index 1111111..2222222 100644
            --- a/server/app.mjs
            +++ b/server/app.mjs
            @@ -10,3 +10,4 @@ function boot() {
             const host = "127.0.0.1";
            -const port = 3000;
            +const port = 18765;
            +const ready = true;
             return { host, port };
        """.trimIndent()

        val lines = parseUnifiedDiffLines(sampleDiff)
        assertEquals(6, lines.size)
        assertEquals(DiffLineKind.HUNK, lines[0].kind)
        assertEquals(DiffLineKind.CONTEXT, lines[1].kind)
        assertEquals(10, lines[1].oldLine)
        assertEquals(10, lines[1].newLine)
        assertEquals(DiffLineKind.REMOVED, lines[2].kind)
        assertEquals(11, lines[2].oldLine)
        assertEquals(null, lines[2].newLine)
        assertEquals(DiffLineKind.ADDED, lines[3].kind)
        assertEquals(null, lines[3].oldLine)
        assertEquals(11, lines[3].newLine)
        assertEquals(DiffLineKind.ADDED, lines[4].kind)
        assertEquals(12, lines[4].newLine)
        assertEquals(DiffLineKind.CONTEXT, lines[5].kind)
        assertEquals(12, lines[5].oldLine)
        assertEquals(13, lines[5].newLine)
    }

    @Test
    fun `parses GFM markdown tables horizontal rules and syntax highlights code`() {
        val md = """
            ## Summary

            | File | Delta | Status |
            | --- | --- | --- |
            | `retry.ts` | +42 / -8 | Verified |
            | `store.ts` | +12 / -3 | Verified |

            ---

            > All retries enforce bounded exponential backoff.

            ```ts
            const maxAttempts = 5;
            return "ok";
            ```
        """.trimIndent()

        val blocks = parseMarkdownBlocks(md)
        assertTrue(blocks.any { it is MarkdownBlock.Heading && it.level == 2 })
        val table = blocks.filterIsInstance<MarkdownBlock.Table>().firstOrNull()
        assertTrue(table != null)
        assertEquals(listOf("File", "Delta", "Status"), table?.headers)
        assertEquals(2, table?.rows?.size)
        assertTrue(blocks.any { it is MarkdownBlock.HorizontalRule })
        assertTrue(blocks.any { it is MarkdownBlock.BlockQuote })
        val codeBlock = blocks.filterIsInstance<MarkdownBlock.CodeBlock>().firstOrNull()
        assertEquals("ts", codeBlock?.language)

        val highlighted = highlightCodeAnnotatedString(
            code = codeBlock?.code.orEmpty(),
            language = "ts",
            isDark = true,
        )
        assertTrue(highlighted.spanStyles.isNotEmpty())
        assertEquals(codeBlock?.code.orEmpty(), highlighted.text)
    }

    @Test
    fun `classifies Cloudflare Tunnel vs LAN vs Local endpoints and hides raw LAN IP hostname on Tunnel`() {
        val tunnel = describeConnectionEndpoint("https://demo-app-1234.trycloudflare.com")
        assertTrue(tunnel.isTunnel)
        assertEquals("Tunnel", tunnel.badgeLabel)
        assertEquals("Cloudflare Tunnel", tunnel.modeLabel)
        assertEquals("demo-app-1234.trycloudflare.com", tunnel.shortEndpoint)
        assertEquals("Cloudflare Tunnel", sanitizeHostDisplayName("192.168.2.102", tunnel))
        assertEquals("MacBook Pro", sanitizeHostDisplayName("MacBook Pro", tunnel))

        val lan = describeConnectionEndpoint("http://192.168.2.102:18765")
        assertTrue(!lan.isTunnel && !lan.isLocal)
        assertEquals("LAN", lan.badgeLabel)
        assertEquals("192.168.2.102:18765", lan.shortEndpoint)

        val local = describeConnectionEndpoint("http://127.0.0.1:18765")
        assertTrue(local.isLocal)
        assertEquals("Local", local.badgeLabel)
    }
}
