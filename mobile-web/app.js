/* ==========================================================================
   Antigravity Mobile — ChatGPT Mobile PWA Controller
   - Chat-First Landing + Spring Slide-Out Left Sidebar (Touch Swipe + Search)
   - Zero-friction QR Auto-Pairing (#pair=), Camera QR Scanner, Manual Code
   - <50ms SWR localStorage Cache (agm_cache_v1), ETag/304, Fingerprint Diffing
   - ChatGPT Project Workspace + Dedicated Inline Composer + < Project Back Nav
   - Pure Editorial Transcript + Safe Markdown + Code Blocks w/ Copy + 1-Line Tool Disclosure
   - Live Swarm Multi-Agent Room + Grouped Control & MCP Settings
   Security: ALL untrusted text strictly escaped via esc() before any HTML.
   ========================================================================== */

const STORAGE_AUTH_KEY = 'agm_mobile_auth_v1';
const STORAGE_CACHE_KEY = 'agm_cache_v1';
const STORAGE_THEME_KEY = 'agm_mobile_theme_v1';
const STORAGE_MODEL_KEY = 'agm_mobile_model_v1';
const STORAGE_ALERTS_READ_KEY = 'agm_mobile_alerts_read_v1';
const CACHE_MAX_AGE_MS = 24 * 60 * 60 * 1000;

const DEFAULT_ANTIGRAVITY_MODEL_ID = 'gemini-4-neon-high';
const EFFORT_SUFFIX_RE = /^(.*)-(xhigh|high|medium|low)$/i;
const EFFORT_LABELS = { low: 'Low', medium: 'Medium', high: 'High', xhigh: 'XHigh' };
const EFFORT_SHORT_LABELS = { low: 'Low', medium: 'Med', high: 'High', xhigh: 'XHigh' };

const DEFAULT_ANTIGRAVITY_MODELS = [
  { id: 'gemini-4-neon', label: 'Gemini 4 Neon', provider: 'Google', subtitle: 'Frontier reasoning & agentic coding', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'high' },
  { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen', provider: 'Google', subtitle: 'High-speed frontier coding & analysis', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'high' },
  { id: 'gemini-4-argon', label: 'Gemini 4 Argon', provider: 'Google', subtitle: 'Deep architecture & multi-step tasks', efforts: ['low', 'medium', 'high'], defaultEffort: 'high' },
  { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon', provider: 'Google', subtitle: 'Balanced daily engineering & planning', efforts: ['low', 'medium', 'high'], defaultEffort: 'high' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash', provider: 'Google', subtitle: 'Fast, low-latency everyday coding', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5', provider: 'Anthropic', subtitle: 'Deepest Claude reasoning & architecture', efforts: ['low', 'medium', 'high'], defaultEffort: 'high' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5', provider: 'Anthropic', subtitle: 'Fast, high-craft everyday engineering', efforts: ['low', 'medium', 'high'], defaultEffort: 'medium' },
  { id: 'gpt-oss-120b', label: 'GPT-OSS 120B', provider: 'Open', subtitle: 'Open-weight reasoning model', efforts: ['medium'], defaultEffort: 'medium' },
  { id: 'gemini-pro-orchestrator', label: 'Orchestrator', provider: 'Google', subtitle: 'Multi-agent orchestrator routing', efforts: [], defaultEffort: '' },
];

const renderFingerprints = new Map();
const etagCache = new Map(); // path -> { etag, data }
const assistantRawTexts = new Map(); // copyId -> raw markdown string

const state = {
  auth: null, // { baseUrl, token, deviceId, hostName, pairedAt }
  hasSynced: false,
  activeView: 'chat', // 'chat' | 'project' | 'swarms' | 'swarm-room' | 'agents' | 'control' | 'alerts'
  previousView: 'chat',
  sidebarOpen: false,
  sidebarQuery: '',
  sidebarArchivedOpen: false,
  selectedModel: loadSavedModel(),
  draftProject: null, // optional Project selected via + sheet for New Chat
  chatParentProject: null, // set when a chat was opened from a Project Workspace
  sseStatus: 'connecting', // 'live' | 'connecting' | 'offline'
  lastSyncAt: 0,
  lsConnected: null,
  lsMode: '',
  healthStatus: null, // { ok, version, uptimeSec, checkedAt }
  overview: null,
  sessions: [],
  swarms: [],
  projects: [],
  agents: [],
  plugins: [],
  standaloneSkills: [],
  mcpServers: [],
  devices: [],
  activeDevicesCount: 0,
  maxPairedDevices: 3,
  currentDeviceId: '',
  alerts: [],
  lastReadAlertTs: Number(localStorage.getItem(STORAGE_ALERTS_READ_KEY) || '0') || 0,
  openProject: null,
  openProjectSessions: [],
  openSessionId: null,
  openSessionDetail: null,
  sessionPagination: { totalEvents: 0, oldestIndex: 0, hasMore: false, loadingOlder: false },
  sessionForceBottom: false,
  sessionVirtualBlocks: [],
  sessionVirtualWindow: { start: 0, end: 0 },
  sessionHeightCache: new Map(),
  activeContinuationId: null,
  optimisticTurns: [], // { id, text, createdAt, status: 'sending'|'sent' }
  awaitingReplyUntil: 0,
  openSwarmId: null,
  openSwarmDetail: null,
  swarmReturnView: 'swarms',
  alertsReturnView: 'chat',
  confirmHandler: null,
};

let eventSource = null;
let sseRetryTimer = null;
let sseRetryDelay = 1200;
let pollTimer = null;
let chatPollTimer = null;
let scannerStream = null;
let scannerRaf = 0;
let scannerActive = false;
let pairingAbortController = null;

/* ==================== DOM & SECURITY HELPERS ==================== */
const $ = (id) => document.getElementById(id);

function esc(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setInnerHtmlIfChanged(key, el, html) {
  if (!el) return false;
  if (renderFingerprints.get(key) === html) return false;
  renderFingerprints.set(key, html);
  el.innerHTML = html;
  return true;
}

function getModelCatalog() {
  const dynamic = state.overview?.models;
  return Array.isArray(dynamic) && dynamic.length ? dynamic : DEFAULT_ANTIGRAVITY_MODELS;
}

function splitModelAndEffort(modelId, catalog = getModelCatalog()) {
  const clean = String(modelId || '').trim();
  if (!clean) return { baseId: 'gemini-4-neon', effort: 'high' };
  const lower = clean.toLowerCase();
  if (lower === 'pro') return { baseId: 'gemini-4-neon', effort: 'high' };
  if (lower === 'flash') return { baseId: 'gemini-3.8-flash', effort: 'medium' };
  if (lower === 'flash_lite' || lower === 'flash-lite') return { baseId: 'gemini-3.8-flash', effort: 'low' };

  const match = EFFORT_SUFFIX_RE.exec(clean);
  const baseId = (match ? match[1] : clean).toLowerCase();
  const parsedEffort = match ? match[2].toLowerCase() : '';
  const entry = catalog.find((m) => m.id.toLowerCase() === baseId);

  if (entry) {
    if (!entry.efforts || entry.efforts.length === 0) return { baseId: entry.id, effort: '' };
    if (parsedEffort && entry.efforts.includes(parsedEffort)) return { baseId: entry.id, effort: parsedEffort };
    if (parsedEffort === 'xhigh' && entry.efforts.includes('high')) return { baseId: entry.id, effort: 'high' };
    return { baseId: entry.id, effort: entry.defaultEffort || entry.efforts[0] };
  }
  return { baseId, effort: parsedEffort };
}

function composeModelId(baseId, effort, catalog = getModelCatalog()) {
  const split = splitModelAndEffort(baseId, catalog);
  const cleanEffort = String(effort || '').trim().toLowerCase();
  const entry = catalog.find((m) => m.id.toLowerCase() === split.baseId.toLowerCase());
  if (entry) {
    if (!entry.efforts || entry.efforts.length === 0) return entry.id;
    const clamped =
      cleanEffort && entry.efforts.includes(cleanEffort)
        ? cleanEffort
        : cleanEffort === 'xhigh' && entry.efforts.includes('high')
          ? 'high'
          : entry.defaultEffort || entry.efforts[0];
    return `${entry.id}-${clamped}`;
  }
  return cleanEffort ? `${split.baseId}-${cleanEffort}` : split.baseId;
}

function shortModelLabel(rawModel, catalog = getModelCatalog()) {
  const clean = String(rawModel || '').trim();
  if (!clean) return '';
  const split = splitModelAndEffort(clean, catalog);
  const entry = catalog.find((m) => m.id.toLowerCase() === split.baseId.toLowerCase());
  const baseLabel =
    entry?.label ||
    split.baseId
      .split('-')
      .filter(Boolean)
      .map((p) => (/^(gpt|oss)$/i.test(p) ? p.toUpperCase() : p.charAt(0).toUpperCase() + p.slice(1)))
      .join(' ');
  const effort = EFFORT_SHORT_LABELS[split.effort] || '';
  return effort ? `${baseLabel} · ${effort}` : baseLabel;
}

function loadSavedModel() {
  try {
    const saved = localStorage.getItem(STORAGE_MODEL_KEY);
    if (saved) {
      const split = splitModelAndEffort(saved, DEFAULT_ANTIGRAVITY_MODELS);
      return composeModelId(split.baseId, split.effort, DEFAULT_ANTIGRAVITY_MODELS);
    }
  } catch {
    // Ignore
  }
  return DEFAULT_ANTIGRAVITY_MODEL_ID;
}

function setSelectedModel(model, effortOverride = null) {
  const catalog = getModelCatalog();
  const currentSplit = splitModelAndEffort(state.selectedModel, catalog);
  const nextSplit = splitModelAndEffort(model || currentSplit.baseId, catalog);
  const desiredEffort = effortOverride !== null ? effortOverride : (EFFORT_SUFFIX_RE.test(String(model || '')) ? nextSplit.effort : currentSplit.effort);
  const resolved = composeModelId(nextSplit.baseId, desiredEffort, catalog);
  state.selectedModel = resolved;
  try {
    localStorage.setItem(STORAGE_MODEL_KEY, resolved);
  } catch {
    // Ignore
  }
  syncModelUi();
}

function setSelectedEffort(effort) {
  const catalog = getModelCatalog();
  const split = splitModelAndEffort(state.selectedModel, catalog);
  const resolved = composeModelId(split.baseId, effort, catalog);
  state.selectedModel = resolved;
  try {
    localStorage.setItem(STORAGE_MODEL_KEY, resolved);
  } catch {
    // Ignore
  }
  syncModelUi();
}

function syncModelUi() {
  const catalog = getModelCatalog();
  const split = splitModelAndEffort(state.selectedModel, catalog);
  const activeEntry = catalog.find((m) => m.id.toLowerCase() === split.baseId.toLowerCase()) || catalog[0];

  const brandEl = $('topbar-model-brand');
  const sepEl = $('topbar-model-sep');
  const labelEl = $('topbar-model-label');
  const effortShort = EFFORT_SHORT_LABELS[split.effort] || '';

  if (brandEl) brandEl.textContent = activeEntry?.label || 'Gemini 4 Neon';
  if (sepEl) sepEl.hidden = !effortShort;
  if (labelEl) {
    labelEl.textContent = effortShort;
    labelEl.hidden = !effortShort;
  }

  // Render Effort segmented bars (Model Sheet + Composer + Sheet)
  const efforts = activeEntry?.efforts || [];
  const effortHtml = efforts
    .map(
      (ef) =>
        `<button type="button" class="effort-seg-btn${split.effort === ef ? ' is-active' : ''}" data-pick-effort="${esc(ef)}">${esc(EFFORT_LABELS[ef] || ef)}</button>`
    )
    .join('');

  for (const [blockId, segId] of [
    ['model-sheet-effort-block', 'model-sheet-effort-segs'],
    ['sheet-effort-block', 'sheet-effort-segs'],
  ]) {
    const block = $(blockId);
    const seg = $(segId);
    if (block) block.hidden = efforts.length === 0;
    if (seg) setInnerHtmlIfChanged(segId, seg, effortHtml);
  }

  // Render grouped Antigravity model list inside Model Sheet
  const listEl = $('model-sheet-options');
  if (listEl) {
    const groups = new Map();
    for (const m of catalog) {
      const prov = m.provider || 'Google';
      if (!groups.has(prov)) groups.set(prov, []);
      groups.get(prov).push(m);
    }
    const parts = [];
    for (const [provider, entries] of groups.entries()) {
      parts.push(`<div class="sheet-provider-label">${esc(provider)}</div>`);
      for (const m of entries) {
        const isSelected = m.id.toLowerCase() === split.baseId.toLowerCase();
        const hint =
          m.efforts?.includes('xhigh')
            ? 'Low – XHigh'
            : m.efforts?.length > 1
              ? `${EFFORT_LABELS[m.efforts[0]]} – ${EFFORT_LABELS[m.efforts[m.efforts.length - 1]]}`
              : m.efforts?.length === 1
                ? EFFORT_LABELS[m.efforts[0]]
                : 'Auto';
        parts.push(
          `<button type="button" class="sheet-option${isSelected ? ' is-active' : ''}" data-pick-model="${esc(m.id)}">
            <div class="sheet-option-copy">
              <div class="sheet-option-head">
                <span class="sheet-option-title">${esc(m.label)}</span>
                <span class="sheet-effort-hint">${esc(hint)}</span>
              </div>
              <div class="sheet-option-sub">${esc(m.subtitle || '')}</div>
            </div>
            <span class="sheet-check" aria-hidden="true">✓</span>
          </button>`
        );
      }
    }
    setInnerHtmlIfChanged('model-sheet-options', listEl, parts.join(''));
  }

  // Render scrollable model chips inside Composer + Sheet
  const chipsEl = $('sheet-model-segs');
  if (chipsEl) {
    const chipsHtml = catalog
      .map(
        (m) =>
          `<button type="button" class="model-chip-btn${m.id.toLowerCase() === split.baseId.toLowerCase() ? ' is-active' : ''}" data-pick-model="${esc(m.id)}">${esc(m.label)}</button>`
      )
      .join('');
    setInnerHtmlIfChanged('sheet-model-segs', chipsEl, chipsHtml);
  }
}

function isGenuineProjectId(val) {
  if (!val || typeof val !== 'string') return false;
  const s = val.trim();
  if (!s || s.includes('/') || s.includes('\\') || s.startsWith('.')) return false;
  return true;
}

function normalizePathKey(p) {
  return String(p || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/\/+$/, '')
    .toLowerCase();
}

function formatRelativeTime(input) {
  if (!input) return '';
  const ts = typeof input === 'number' ? input : Date.parse(String(input));
  if (!Number.isFinite(ts) || ts <= 0) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'now';
  const min = Math.floor(diffSec / 60);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h`;
  const days = Math.floor(hr / 24);
  if (days < 30) return `${days}d`;
  return new Date(ts).toLocaleDateString();
}

function shortPath(p) {
  if (!p) return '';
  const str = String(p).replace(/\/+$/, '');
  const parts = str.split('/').filter(Boolean);
  if (parts.length <= 2) return str;
  return `…/${parts.slice(-2).join('/')}`;
}

function basename(p) {
  if (!p) return '';
  const parts = String(p).replace(/\/+$/, '').split('/').filter(Boolean);
  return parts[parts.length - 1] || String(p);
}

function shortId(id) {
  if (!id) return '—';
  const s = String(id);
  return s.length > 14 ? `${s.slice(0, 8)}…${s.slice(-4)}` : s;
}

function formatCodeInput(raw) {
  const clean = String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8);
  if (clean.length > 4) return `${clean.slice(0, 4)}-${clean.slice(4)}`;
  return clean;
}

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    return parsed.origin;
  } catch {
    return '';
  }
}

function detectDeviceName() {
  const ua = navigator.userAgent || '';
  if (/Pixel/i.test(ua)) return 'Android Pixel Web';
  if (/Samsung|SM-/i.test(ua)) return 'Android Galaxy Web';
  if (/Android/i.test(ua)) return 'Android Web';
  if (/iPhone|iPad/i.test(ua)) return 'iOS Web';
  return 'Android Web';
}

async function copyTextToClipboard(text) {
  const value = String(text ?? '');
  if (!value) return false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = value;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return Boolean(ok);
  } catch {
    return false;
  }
}

function flashCopiedButton(btn, labelEl) {
  if (!btn) return;
  const target = labelEl || btn;
  const orig = target.dataset.origLabel || target.textContent;
  target.dataset.origLabel = orig;
  target.textContent = 'Copied ✓';
  btn.classList.add('is-copied');
  if (btn._copyTimer) clearTimeout(btn._copyTimer);
  btn._copyTimer = setTimeout(() => {
    target.textContent = orig;
    btn.classList.remove('is-copied');
  }, 1800);
}

/* ==================== XSS-SAFE MARKDOWN RENDERER ==================== */
function stripMarkdownForPreview(raw) {
  if (!raw) return '';
  return String(raw)
    .replace(/```[a-zA-Z0-9_+#.-]*\n?/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/`([^`\n]+)`/g, '$1')
    .replace(/\*\*([^*\n]+?)\*\*/g, '$1')
    .replace(/__([^_\n]+?)__/g, '$1')
    .replace(/~~([^~\n]+?)~~/g, '$1')
    .replace(/(^|[\s(>\[])\*([^*\n]+?)\*(?=[\s.,;:!?)\]]|$)/g, '$1$2')
    .replace(/(^|\n)\s*#{1,6}\s+/g, '$1')
    .replace(/(^|\n)\s*>\s?/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeBasicEntities(str) {
  return String(str || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

function normalizeMultilineMarkdownLinks(text) {
  const src = String(text || '');
  const parts = src.split(/(```[\s\S]*?```)/g);
  return parts
    .map((chunk, idx) => {
      if (idx % 2 === 1) return chunk;
      return chunk.replace(/(!?\[[^\]\n]+(?:\n[^\]\n]+){1,3}\])\(([^\s)]+)\)/g, (_, bracketed, url) => {
        const collapsed = bracketed.replace(/\s*\n\s*/g, ' ');
        return `${collapsed}(${url})`;
      });
    })
    .join('');
}

function classifyMarkdownHref(escapedHref) {
  const raw = decodeBasicEntities(escapedHref).trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:') || lower.startsWith('data:')) {
    return null;
  }
  if (lower.startsWith('sidecar://')) return 'swarm';
  if (lower.startsWith('conversation://')) return 'conversation';
  if (
    lower.startsWith('file://') ||
    raw.startsWith('/') ||
    raw.startsWith('~/') ||
    /^[a-zA-Z]:[/\\]/.test(raw)
  ) {
    return 'file';
  }
  if (lower.startsWith('https://') || lower.startsWith('http://')) return 'web';
  return null;
}

function buildRawFileUrl(rawHref) {
  const raw = decodeBasicEntities(rawHref).trim();
  const lower = raw.toLowerCase();
  if (lower.startsWith('https://') || lower.startsWith('http://')) return raw;
  if (!state.auth?.baseUrl || !state.auth?.token) return '';
  return `${state.auth.baseUrl}/api/v1/files/raw?path=${encodeURIComponent(raw)}&token=${encodeURIComponent(state.auth.token)}`;
}

function renderMarkdownImageCard(altEsc, srcEsc) {
  const kind = classifyMarkdownHref(srcEsc);
  if (kind !== 'file' && kind !== 'web') {
    return `<span class="md-link">${altEsc || 'Image'}</span>`;
  }
  const imgUrl = buildRawFileUrl(srcEsc);
  if (!imgUrl) return `<span class="md-link">${altEsc || 'Image'}</span>`;
  const rawPath = decodeBasicEntities(srcEsc).replace(/^file:\/\//i, '').replace(/#.*$/, '');
  const fallbackName = rawPath.split(/[/\\]/).filter(Boolean).pop() || 'Image';
  const caption = altEsc && altEsc.trim() ? altEsc.trim() : esc(fallbackName);
  return `<figure class="md-img-card" role="button" tabindex="0" data-md-img="${srcEsc}" data-md-alt="${caption}"><img src="${esc(imgUrl)}" alt="${caption}" loading="lazy"><figcaption class="md-img-caption"><span>${caption}</span><span class="md-img-caption-hint">Tap to zoom</span></figcaption></figure>`;
}

function renderInlineMarkdown(escapedLine, { highlightMentions = false } = {}) {
  const placeholders = [];
  const hold = (html) => {
    const idx = placeholders.length;
    placeholders.push(html);
    return `@@MDH_${idx}@@`;
  };

  let s = escapedLine.replace(/`([^`\n]+)`/g, (_, inner) => hold(`<code class="md-code">${inner}</code>`));

  // Inline markdown images ![alt](src)
  s = s.replace(/!\[([^\]]*)\]\(([^()\s]+)\)/g, (_, alt, src) => hold(renderMarkdownImageCard(alt, src)));

  // Interactive markdown links [label](href) for file://, sidecar://, conversation://, https://
  s = s.replace(/\[([^\]]+)\]\(([^()\s]+)\)/g, (_, label, href) => {
    const kind = classifyMarkdownHref(href);
    if (!kind) return hold(`<span class="md-link">${label}</span>`);
    const plainLabel = decodeBasicEntities(label).replace(/@@MDH_\d+@@/g, '').trim();
    const icon = kind === 'swarm' ? '↗ ' : '';
    return hold(
      `<a href="#" class="md-link md-link-${kind}" data-md-href="${href}" data-md-kind="${kind}" data-md-label="${esc(plainLabel)}">${icon}${label}</a>`
    );
  });

  // Bold (**text**), italic (*text*), strikethrough (~~text~~)
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
  s = s.replace(/(^|[\s(>\[])\*([^*\n]+?)\*(?=[\s.,;:!?)\]]|$)/g, '$1<em>$2</em>');

  // Optional @mention highlighting for Swarm Room
  if (highlightMentions) {
    s = s.replace(/(^|[\s(>])(@[a-zA-Z0-9_-]{1,32})\b/g, '$1<span class="mention">$2</span>');
  }

  // Restore placeholders (run twice so inline code inside links restores cleanly)
  for (let pass = 0; pass < 2; pass += 1) {
    s = s.replace(/@@MDH_(\d+)@@/g, (_, i) => placeholders[Number(i)] || '');
  }
  return s;
}

const CODE_KEYWORDS = new Set([
  'abstract', 'and', 'as', 'async', 'await', 'bool', 'boolean', 'break', 'case', 'catch',
  'class', 'companion', 'const', 'continue', 'data', 'def', 'default', 'defer', 'delete',
  'do', 'elif', 'else', 'enum', 'export', 'extends', 'false', 'final', 'finally', 'fn',
  'for', 'from', 'fun', 'func', 'function', 'go', 'if', 'impl', 'implements', 'import',
  'in', 'init', 'int', 'interface', 'internal', 'is', 'let', 'match', 'mut', 'new', 'nil',
  'none', 'not', 'null', 'object', 'open', 'or', 'override', 'package', 'pass', 'private',
  'protected', 'pub', 'public', 'raise', 'readonly', 'return', 'sealed', 'self', 'static',
  'string', 'struct', 'super', 'suspend', 'switch', 'this', 'throw', 'throws', 'trait',
  'true', 'try', 'type', 'typeof', 'undefined', 'use', 'val', 'var', 'void', 'when',
  'where', 'while', 'with', 'yield',
  'SELECT', 'FROM', 'WHERE', 'INSERT', 'INTO', 'UPDATE', 'SET', 'DELETE', 'CREATE',
  'ALTER', 'TABLE', 'INDEX', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'ON', 'GROUP', 'ORDER',
  'BY', 'LIMIT', 'VALUES', 'RETURNING',
]);

const HASH_COMMENT_LANGS = new Set(['sh', 'bash', 'zsh', 'shell', 'py', 'python', 'yaml', 'yml', 'toml', 'rb', 'ruby']);

function highlightEscapedCode(escapedCode, lang) {
  const cleanLang = String(lang || '').trim().toLowerCase();
  if (cleanLang === 'diff' || cleanLang === 'patch') {
    return escapedCode
      .split('\n')
      .map((line) => {
        if (line.startsWith('@@')) return `<span class="tok-hunk">${line}</span>`;
        if (line.startsWith('+') && !line.startsWith('+++')) return `<span class="tok-add">${line}</span>`;
        if (line.startsWith('-') && !line.startsWith('---')) return `<span class="tok-del">${line}</span>`;
        return line;
      })
      .join('\n');
  }

  const allowHash = HASH_COMMENT_LANGS.has(cleanLang);
  const tokenRe =
    /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|#[^\n]*)|(&quot;(?:\\.|(?!&quot;)[^\n])*?&quot;|&#39;(?:\\.|(?!&#39;)[^\n])*?&#39;|`(?:\\.|[^`\\])*?`)|(&(?:amp|lt|gt|quot|#39);)|(@[A-Za-z_][A-Za-z0-9_]*)|\b(0x[0-9a-fA-F]+|\d+(?:\.\d+)?)\b|\b([A-Za-z_][A-Za-z0-9_]*)\b/g;

  return escapedCode.replace(tokenRe, (full, comment, strLit, entity, annot, num, ident) => {
    if (comment) {
      if (comment.startsWith('#') && !allowHash) return full;
      return `<span class="tok-com">${comment}</span>`;
    }
    if (strLit) return `<span class="tok-str">${strLit}</span>`;
    if (entity) return entity;
    if (annot) return `<span class="tok-type">${annot}</span>`;
    if (num) return `<span class="tok-num">${num}</span>`;
    if (ident) {
      if (CODE_KEYWORDS.has(ident)) return `<span class="tok-kw">${ident}</span>`;
      if (ident.length >= 2 && /^[A-Z]/.test(ident) && /[a-z]/.test(ident)) {
        return `<span class="tok-type">${ident}</span>`;
      }
      return ident;
    }
    return full;
  });
}

function buildCodeBlockHtml(lang, bodyLines) {
  const cleanLang = (lang || 'code').trim().slice(0, 24) || 'code';
  const cleanBody = bodyLines.join('\n').replace(/^\n+|\n+$/g, '');
  const lineCount = cleanBody ? cleanBody.split('\n').length : 0;
  const highlighted = highlightEscapedCode(cleanBody, cleanLang);
  return `
      <div class="md-code-block">
        <div class="md-code-head">
          <span class="md-code-head-left">
            <span class="md-code-lang">${cleanLang}</span>
            ${lineCount >= 6 ? `<span class="md-code-lines">${lineCount} lines</span>` : ''}
          </span>
          <button type="button" class="md-copy-btn" data-copy-code="1" aria-label="Copy code">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
            <span class="copy-label">Copy</span>
          </button>
        </div>
        <pre class="md-pre"><code>${highlighted}</code></pre>
      </div>`;
}

function splitMarkdownTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

const MD_TABLE_SEP_RE = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;

function renderMarkdown(rawText, opts = {}) {
  if (!rawText) return '';
  // Step 1: Collapse multiline markdown link labels outside fences, then escape ALL HTML
  const normalized = normalizeMultilineMarkdownLinks(String(rawText).replace(/\r\n?/g, '\n'));
  const safe = esc(normalized);

  // Step 2: Line-by-line parser with resilient fenced code block state machine + GFM tables
  const lines = safe.split('\n');
  const out = [];
  let inFence = false;
  let fenceLang = 'code';
  let fenceLines = [];
  let listType = null; // 'ul' | 'ol'
  let listItems = [];
  let paraLines = [];
  let quoteLines = [];

  const TRUNCATED_RE = /&lt;truncated\s+\d+\s+bytes&gt;/i;

  const flushPara = () => {
    if (!paraLines.length) return;
    const html = paraLines.map((l) => renderInlineMarkdown(l, opts)).join('<br>');
    out.push(`<p class="md-p">${html}</p>`);
    paraLines = [];
  };

  const flushList = () => {
    if (!listItems.length) return;
    const tag = listType === 'ol' ? 'ol' : 'ul';
    const cls = listType === 'ol' ? 'md-olist' : 'md-list';
    out.push(`<${tag} class="${cls}">${listItems.map((li) => `<li>${renderInlineMarkdown(li, opts)}</li>`).join('')}</${tag}>`);
    listItems = [];
    listType = null;
  };

  const flushQuote = () => {
    if (!quoteLines.length) return;
    const html = quoteLines.map((q) => renderInlineMarkdown(q, opts)).join('<br>');
    out.push(`<blockquote class="md-quote">${html}</blockquote>`);
    quoteLines = [];
  };

  const flushFence = () => {
    if (!inFence) return;
    out.push(buildCodeBlockHtml(fenceLang, fenceLines));
    inFence = false;
    fenceLang = 'code';
    fenceLines = [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const trimmed = line.trim();

    if (inFence) {
      if (/^```+\s*$/.test(trimmed)) {
        flushFence();
        continue;
      }
      const truncMatch = line.match(TRUNCATED_RE);
      if (truncMatch) {
        const idx = line.indexOf(truncMatch[0]);
        const before = line.slice(0, idx).trimEnd();
        const after = line.slice(idx + truncMatch[0].length).trim();
        if (before) fenceLines.push(before);
        flushFence();
        out.push(`<p class="md-truncated">${truncMatch[0]}</p>`);
        if (after && !/^```+\s*$/.test(after)) {
          paraLines.push(after);
        }
        continue;
      }
      fenceLines.push(line);
      continue;
    }

    // Single-line fenced snippet: ```code```
    const inlineFence = trimmed.match(/^```([a-zA-Z0-9_+#.-]*)\s+(.+?)```$/);
    if (inlineFence) {
      flushPara();
      flushList();
      flushQuote();
      out.push(buildCodeBlockHtml(inlineFence[1], [inlineFence[2]]));
      continue;
    }

    // Opening fence: ```lang
    const openFence = trimmed.match(/^```([a-zA-Z0-9_+#.-]*)\s*$/);
    if (openFence) {
      flushPara();
      flushList();
      flushQuote();
      inFence = true;
      fenceLang = openFence[1] || 'code';
      fenceLines = [];
      continue;
    }

    if (!trimmed) {
      flushPara();
      flushList();
      flushQuote();
      continue;
    }

    if (TRUNCATED_RE.test(trimmed) && trimmed.replace(TRUNCATED_RE, '').trim() === '') {
      flushPara();
      flushList();
      flushQuote();
      out.push(`<p class="md-truncated">${trimmed}</p>`);
      continue;
    }

    if (/^([-*_]){3,}$/.test(trimmed)) {
      flushPara();
      flushList();
      flushQuote();
      out.push('<hr class="md-hr">');
      continue;
    }

    const standaloneImg = trimmed.match(/^!\[([^\]]*)\]\(([^()\s]+)\)$/);
    if (standaloneImg) {
      flushPara();
      flushList();
      flushQuote();
      out.push(renderMarkdownImageCard(standaloneImg[1], standaloneImg[2]));
      continue;
    }

    // GFM pipe table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      lines[i + 1].includes('-') &&
      MD_TABLE_SEP_RE.test(lines[i + 1])
    ) {
      flushPara();
      flushList();
      flushQuote();
      const headers = splitMarkdownTableRow(trimmed);
      const bodyRows = [];
      i += 2;
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        bodyRows.push(splitMarkdownTableRow(lines[i]));
        i += 1;
      }
      i -= 1;
      const colCount = Math.max(headers.length, ...bodyRows.map((r) => r.length), 1);
      const thead = headers
        .concat(Array(Math.max(0, colCount - headers.length)).fill(''))
        .map((c) => `<th>${renderInlineMarkdown(c, opts)}</th>`)
        .join('');
      const tbody = bodyRows
        .map((r) => {
          const cells = r
            .concat(Array(Math.max(0, colCount - r.length)).fill(''))
            .slice(0, colCount)
            .map((c) => `<td>${renderInlineMarkdown(c, opts)}</td>`)
            .join('');
          return `<tr>${cells}</tr>`;
        })
        .join('');
      out.push(`<div class="md-table-wrap"><table class="md-table"><thead><tr>${thead}</tr></thead><tbody>${tbody}</tbody></table></div>`);
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushPara();
      flushList();
      flushQuote();
      const level = Math.min(4, headingMatch[1].length);
      const tagLevel = level + 1 > 4 ? 4 : level + 1;
      out.push(`<h${tagLevel} class="md-h${level}">${renderInlineMarkdown(headingMatch[2], opts)}</h${tagLevel}>`);
      continue;
    }

    const olMatch = line.match(/^\s*\d+\.\s+(.+)$/);
    if (olMatch) {
      flushPara();
      flushQuote();
      if (listType && listType !== 'ol') flushList();
      listType = 'ol';
      listItems.push(olMatch[1]);
      continue;
    }

    const ulMatch = line.match(/^\s*[-*•]\s+(.+)$/);
    if (ulMatch) {
      flushPara();
      flushQuote();
      if (listType && listType !== 'ul') flushList();
      listType = 'ul';
      listItems.push(ulMatch[1]);
      continue;
    }

    const quoteMatch = trimmed.match(/^&gt;\s?(.*)$/);
    if (quoteMatch) {
      flushPara();
      flushList();
      quoteLines.push(quoteMatch[1]);
      continue;
    }

    flushList();
    flushQuote();
    paraLines.push(line);
  }

  flushFence();
  flushPara();
  flushList();
  flushQuote();

  return out.join('');
}

function renderSkeletonRows(count = 4) {
  return Array.from({ length: count })
    .map(
      () => `
      <div class="skeleton-row" aria-hidden="true">
        <div class="skel-line skel-w-70"></div>
        <div class="skel-line skel-w-90"></div>
      </div>`
    )
    .join('');
}

function showToast(message, kind = 'info', ttlMs = 2600) {
  const container = $('toast-container');
  if (!container) return;
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.textContent = String(message || '');
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transition = 'opacity 160ms ease';
    setTimeout(() => el.remove(), 180);
  }, ttlMs);
}

/* ==================== THEME MANAGEMENT ==================== */
function applyTheme(theme) {
  const resolved = theme === 'light' ? 'light' : 'dark';
  document.documentElement.dataset.theme = resolved;
  const meta = $('meta-theme-color');
  if (meta) meta.setAttribute('content', resolved === 'light' ? '#ffffff' : '#171717');
  try {
    localStorage.setItem(STORAGE_THEME_KEY, resolved);
  } catch {
    // Ignore
  }
  document.querySelectorAll('.theme-opt').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.setTheme === resolved);
  });
}

function toggleTheme() {
  const cur = document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
  applyTheme(cur === 'dark' ? 'light' : 'dark');
}

/* ==================== AUTH & <50ms SWR CACHE ==================== */
function loadAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_AUTH_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.token || !parsed.baseUrl) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveAuth(auth) {
  state.auth = auth;
  try {
    localStorage.setItem(STORAGE_AUTH_KEY, JSON.stringify(auth));
  } catch {
    // Ignore
  }
}

function clearAuth() {
  state.auth = null;
  state.hasSynced = false;
  state.openSessionId = null;
  state.openSessionDetail = null;
  state.openProject = null;
  state.openProjectSessions = [];
  state.openSwarmId = null;
  state.openSwarmDetail = null;
  state.draftProject = null;
  state.chatParentProject = null;
  renderFingerprints.clear();
  etagCache.clear();
  try {
    localStorage.removeItem(STORAGE_AUTH_KEY);
    localStorage.removeItem(STORAGE_CACHE_KEY);
  } catch {
    // Ignore
  }
}

function hydrateFromCache(baseUrl) {
  if (!baseUrl) return false;
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (!raw) return false;
    const snap = JSON.parse(raw);
    if (!snap || snap.baseUrl !== baseUrl) return false;
    if (!snap.savedAt || Date.now() - Number(snap.savedAt) > CACHE_MAX_AGE_MS) return false;

    if (snap.overview) state.overview = snap.overview;
    if (Array.isArray(snap.sessions)) state.sessions = snap.sessions;
    if (Array.isArray(snap.swarms)) state.swarms = snap.swarms;
    if (Array.isArray(snap.projects)) state.projects = snap.projects;
    if (Array.isArray(snap.agents)) state.agents = snap.agents;
    if (Array.isArray(snap.plugins)) state.plugins = snap.plugins;
    if (Array.isArray(snap.standaloneSkills)) state.standaloneSkills = snap.standaloneSkills;
    if (Array.isArray(snap.mcpServers)) state.mcpServers = snap.mcpServers;
    if (Array.isArray(snap.devices)) state.devices = snap.devices;
    if (Array.isArray(snap.alerts)) state.alerts = snap.alerts;
    if (snap.lsConnected !== undefined) state.lsConnected = snap.lsConnected;
    if (snap.lsMode) state.lsMode = snap.lsMode;
    if (typeof snap.maxPairedDevices === 'number') state.maxPairedDevices = snap.maxPairedDevices;
    if (snap.currentDeviceId) state.currentDeviceId = snap.currentDeviceId;

    state.hasSynced = true;
    state.lastSyncAt = Number(snap.savedAt) || Date.now();
    return true;
  } catch {
    return false;
  }
}

function persistCache() {
  if (!state.auth?.baseUrl) return;
  try {
    const snapshot = {
      v: 1,
      baseUrl: state.auth.baseUrl,
      savedAt: Date.now(),
      overview: state.overview,
      sessions: state.sessions.slice(0, 80).map((s) => ({ ...s, events: null })),
      swarms: state.swarms.slice(0, 25).map((sw) => ({ ...sw, messages: [] })),
      projects: state.projects.slice(0, 40),
      agents: state.agents.slice(0, 60),
      plugins: state.plugins.slice(0, 60),
      standaloneSkills: state.standaloneSkills.slice(0, 60),
      mcpServers: state.mcpServers.slice(0, 40),
      devices: state.devices.slice(0, 10),
      alerts: state.alerts.slice(0, 40),
      lsConnected: state.lsConnected,
      lsMode: state.lsMode,
      maxPairedDevices: state.maxPairedDevices,
      currentDeviceId: state.currentDeviceId,
    };
    localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota / private browsing errors
  }
}

/* ==================== PAIRING PARSING & EXCHANGE ==================== */
function parsePairingHash(hashStr) {
  if (!hashStr) return null;
  const cleaned = hashStr.replace(/^#/, '');
  if (!cleaned.includes('pair=')) return null;
  const params = new URLSearchParams(cleaned);
  const code = formatCodeInput(params.get('pair') || '');
  if (code.replace(/-/g, '').length < 6) return null;
  return {
    baseUrl: normalizeBaseUrl(window.location.origin),
    code,
    version: params.get('v') || '1',
    fp: params.get('fp') || '',
    hostName: params.get('name') || '',
  };
}

function parseScannedQr(rawText) {
  const text = String(rawText || '').trim();
  if (!text) return null;

  if (text.startsWith('agmobile://')) {
    try {
      const normalized = text.replace(/^agmobile:\/\//i, 'https://agmobile.local/');
      const u = new URL(normalized);
      const baseUrl = normalizeBaseUrl(u.searchParams.get('url') || '');
      const code = formatCodeInput(u.searchParams.get('code') || u.searchParams.get('pair') || '');
      if (baseUrl && code.replace(/-/g, '').length >= 6) {
        return {
          baseUrl,
          code,
          fp: u.searchParams.get('fp') || '',
          hostName: u.searchParams.get('name') || '',
        };
      }
    } catch {
      return null;
    }
  }

  if (/^https?:\/\//i.test(text)) {
    try {
      const u = new URL(text);
      const hashParams = new URLSearchParams((u.hash || '').replace(/^#/, ''));
      const code = formatCodeInput(hashParams.get('pair') || u.searchParams.get('pair') || u.searchParams.get('code') || '');
      if (code.replace(/-/g, '').length >= 6) {
        return {
          baseUrl: u.origin,
          code,
          fp: hashParams.get('fp') || u.searchParams.get('fp') || '',
          hostName: hashParams.get('name') || u.searchParams.get('name') || '',
        };
      }
    } catch {
      return null;
    }
  }

  const maybeCode = formatCodeInput(text);
  if (maybeCode.replace(/-/g, '').length === 8) {
    const fallbackUrl = normalizeBaseUrl($('input-bridge-url')?.value || window.location.origin);
    if (fallbackUrl) {
      return { baseUrl: fallbackUrl, code: maybeCode, fp: '', hostName: '' };
    }
  }
  return null;
}

async function exchangePairing({ baseUrl, code, deviceName, hostNameHint = '' }) {
  const cleanUrl = normalizeBaseUrl(baseUrl);
  if (!cleanUrl) throw new Error('Enter a valid http:// or https:// Bridge URL.');
  const formattedCode = formatCodeInput(code);
  if (formattedCode.replace(/-/g, '').length < 6) {
    throw new Error('Enter the 8-character pairing code (XXXX-XXXX).');
  }

  // Abort any lingering prior pairing request and fail fast (10s) on dead LAN IPs
  if (pairingAbortController) {
    try { pairingAbortController.abort(); } catch { /* ignore */ }
  }
  const controller = new AbortController();
  pairingAbortController = controller;
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  let res;
  try {
    res = await fetch(`${cleanUrl}/api/v1/pair/exchange`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        code: formattedCode,
        deviceName: (deviceName || detectDeviceName() || 'Android Web').trim(),
        platform: 'android-pwa',
      }),
    });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw new Error('Bridge unreachable or pairing cancelled. Scan a fresh QR code or check your Wi-Fi / Tunnel.');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    if (pairingAbortController === controller) {
      pairingAbortController = null;
    }
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const msg = data?.error || data?.message || `Pairing failed (HTTP ${res.status})`;
    throw new Error(msg);
  }

  const token = data?.token || data?.accessToken;
  if (!token) throw new Error('Bridge did not return a device token.');

  const auth = {
    baseUrl: cleanUrl,
    token,
    deviceId: data?.deviceId || data?.id || 'mobile-web',
    hostName: data?.hostName || hostNameHint || new URL(cleanUrl).hostname,
    pairedAt: data?.pairedAt || new Date().toISOString(),
  };

  saveAuth(auth);
  return auth;
}

/* ==================== AUTHENTICATED REST CLIENT (ETag / 304 + Flaky-5G Retry) ==================== */
function isRetryableHttpStatus(status) {
  return status === 408 || status === 502 || status === 503 || status === 504;
}

async function apiFetch(path, options = {}) {
  if (!state.auth?.token || !state.auth?.baseUrl) {
    throw new Error('Not paired with bridge.');
  }
  const method = String(options.method || 'GET').toUpperCase();
  const isGet = method === 'GET';
  if (!isGet) etagCache.clear();

  const isIdempotentAlertRespond = method === 'POST' && /^\/api\/v1\/alerts\/[^/]+\/respond/.test(path);
  const maxRetries = options.maxRetries !== undefined
    ? Number(options.maxRetries)
    : isIdempotentAlertRespond
      ? 3
      : isGet
        ? 2
        : 0;
  const timeoutMs = Number(options.timeoutMs) || 20000;

  const cachedEntry = isGet && !options.skipEtag ? etagCache.get(path) : null;
  const url = `${state.auth.baseUrl}${path}`;
  const headers = {
    Authorization: `Bearer ${state.auth.token}`,
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(cachedEntry?.etag ? { 'If-None-Match': cachedEntry.etag } : {}),
    ...(options.headers || {}),
  };

  let lastErr = null;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    const controller = !options.signal ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    let res;
    try {
      res = await fetch(url, {
        ...options,
        headers,
        signal: options.signal || controller?.signal,
      });
    } catch (err) {
      if (timer) clearTimeout(timer);
      lastErr = err?.name === 'AbortError'
        ? new Error('Connection timed out on slow network. Retrying…')
        : err;
      if (attempt < maxRetries && !options.signal?.aborted) {
        const backoff = Math.round(450 * (2 ** attempt) + 80 + Math.random() * 220);
        await new Promise((r) => setTimeout(r, backoff));
        continue;
      }
      throw lastErr;
    }
    if (timer) clearTimeout(timer);

    if (res.status === 304 && cachedEntry) {
      return cachedEntry.data;
    }

    if (res.status === 401) {
      handleUnauthorized();
      throw new Error('Session expired or device revoked.');
    }

    if (isRetryableHttpStatus(res.status) && attempt < maxRetries) {
      const backoff = Math.round(450 * (2 ** attempt) + 80 + Math.random() * 220);
      await new Promise((r) => setTimeout(r, backoff));
      continue;
    }

    let data = null;
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    } else {
      const text = await res.text().catch(() => '');
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        data = { raw: text };
      }
    }

    if (!res.ok) {
      const msg = data?.error || data?.message || `Request failed (HTTP ${res.status})`;
      throw new Error(msg);
    }
    if (isGet) {
      const etag = res.headers.get('etag');
      if (etag) etagCache.set(path, { etag, data });
    }
    return data;
  }
  throw lastErr || new Error('Bridge request failed.');
}

async function checkBridgeHealth({ notify = false } = {}) {
  if (!state.auth?.baseUrl) return null;
  try {
    const res = await fetch(`${state.auth.baseUrl}/api/v1/health`, {
      headers: { Authorization: `Bearer ${state.auth.token}` },
    });
    const data = await res.json().catch(() => null);
    state.healthStatus = {
      ok: Boolean(res.ok && data?.ok !== false),
      version: data?.version || '',
      uptimeSec: Number(data?.uptimeSec ?? data?.uptime ?? 0) || 0,
      checkedAt: Date.now(),
    };
    renderDiagnostics();
    if (notify) {
      showToast(state.healthStatus.ok ? 'Bridge healthy' : `Bridge HTTP ${res.status}`, state.healthStatus.ok ? 'success' : 'error');
    }
    return state.healthStatus;
  } catch (err) {
    state.healthStatus = { ok: false, version: '', uptimeSec: 0, checkedAt: Date.now() };
    renderDiagnostics();
    if (notify) showToast(err.message || 'Health check failed', 'error');
    return null;
  }
}

function handleUnauthorized() {
  stopLiveSync();
  closeSidebar();
  closeAllModals();
  clearAuth();
  showPairView();
  showToast('Device unauthorized or revoked. Please pair again.', 'error', 4200);
}

/* ==================== DATA NORMALIZERS ==================== */
function pickArray(payload, keys) {
  if (Array.isArray(payload)) return payload;
  if (!payload || typeof payload !== 'object') return [];
  for (const k of keys) {
    if (Array.isArray(payload[k])) return payload[k];
  }
  return [];
}

function normalizeSession(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id || raw.conversationId || raw.sessionId || '';
  if (!id) return null;
  const rawStatus = String(raw.status || raw.runState || raw.state || 'idle').toLowerCase();
  const running = Boolean(
    raw.running ||
      raw.isRunning ||
      rawStatus.includes('running') ||
      rawStatus === 'working' ||
      rawStatus === 'active' ||
      rawStatus === 'streaming'
  );
  const workspacePath = raw.workspacePath || raw.workspace || raw.cwd || raw.projectPath || '';
  const project = raw.projectName || raw.project || (workspacePath ? basename(workspacePath) : '');
  const updatedAt = raw.updatedAt || raw.lastModified || raw.modifiedAt || raw.createdAt || raw.mtime || '';
  const turns = Number(raw.userTurns ?? raw.turns ?? raw.turnCount ?? raw.messageCount ?? raw.stepCount ?? 0) || 0;
  return {
    id,
    title: raw.title || raw.name || `Session ${shortId(id)}`,
    status: running ? 'running' : rawStatus.includes('wait') ? 'waiting' : rawStatus.includes('err') || rawStatus.includes('fail') ? 'error' : 'idle',
    rawStatus,
    running,
    pinned: Boolean(raw.pinned || raw.isPinned),
    starred: Boolean(raw.starred || raw.isStarred),
    archived: Boolean(raw.archived || raw.isArchived),
    project,
    projectId: isGenuineProjectId(raw.projectId) ? raw.projectId : '',
    workspacePath,
    model: raw.model || raw.modelName || raw.preferredModel || '',
    turns,
    totalErrors: Number(raw.totalErrors ?? 0) || 0,
    tags: Array.isArray(raw.tags) ? raw.tags : [],
    isSwarm: Boolean(raw.hasSwarm || raw.isSwarm || raw.swarm),
    swarmId: raw.swarmId || '',
    parentId: raw.parentConversationId || raw.parentId || '',
    updatedAt,
    snippet: raw.lastMessage || raw.summary || raw.preview || raw.snippet || '',
    events: Array.isArray(raw.events)
      ? raw.events
      : Array.isArray(raw.messages)
        ? raw.messages
        : Array.isArray(raw.transcript)
          ? raw.transcript
          : null,
  };
}

function extractGoalText(rawGoal) {
  if (!rawGoal) return '';
  if (typeof rawGoal === 'string') return rawGoal;
  if (typeof rawGoal === 'object') {
    const parts = [rawGoal.title, rawGoal.line, rawGoal.summary].filter((x) => typeof x === 'string' && x.trim());
    return parts.join(' — ');
  }
  return '';
}

function normalizeSwarm(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.id || raw.swarmId || raw.conversationId || '';
  if (!id) return null;
  const plan = raw.plan && typeof raw.plan === 'object' ? raw.plan : {};

  const workersRaw = raw.members || raw.workers || raw.roster || raw.agents || [];
  const workers = Array.isArray(workersRaw)
    ? workersRaw.map((w) => {
        const st = w.killed
          ? 'killed'
          : String(w.state || w.status || w.wakeMode || 'waiting').toLowerCase();
        return {
          name: w.name || w.id || w.agent || 'worker',
          status: st,
          model: w.model || w.modelName || '',
          focus: w.task || w.focus || w.parkedOn || w.summary || '',
          role: w.role || 'worker',
          conversationId: w.conversationId || '',
        };
      })
    : [];

  const threadsRaw = Array.isArray(raw.threads) ? raw.threads : Array.isArray(plan.threads) ? plan.threads : [];
  const threads = threadsRaw
    .filter((t) => t && typeof t === 'object')
    .map((t, idx) => ({
      id: t.id || `t-${idx + 1}`,
      title: t.title || t.name || `Thread ${idx + 1}`,
      goal: typeof t.goal === 'string' ? t.goal : extractGoalText(t.goal),
      tasks: Array.isArray(t.tasks) ? t.tasks.map(String) : [],
    }));

  const messagesRaw = raw.messages || raw.board || raw.feed || [];
  const messages = Array.isArray(messagesRaw)
    ? messagesRaw.map((m, idx) => ({
        seq: m.seq ?? m.id ?? idx + 1,
        agent: m.agent || m.sender || m.from || m.author || 'member',
        text: m.text || m.body || m.message || m.content || '',
        channel: m.kind || m.channel || '',
        time: m.time || m.timestamp || m.createdAt || '',
        source: m.source || 'board',
      }))
    : [];

  const workingCount =
    typeof raw.activeCount === 'number'
      ? raw.activeCount
      : workers.filter((w) => w.status === 'working' || w.status === 'running').length;

  const goalText = extractGoalText(raw.goal) || extractGoalText(plan.goal) || raw.objective || '';

  return {
    id,
    title: raw.title || (typeof raw.goal === 'object' && raw.goal?.title) || plan.title || raw.name || `Swarm ${shortId(id)}`,
    goal: goalText,
    threads,
    status: String(raw.status || (workingCount > 0 ? 'active' : 'waiting')).toLowerCase(),
    workers,
    workingCount,
    messageCount: Number(raw.messageCount ?? raw.lastSeq ?? raw.boardHead ?? messages.length) || 0,
    messages,
    updatedAt: raw.updatedAt || raw.lastActivity || raw.modifiedAt || raw.createdAt || '',
  };
}

function formatCommitSummary(rawCommit) {
  if (!rawCommit) return '';
  if (typeof rawCommit === 'string') return rawCommit;
  if (typeof rawCommit === 'object') {
    const hash = rawCommit.hash ? String(rawCommit.hash).slice(0, 7) : '';
    const subj = rawCommit.subject || rawCommit.message || '';
    return [hash, subj].filter(Boolean).join(' ');
  }
  return '';
}

function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const path = raw.path || raw.workspacePath || raw.cwd || raw.root || '';
  const projectId = isGenuineProjectId(raw.projectId) ? raw.projectId : '';
  const key = projectId || path || raw.id || raw.name || '';
  const name = raw.name || raw.title || basename(path) || 'Workspace';
  const git = raw.git && typeof raw.git === 'object' ? raw.git : {};
  const branch = raw.branch || git.branch || '';
  const dirty = Boolean(raw.dirty ?? raw.isDirty ?? git.dirty ?? git.isDirty ?? false);
  const dirtyCount = Number(raw.dirtyCount ?? git.dirtyCount ?? 0) || 0;
  const lastCommit = formatCommitSummary(raw.lastCommit || git.lastCommit || git.commit);
  const sessionCount = Number(raw.sessionCount ?? raw.sessionsCount ?? raw.conversations ?? 0) || 0;
  const runningCount = Number(raw.runningCount ?? 0) || 0;
  const recentSessionIds = Array.isArray(raw.recentSessionIds) ? raw.recentSessionIds : [];
  const sessionsPreview = Array.isArray(raw.sessionsPreview)
    ? raw.sessionsPreview.map(normalizeSession).filter(Boolean)
    : [];
  return {
    key,
    projectId,
    name,
    path,
    isGit: Boolean(raw.isGit ?? branch),
    branch,
    dirty,
    dirtyCount,
    lastCommit,
    sessionCount,
    runningCount,
    recentSessionIds,
    sessionsPreview,
    lastActivityAt: raw.lastActivityAt || '',
  };
}

function normalizeAgent(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const status = String(raw.state || raw.status || 'waiting').toLowerCase();
  return {
    id: raw.id || raw.name || '',
    name: raw.name || raw.agent || raw.id || 'Agent',
    role: raw.role || raw.type || raw.kind || 'worker',
    status,
    model: raw.model || raw.modelName || '',
    conversationId: raw.conversationId || '',
    parentId: raw.swarmId || raw.parentId || raw.parentConversationId || raw.sessionId || '',
    parentTitle: raw.swarmTitle || raw.parentTitle || raw.parentName || '',
    focus: raw.task || raw.focus || raw.currentFocus || raw.lastPost || raw.summary || '',
    updatedAt: raw.updatedAt || raw.lastSeen || '',
    isSwarmWorker: Boolean(raw.swarmId || raw.type === 'swarm_worker' || raw.kind === 'swarm_worker'),
  };
}

function normalizePlugin(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    name: raw.displayName || raw.name || raw.id || 'Plugin',
    id: raw.id || raw.name || '',
    version: raw.version || '',
    description: raw.description || '',
    enabled: raw.enabled !== undefined ? Boolean(raw.enabled) : raw.disabled ? false : true,
    skillsCount: Number(raw.skillCount ?? raw.skillsCount ?? (Array.isArray(raw.skills) ? raw.skills.length : 0)) || 0,
    toolsCount: Number(raw.toolCount ?? raw.toolsCount ?? (Array.isArray(raw.tools) ? raw.tools.length : 0)) || 0,
  };
}

function normalizeMcp(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const rawState = String(raw.status || raw.state || (raw.ready ? 'READY' : 'CONFIGURED')).toUpperCase();
  let status = 'CONFIGURED';
  if (raw.ready === true || rawState.includes('READY') || rawState === 'CONNECTED' || rawState === 'OK') status = 'READY';
  else if (rawState.includes('ERROR') || rawState.includes('FAIL')) status = 'ERROR';
  else if (rawState.includes('DISABLED')) status = 'DISABLED';
  else if (rawState.includes('CONFIG') || rawState.includes('DISCOVER') || rawState.includes('ACTIVE')) status = rawState;
  else status = rawState.replace(/^MCP_SERVER_STATUS_/, '') || 'CONFIGURED';
  return {
    name: raw.name || raw.originalName || raw.serverName || raw.id || 'MCP Server',
    pluginName: raw.pluginName || '',
    status,
    toolCount: Number(raw.toolCount ?? raw.toolsCount ?? (Array.isArray(raw.tools) ? raw.tools.length : 0)) || 0,
    error: raw.error || raw.errorMessage || '',
  };
}

function normalizeDevice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    id: raw.deviceId || raw.id || '',
    name: raw.deviceName || raw.name || 'Mobile Device',
    platform: raw.platform || 'mobile',
    pairedAt: raw.pairedAt || raw.createdAt || '',
    lastSeen: raw.lastSeenAt || raw.lastSeen || raw.lastActiveAt || raw.updatedAt || '',
    revoked: Boolean(raw.revoked),
    revokedAt: raw.revokedAt || '',
    ipMasked: raw.ipMasked || '',
  };
}

const respondingAlertIds = new Set();
let actionCountdownTimer = null;

function isAlertPendingAction(alert) {
  return Boolean(alert && alert.actionable && String(alert.status || '').toLowerCase() === 'pending');
}

function normalizeAlert(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const tsRaw = raw.createdAt || raw.timestamp || raw.time || Date.now();
  const ts = typeof tsRaw === 'number' ? tsRaw : Date.parse(String(tsRaw)) || Date.now();
  const kind = String(raw.kind || 'info').toLowerCase();
  const actionable = Boolean(raw.actionable || kind === 'approval' || kind === 'question');
  const status = String(raw.status || (actionable ? 'pending' : 'info')).toLowerCase();
  return {
    id: raw.id || `${ts}-${Math.random().toString(36).slice(2, 7)}`,
    title: raw.title || 'Antigravity Alert',
    body: raw.body || raw.message || '',
    severity: String(raw.severity || raw.level || 'info').toLowerCase(),
    kind,
    actionable,
    status,
    conversationId: raw.conversationId || raw.conversation_id || raw.sessionId || '',
    swarmId: raw.swarmId || raw.swarm_id || '',
    projectName: raw.projectName || '',
    sessionTitle: raw.sessionTitle || '',
    toolName: raw.toolName || '',
    commandPreview: raw.commandPreview || '',
    options: Array.isArray(raw.options)
      ? raw.options.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 8)
      : [],
    approvalId: raw.approvalId || '',
    expiresAt: raw.expiresAt || '',
    resolution: raw.resolution && typeof raw.resolution === 'object' ? raw.resolution : null,
    source: raw.source || 'bridge',
    timestamp: ts,
  };
}

/* ==================== DATA FETCHING ==================== */
async function syncAll({ silent = false } = {}) {
  if (!state.auth) return;

  try {
    const [overview, sessions, swarms, projects, agents, plugins, mcp, devices, alerts] =
      await Promise.allSettled([
        apiFetch('/api/v1/overview'),
        apiFetch('/api/v1/sessions?includeArchived=true&limit=100'),
        apiFetch('/api/v1/swarms'),
        apiFetch('/api/v1/projects'),
        apiFetch('/api/v1/agents'),
        apiFetch('/api/v1/plugins'),
        apiFetch('/api/v1/mcp'),
        apiFetch('/api/v1/devices'),
        apiFetch('/api/v1/alerts'),
      ]);

    if (overview.status === 'fulfilled' && overview.value) {
      applyOverview(overview.value);
    }
    if (sessions.status === 'fulfilled') {
      state.sessions = pickArray(sessions.value, ['sessions', 'conversations', 'items'])
        .map(normalizeSession)
        .filter(Boolean);
    }
    if (swarms.status === 'fulfilled') {
      state.swarms = pickArray(swarms.value, ['swarms', 'items'])
        .map(normalizeSwarm)
        .filter(Boolean);
    }
    if (projects.status === 'fulfilled') {
      state.projects = pickArray(projects.value, ['projects', 'workspaces', 'items'])
        .map(normalizeProject)
        .filter(Boolean);
    }
    if (agents.status === 'fulfilled') {
      state.agents = pickArray(agents.value, ['agents', 'workers', 'subagents', 'items'])
        .map(normalizeAgent)
        .filter(Boolean);
    }
    if (plugins.status === 'fulfilled') {
      const pVal = plugins.value || {};
      state.plugins = pickArray(pVal, ['plugins', 'items']).map(normalizePlugin).filter(Boolean);
      state.standaloneSkills = Array.isArray(pVal.standaloneSkills)
        ? pVal.standaloneSkills.map((s) => ({
            name: s.name || 'skill',
            description: s.description || '',
          }))
        : [];
    }
    if (mcp.status === 'fulfilled') {
      state.mcpServers = pickArray(mcp.value, ['servers', 'mcpServers', 'states', 'items'])
        .map(normalizeMcp)
        .filter(Boolean);
    }
    if (devices.status === 'fulfilled') {
      const dVal = devices.value || {};
      if (dVal.currentDeviceId) state.currentDeviceId = dVal.currentDeviceId;
      if (typeof dVal.maxPairedDevices === 'number') state.maxPairedDevices = dVal.maxPairedDevices;
      state.devices = pickArray(dVal, ['devices', 'items']).map(normalizeDevice).filter(Boolean);
      state.activeDevicesCount =
        typeof dVal.activeCount === 'number'
          ? dVal.activeCount
          : state.devices.filter((d) => !d.revoked).length;
    }
    if (alerts.status === 'fulfilled') {
      const incoming = pickArray(alerts.value, ['alerts', 'notifications', 'items'])
        .map(normalizeAlert)
        .filter(Boolean);
      mergeAlerts(incoming);
    }

    state.hasSynced = true;
    state.lastSyncAt = Date.now();
    persistCache();
    renderAll();

    if (!state.healthStatus) {
      checkBridgeHealth().catch(() => undefined);
    }
    if (state.activeView === 'project' && state.openProject) {
      loadProjectSessions(state.openProject, { silent: true }).catch(() => undefined);
    }
    if (state.activeView === 'chat' && state.openSessionId) {
      loadSessionDetail(state.openSessionId, { silent: true }).catch(() => undefined);
    }
    if (state.activeView === 'swarm-room' && state.openSwarmId) {
      loadSwarmDetail(state.openSwarmId, { silent: true }).catch(() => undefined);
    }
  } catch (err) {
    if (!silent) showToast(err.message || 'Sync failed', 'error');
  }
}

function applyOverview(ov) {
  state.overview = ov;
  if (ov.hostName && state.auth) {
    state.auth.hostName = ov.hostName;
  }
  if (ov.lsConnected !== undefined) state.lsConnected = Boolean(ov.lsConnected);
  else if (ov.languageServer?.connected !== undefined) state.lsConnected = Boolean(ov.languageServer.connected);
  else if (ov.antigravity?.connected !== undefined) state.lsConnected = Boolean(ov.antigravity.connected);
  state.lsMode = ov.lsVersion || ov.mode || (state.lsConnected ? 'LS Connected' : 'Local FS');
  if (Array.isArray(ov.models) && ov.models.length) {
    syncModelUi();
  }
}

function mergeAlerts(incoming) {
  const byId = new Map();
  for (const item of [...incoming, ...state.alerts]) {
    if (!item || !item.id) continue;
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  state.alerts = Array.from(byId.values())
    .sort((a, b) => b.timestamp - a.timestamp)
    .slice(0, 100);
}

/* ==================== LIVE SSE STREAM ==================== */
function setSseStatus(status) {
  state.sseStatus = status;
  renderConnectionStatus();
  renderDiagnostics();
}

let lastSseActivityAt = 0;
let lastSseEventId = '';
let hasConnectedSseOnce = false;
let sseWatchdogTimer = null;

function stopSseWatchdog() {
  if (sseWatchdogTimer) {
    clearInterval(sseWatchdogTimer);
    sseWatchdogTimer = null;
  }
}

function startSseWatchdog() {
  stopSseWatchdog();
  sseWatchdogTimer = setInterval(() => {
    if (!state.auth || document.hidden || navigator.onLine === false) return;
    if (lastSseActivityAt > 0 && Date.now() - lastSseActivityAt > 30000) {
      sseRetryDelay = 1000;
      connectSse();
    }
  }, 10000);
}

function connectSse() {
  if (!state.auth?.token || !state.auth?.baseUrl) return;
  if (eventSource) {
    try { eventSource.close(); } catch { /* ignore */ }
    eventSource = null;
  }
  if (sseRetryTimer) {
    clearTimeout(sseRetryTimer);
    sseRetryTimer = null;
  }

  setSseStatus(navigator.onLine === false ? 'offline' : 'connecting');

  const lastIdParam = lastSseEventId ? `&lastEventId=${encodeURIComponent(lastSseEventId)}` : '';
  const streamUrl = `${state.auth.baseUrl}/api/v1/stream?token=${encodeURIComponent(state.auth.token)}${lastIdParam}`;
  try {
    eventSource = new EventSource(streamUrl);
  } catch {
    setSseStatus('offline');
    scheduleSseReconnect();
    return;
  }

  eventSource.onopen = () => {
    const isReconnect = hasConnectedSseOnce;
    hasConnectedSseOnce = true;
    sseRetryDelay = 1000;
    lastSseActivityAt = Date.now();
    setSseStatus('live');
    startSseWatchdog();
    if (isReconnect) {
      syncAll({ silent: true }).catch(() => undefined);
      if (state.activeView === 'chat' && state.openSessionId && state.openSessionId !== '__pending__') {
        scheduleSessionDetailRefresh(state.openSessionId);
      } else if (state.activeView === 'swarm-room' && state.openSwarmId) {
        loadSwarmDetail(state.openSwarmId, { silent: true }).catch(() => undefined);
      }
    }
  };

  eventSource.onerror = () => {
    setSseStatus(navigator.onLine === false ? 'offline' : 'connecting');
    if (eventSource) {
      try { eventSource.close(); } catch { /* ignore */ }
      eventSource = null;
    }
    scheduleSseReconnect();
  };

  const handleEventPayload = (eventType, rawData, evObj = null) => {
    lastSseActivityAt = Date.now();
    if (evObj?.lastEventId) lastSseEventId = String(evObj.lastEventId);
    setSseStatus('live');
    if (eventType === 'heartbeat') return;
    state.lastSyncAt = Date.now();
    let data = null;
    try {
      data = rawData ? JSON.parse(rawData) : null;
    } catch {
      data = { raw: rawData };
    }
    if (!data) return;

    const kind = eventType === 'message' ? (data.type || data.event || 'message') : eventType;
    const payload = data.payload !== undefined ? data.payload : data.data !== undefined ? data.data : data;

    if (kind === 'overview') {
      applyOverview(payload);
      renderEmptyCanvasMeta();
      renderConnectionStatus();
      renderDiagnostics();
    } else if (kind === 'session_update' || kind === 'sessions') {
      refreshSessionsOnly().catch(() => undefined);
      if (state.activeView === 'chat' && state.openSessionId && state.openSessionId !== '__pending__') {
        const watched = new Set([state.openSessionId]);
        if (state.openSessionDetail?.activeConversationId) watched.add(state.openSessionDetail.activeConversationId);
        if (state.activeContinuationId) watched.add(state.activeContinuationId);
        if (Array.isArray(state.openSessionDetail?.continuations)) {
          for (const c of state.openSessionDetail.continuations) {
            const cid = typeof c === 'string' ? c : c?.id;
            if (cid) watched.add(cid);
          }
        }
        const targets = new Set();
        for (const k of ['id', 'sessionId', 'parentSessionId', 'conversationId', 'activeConversationId']) {
          if (payload?.[k]) targets.add(payload[k]);
        }
        if (payload?.session?.id) targets.add(payload.session.id);
        if (Array.isArray(payload?.changedSessionIds)) {
          for (const cid of payload.changedSessionIds) {
            if (cid) targets.add(cid);
          }
        }
        const matchesOpen = targets.size === 0 || [...targets].some((t) => watched.has(t));
        if (matchesOpen && payload?.action !== 'deleted') {
          scheduleSessionDetailRefresh(state.openSessionId);
        }
      }
    } else if (kind === 'swarm_update' || kind === 'swarms') {
      refreshSwarmsOnly().catch(() => undefined);
      if (state.activeView === 'swarm-room' && state.openSwarmId && (!payload?.swarmId || payload.swarmId === state.openSwarmId)) {
        loadSwarmDetail(state.openSwarmId, { silent: true }).catch(() => undefined);
      }
    } else if (kind === 'alert' || kind === 'notification') {
      const alert = normalizeAlert(payload);
      if (alert) {
        mergeAlerts([alert]);
        persistCache();
        renderActionPromptBanner();
        renderAlerts();
        renderSidebarCounts();
        playNotificationChime(alert.kind);
        if (!isAlertPendingAction(alert)) {
          showToast(
            `${alert.title}${alert.body ? `: ${alert.body}` : ''}`,
            alert.severity === 'error' || alert.kind === 'error' ? 'error' : alert.kind === 'completed' ? 'success' : 'info',
            3600
          );
        }
        maybeShowWebNotification(alert);
        if (
          alert.conversationId &&
          state.activeView === 'chat' &&
          state.openSessionId &&
          state.openSessionId !== '__pending__'
        ) {
          const matchesOpen =
            alert.conversationId === state.openSessionId ||
            alert.conversationId === state.openSessionDetail?.activeConversationId ||
            alert.conversationId === state.activeContinuationId;
          if (matchesOpen) {
            scheduleSessionDetailRefresh(state.openSessionId);
          }
        }
      }
    } else if (kind === 'alert_resolved') {
      const resolved = normalizeAlert(payload);
      if (resolved) {
        respondingAlertIds.delete(resolved.id);
        mergeAlerts([resolved]);
        persistCache();
        closeWebNotification(resolved.id);
        renderActionPromptBanner();
        renderAlerts();
        renderSidebarCounts();
      }
    }
  };

  eventSource.onmessage = (ev) => handleEventPayload('message', ev.data, ev);
  for (const name of ['overview', 'session_update', 'swarm_update', 'alert', 'alert_resolved', 'connected', 'heartbeat']) {
    eventSource.addEventListener(name, (ev) => handleEventPayload(name, ev.data, ev));
  }
}

function scheduleSseReconnect() {
  if (!state.auth) return;
  if (sseRetryTimer) clearTimeout(sseRetryTimer);
  const jitter = Math.round(100 + Math.random() * 450);
  const delay = sseRetryDelay + jitter;
  sseRetryDelay = Math.min(15000, Math.round(sseRetryDelay * 1.6));
  sseRetryTimer = setTimeout(() => connectSse(), delay);
}

function stopLiveSync() {
  stopSseWatchdog();
  if (eventSource) {
    try { eventSource.close(); } catch { /* ignore */ }
    eventSource = null;
  }
  if (sseRetryTimer) {
    clearTimeout(sseRetryTimer);
    sseRetryTimer = null;
  }
  if (pollTimer) {
    clearInterval(pollTimer);
    pollTimer = null;
  }
  if (sessionRefreshTimer) {
    clearTimeout(sessionRefreshTimer);
    sessionRefreshTimer = null;
  }
  sessionRefreshPendingId = null;
  stopChatLivePoll();
}

function startLiveSync() {
  connectSse();
  if (pollTimer) clearInterval(pollTimer);
  pollTimer = setInterval(() => {
    if (!document.hidden && state.auth) {
      syncAll({ silent: true }).catch(() => undefined);
    }
  }, 30000);
}

let sessionRefreshTimer = null;
let sessionRefreshInFlight = false;
let sessionRefreshPendingId = null;

function scheduleSessionDetailRefresh(sessionId) {
  if (!sessionId || sessionId === '__pending__') return;
  sessionRefreshPendingId = sessionId;
  if (sessionRefreshTimer) clearTimeout(sessionRefreshTimer);
  sessionRefreshTimer = setTimeout(async () => {
    sessionRefreshTimer = null;
    if (sessionRefreshInFlight) return;
    const targetId = sessionRefreshPendingId;
    sessionRefreshPendingId = null;
    if (!targetId || state.openSessionId !== targetId) return;
    sessionRefreshInFlight = true;
    try {
      await loadSessionDetail(targetId, { silent: true, skipEtag: true });
    } catch {
      // non-fatal
    } finally {
      sessionRefreshInFlight = false;
      if (sessionRefreshPendingId && sessionRefreshPendingId === state.openSessionId) {
        scheduleSessionDetailRefresh(sessionRefreshPendingId);
      }
    }
  }, 120);
}

function startChatLivePoll() {
  stopChatLivePoll();
  state.awaitingReplyUntil = Date.now() + 180000;
  chatPollTimer = setInterval(() => {
    if (!state.openSessionId || state.openSessionId === '__pending__' || Date.now() > state.awaitingReplyUntil) {
      stopChatLivePoll();
      return;
    }
    loadSessionDetail(state.openSessionId, { silent: true, skipEtag: true }).catch(() => undefined);
  }, 1500);
}

function stopChatLivePoll() {
  if (chatPollTimer) {
    clearInterval(chatPollTimer);
    chatPollTimer = null;
  }
  state.awaitingReplyUntil = 0;
}

async function refreshSessionsOnly() {
  const res = await apiFetch('/api/v1/sessions?includeArchived=true&limit=100');
  state.sessions = pickArray(res, ['sessions', 'conversations', 'items'])
    .map(normalizeSession)
    .filter(Boolean);
  persistCache();
  renderSidebarChats();
  renderSidebarCounts();
  renderEmptyCanvasMeta();
  if (state.openProject) {
    const merged = mergeProjectSessions(state.openProject, state.openProjectSessions);
    state.openProjectSessions = merged;
    renderProjectHeader(state.openProject, merged.length);
    renderProjectSessions(merged);
  }
}

async function refreshSwarmsOnly() {
  const res = await apiFetch('/api/v1/swarms');
  state.swarms = pickArray(res, ['swarms', 'items'])
    .map(normalizeSwarm)
    .filter(Boolean);
  persistCache();
  renderSwarms();
  renderSidebarCounts();
  renderEmptyCanvasMeta();
}

/* ==================== WEB NOTIFICATIONS ==================== */
function updateNotificationBanner() {
  const statusEl = $('notif-status-text');
  const btn = $('btn-enable-notifs');
  if (!statusEl || !btn) return;
  if (!('Notification' in window)) {
    statusEl.textContent = 'Not supported in this browser.';
    btn.hidden = true;
    return;
  }
  if (Notification.permission === 'granted') {
    statusEl.textContent = 'Enabled — real device notifications active.';
    btn.textContent = 'Test';
    btn.disabled = false;
  } else if (Notification.permission === 'denied') {
    statusEl.textContent = 'Blocked in browser site settings.';
    btn.textContent = 'Blocked';
    btn.disabled = true;
  } else {
    statusEl.textContent = 'Enable OS notifications for completions, questions & approvals.';
    btn.textContent = 'Enable';
    btn.disabled = false;
  }
}

async function requestNotificationOptIn() {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    maybeShowWebNotification({
      id: `agm_test_${Date.now()}`,
      title: 'Antigravity Mobile',
      body: 'Device notifications are active. Completions, questions, and approvals will pop up here.',
      kind: 'completed',
      severity: 'success',
    });
    showToast('Test device notification sent', 'success', 2000);
    return;
  }
  try {
    const result = await Notification.requestPermission();
    updateNotificationBanner();
    if (result === 'granted') {
      maybeShowWebNotification({
        id: `agm_enabled_${Date.now()}`,
        title: 'Antigravity Mobile',
        body: 'Device notifications enabled for completions, questions, and command approvals.',
        kind: 'completed',
        severity: 'success',
      });
      showToast('Device notifications enabled', 'success');
    } else {
      showToast('Notification permission not granted', 'info');
    }
  } catch {
    showToast('Could not request notification permission', 'error');
  }
}

function playNotificationChime(kind = 'info') {
  if (document.hidden) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = kind === 'approval' || kind === 'question'
      ? [659.25, 880]
      : kind === 'error'
        ? [440, 349.23]
        : [587.33];
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);
      gain.gain.setValueAtTime(0.001, now + i * 0.11);
      gain.gain.exponentialRampToValueAtTime(0.055, now + i * 0.11 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 0.18);
    });
    setTimeout(() => { try { ctx.close(); } catch { /* ignore */ } }, 600);
  } catch {
    // Autoplay restriction or unsupported — silent fallback
  }
}

function closeWebNotification(alertId) {
  if (!alertId || !navigator.serviceWorker?.ready) return;
  navigator.serviceWorker.ready
    .then((reg) => (reg.getNotifications ? reg.getNotifications({ tag: alertId }) : []))
    .then((notifs) => {
      for (const n of notifs) {
        try { n.close(); } catch { /* ignore */ }
      }
    })
    .catch(() => undefined);
}

function maybeShowWebNotification(alert) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const pendingAction = isAlertPendingAction(alert);

  const bodyLines = [];
  if (alert.body) bodyLines.push(alert.body);
  if (alert.commandPreview) bodyLines.push(`$ ${alert.commandPreview}`);
  if (alert.options?.length) bodyLines.push(`Options: ${alert.options.slice(0, 4).join(' · ')}`);

  const minimalOpts = {
    body: bodyLines.join('\n') || 'Tap to open Antigravity Mobile',
    tag: alert.id,
    renotify: true,
    requireInteraction: pendingAction,
    vibrate: pendingAction ? [180, 90, 220] : [140],
    data: {
      alertId: alert.id,
      conversationId: alert.conversationId || '',
      swarmId: alert.swarmId || '',
    },
  };
  const baseOpts = {
    ...minimalOpts,
    icon: './icons/icon-192.svg',
    badge: './icons/icon-192.svg',
  };

  if (navigator.serviceWorker?.ready) {
    const swOpts = { ...baseOpts };
    if (pendingAction && alert.kind === 'approval') {
      swOpts.actions = [
        { action: 'approve', title: 'Approve' },
        { action: 'deny', title: 'Deny' },
      ];
    } else if (pendingAction && alert.kind === 'question') {
      swOpts.actions = [{ action: 'open', title: 'Answer' }];
    } else if (alert.conversationId) {
      swOpts.actions = [{ action: 'open', title: 'Open Chat' }];
    }
    navigator.serviceWorker.ready
      .then((reg) =>
        reg.showNotification(alert.title, swOpts).catch(() => reg.showNotification(alert.title, minimalOpts))
      )
      .catch(() => {
        try { new Notification(alert.title, baseOpts); } catch { /* ignore */ }
      });
  } else {
    try { new Notification(alert.title, baseOpts); } catch { /* ignore */ }
  }
}

/* ==================== SIDEBAR CONTROLLER ==================== */
function openSidebar() {
  state.sidebarOpen = true;
  $('app-shell')?.classList.add('sidebar-open');
  $('sidebar')?.setAttribute('aria-hidden', 'false');
  $('btn-open-sidebar')?.setAttribute('aria-expanded', 'true');
  renderSidebar();
}

function closeSidebar() {
  state.sidebarOpen = false;
  $('app-shell')?.classList.remove('sidebar-open');
  $('sidebar')?.setAttribute('aria-hidden', 'true');
  $('btn-open-sidebar')?.setAttribute('aria-expanded', 'false');
}

function toggleSidebar() {
  if (state.sidebarOpen) closeSidebar();
  else openSidebar();
}

/* ==================== VIEW NAVIGATION ==================== */
const STAGE_VIEW_IDS = [
  'chat',
  'project',
  'swarms',
  'swarm-room',
  'agents',
  'control',
  'alerts',
];

function setActiveView(viewName) {
  if (!STAGE_VIEW_IDS.includes(viewName)) return;
  if (state.activeView !== viewName) {
    state.previousView = state.activeView;
  }
  state.activeView = viewName;

  for (const name of STAGE_VIEW_IDS) {
    const el = $(`view-${name}`);
    if (el) el.hidden = name !== viewName;
  }

  document.querySelectorAll('.sb-nav-row').forEach((row) => {
    row.classList.toggle('is-active', row.dataset.navView === viewName);
  });

  renderTopbar();
  renderSidebarProjects();
  renderSidebarChats();
}

function startNewChat({ project = null, focus = false } = {}) {
  stopChatLivePoll();
  state.openSessionId = null;
  state.openSessionDetail = null;
  state.sessionPagination = { totalEvents: 0, oldestIndex: 0, hasMore: false, loadingOlder: false };
  state.sessionForceBottom = false;
  state.sessionVirtualBlocks = [];
  state.sessionHeightCache.clear();
  state.activeContinuationId = null;
  state.optimisticTurns = [];
  state.chatParentProject = null;
  state.draftProject = project || null;
  $('detail-continuation-banner').hidden = true;
  if ($('chat-swarm-banner')) $('chat-swarm-banner').hidden = true;
  $('btn-session-bottom').hidden = true;

  closeSidebar();
  setActiveView('chat');
  renderChatCanvasMode();
  renderComposerContext();
  if (focus) {
    setTimeout(() => $('composer-input')?.focus(), 80);
  }
}

function renderChatCanvasMode() {
  const isEmpty = !state.openSessionId;
  const emptyEl = $('chat-empty-canvas');
  const activeEl = $('chat-active-pane');
  if (emptyEl) emptyEl.hidden = !isEmpty;
  if (activeEl) activeEl.hidden = isEmpty;

  const input = $('composer-input');
  if (input) {
    input.placeholder = isEmpty
      ? state.draftProject
        ? `Message in ${state.draftProject.name}…`
        : 'Message Antigravity'
      : 'Ask a follow-up…';
  }
  renderTopbar();
}

function renderComposerContext() {
  const bar = $('composer-context-bar');
  const label = $('composer-project-label');
  if (!bar || !label) return;
  const show = !state.openSessionId && Boolean(state.draftProject);
  bar.hidden = !show;
  if (show) {
    label.textContent = state.draftProject.name;
  }
}

function renderTopbar() {
  const view = state.activeView;
  const hamburger = $('btn-open-sidebar');
  const backBtn = $('btn-topbar-back');
  const backLabel = $('topbar-back-label');
  const modelPill = $('btn-model-picker');
  const titleWrap = $('topbar-title-wrap');
  const titleEl = $('topbar-title');
  const subEl = $('topbar-subtitle');
  const newChatBtn = $('btn-new-chat');
  const swarmQuickBtn = $('btn-chat-swarm');
  const swarmQuickDot = $('topbar-swarm-dot');
  const overflowBtn = $('btn-chat-overflow');
  const refreshBtn = $('btn-topbar-refresh');
  const alertsReadBtn = $('btn-alerts-read');

  // Reset defaults
  hamburger.hidden = false;
  backBtn.hidden = true;
  backLabel.textContent = '';
  modelPill.hidden = true;
  titleWrap.hidden = true;
  subEl.hidden = true;
  newChatBtn.hidden = true;
  if (swarmQuickBtn) {
    swarmQuickBtn.hidden = true;
    swarmQuickBtn.classList.remove('is-active');
  }
  if (swarmQuickDot) swarmQuickDot.hidden = true;
  overflowBtn.hidden = true;
  refreshBtn.hidden = true;
  alertsReadBtn.hidden = true;

  if (view === 'chat') {
    modelPill.hidden = false;
    newChatBtn.hidden = false;
    if (state.openSessionId) {
      overflowBtn.hidden = false;
      const attachedSwarm = findAttachedSwarm(state.openSessionDetail);
      if (attachedSwarm && swarmQuickBtn) {
        const isActive = attachedSwarm.active;
        swarmQuickBtn.hidden = false;
        swarmQuickBtn.classList.toggle('is-active', isActive);
        if (swarmQuickDot) swarmQuickDot.hidden = !isActive;
        // Keep topbar-right <= 2 icons on mobile so the centered model/effort pill never collides
        newChatBtn.hidden = true;
      }
      if (state.chatParentProject) {
        hamburger.hidden = true;
        backBtn.hidden = false;
        backLabel.textContent = state.chatParentProject.name;
      }
    }
    renderChatSwarmBanner();
  } else if (view === 'project') {
    titleWrap.hidden = false;
    titleEl.textContent = state.openProject?.name || 'Project';
    newChatBtn.hidden = false;
  } else if (view === 'swarms') {
    titleWrap.hidden = false;
    titleEl.textContent = 'Swarms';
    newChatBtn.hidden = false;
  } else if (view === 'swarm-room') {
    hamburger.hidden = true;
    backBtn.hidden = false;
    backLabel.textContent = '';
    titleWrap.hidden = false;
    const sw = state.openSwarmDetail;
    titleEl.textContent = sw?.title || 'Swarm Room';
    if (sw) {
      subEl.textContent = `${sw.workers.length} workers · ${sw.messages.length} posts`;
      subEl.hidden = false;
    }
    refreshBtn.hidden = false;
  } else if (view === 'agents') {
    titleWrap.hidden = false;
    titleEl.textContent = 'Agents';
    newChatBtn.hidden = false;
  } else if (view === 'control') {
    titleWrap.hidden = false;
    titleEl.textContent = 'Control & MCP';
    refreshBtn.hidden = false;
  } else if (view === 'alerts') {
    hamburger.hidden = true;
    backBtn.hidden = false;
    backLabel.textContent = '';
    titleWrap.hidden = false;
    titleEl.textContent = 'Alerts';
    alertsReadBtn.hidden = false;
  }
}

/* ==================== RENDERERS ==================== */
function renderAll() {
  syncModelUi();
  renderConnectionStatus();
  renderSidebar();
  renderEmptyCanvasMeta();
  renderSwarms();
  renderAgents();
  renderMcp();
  renderPlugins();
  renderDevices();
  renderActionPromptBanner();
  renderAlerts();
  renderDiagnostics();
  updateNotificationBanner();
  renderTopbar();
}

function dotClassForStatus(status, { isWorker = false } = {}) {
  const s = String(status || '').toLowerCase();
  if (s === 'running' || s === 'working' || s === 'active' || s === 'ready') return 'dot-live';
  if (isWorker) {
    if (s === 'stopped' || s === 'paused') return 'dot-amber';
    if (s === 'killed' || s === 'error' || s === 'failed') return 'dot-rose';
    return 'dot-muted';
  }
  if (s === 'waiting' || s === 'stopped') return 'dot-amber';
  if (s === 'error' || s === 'failed' || s === 'killed') return 'dot-rose';
  return 'dot-muted';
}

const RAW_IPV4_RE = /^(?:\d{1,3}\.){3}\d{1,3}$/;

function describeBridgeEndpoint(baseUrl) {
  const raw = String(baseUrl || '').trim();
  if (!raw) {
    return { modeLabel: 'Not connected', badgeLabel: 'Offline', shortEndpoint: 'Not paired', isTunnel: false, isLocal: false };
  }
  try {
    const u = new URL(raw);
    const host = u.hostname.toLowerCase();
    const portSuffix = u.port && !((u.protocol === 'https:' && u.port === '443') || (u.protocol === 'http:' && u.port === '80')) ? `:${u.port}` : '';
    const hostDisplay = `${host}${portSuffix}`;
    if (host.endsWith('.trycloudflare.com')) {
      return { modeLabel: 'Cloudflare Tunnel', badgeLabel: 'Tunnel', shortEndpoint: host, isTunnel: true, isLocal: false };
    }
    if (host === '127.0.0.1' || host === 'localhost' || host === '10.0.2.2' || host === '::1') {
      return { modeLabel: 'Local / ADB', badgeLabel: 'Local', shortEndpoint: hostDisplay, isTunnel: false, isLocal: true };
    }
    if (u.protocol === 'https:' && !RAW_IPV4_RE.test(host) && !host.endsWith('.local')) {
      return { modeLabel: 'Remote HTTPS', badgeLabel: 'Tunnel', shortEndpoint: hostDisplay, isTunnel: true, isLocal: false };
    }
    return { modeLabel: 'Wi-Fi LAN', badgeLabel: 'LAN', shortEndpoint: hostDisplay, isTunnel: false, isLocal: false };
  } catch {
    return { modeLabel: 'Bridge', badgeLabel: 'LAN', shortEndpoint: raw, isTunnel: false, isLocal: false };
  }
}

function sanitizeHostDisplayName(rawHostName, endpoint) {
  const clean = String(rawHostName || '').trim();
  if (!clean || RAW_IPV4_RE.test(clean) || clean.toLowerCase() === 'localhost') {
    return endpoint?.isTunnel ? 'Cloudflare Tunnel' : 'Antigravity Host';
  }
  return clean;
}

function renderConnectionStatus() {
  const endpoint = describeBridgeEndpoint(state.auth?.baseUrl);
  const hostName = sanitizeHostDisplayName(state.auth?.hostName, endpoint);
  const sseText = state.sseStatus === 'live' ? 'Live' : state.sseStatus === 'offline' ? 'Offline' : 'Syncing';
  const dotCls = state.sseStatus === 'live' ? 'dot-live' : state.sseStatus === 'offline' ? 'dot-rose' : 'dot-amber';
  const runningCount = state.sessions.filter((s) => s.running).length;

  const sbHost = $('sb-host-name');
  if (sbHost) sbHost.textContent = hostName;
  const sbPill = $('sb-transport-pill');
  if (sbPill) {
    sbPill.textContent = endpoint.badgeLabel;
    sbPill.classList.toggle('is-tunnel', endpoint.isTunnel);
  }
  const sbSub = $('sb-endpoint-sub');
  if (sbSub) sbSub.textContent = `${sseText} · ${endpoint.shortEndpoint}`;
  const sbDot = $('sb-live-dot');
  if (sbDot) sbDot.className = `status-dot ${dotCls}`;

  const ctrlMode = $('ctrl-conn-mode');
  if (ctrlMode) {
    ctrlMode.textContent = endpoint.modeLabel;
    ctrlMode.classList.toggle('is-tunnel', endpoint.isTunnel);
  }
  const ctrlHost = $('ctrl-conn-host');
  if (ctrlHost) ctrlHost.textContent = hostName;
  const ctrlUrl = $('ctrl-conn-url');
  if (ctrlUrl) ctrlUrl.textContent = state.auth?.baseUrl || '—';

  const msHost = $('model-sheet-host');
  if (msHost) msHost.textContent = `${hostName} · ${endpoint.badgeLabel}`;
  const msDot = $('model-sheet-status-dot');
  if (msDot) msDot.className = `status-dot ${dotCls}`;
  const msSub = $('model-sheet-status-text');
  if (msSub) {
    const parts = [
      sseText,
      endpoint.shortEndpoint,
      runningCount > 0 ? `${runningCount} running` : 'Idle',
      state.lsConnected === true ? 'LS connected' : state.lsConnected === false ? 'Read-only' : '',
    ].filter(Boolean);
    msSub.textContent = parts.join(' · ');
  }
}

function renderEmptyCanvasMeta() {
  const el = $('empty-live-meta');
  if (!el) return;
  if (!state.hasSynced) {
    el.hidden = true;
    return;
  }
  const running = state.sessions.filter((s) => s.running).length;
  const activeSwarms = state.swarms.filter((sw) => sw.workingCount > 0 || sw.status === 'active').length;
  const parts = [];
  if (running > 0) parts.push(`${running} running`);
  if (activeSwarms > 0) parts.push(`${activeSwarms} active swarm${activeSwarms === 1 ? '' : 's'}`);
  if (parts.length === 0) {
    const totalChats = state.sessions.filter((s) => !s.archived).length;
    const totalProjs = state.projects.length;
    if (totalProjs > 0 || totalChats > 0) {
      parts.push(`${totalProjs} project${totalProjs === 1 ? '' : 's'}`, `${totalChats} chat${totalChats === 1 ? '' : 's'}`);
    }
  }
  if (!parts.length) {
    el.hidden = true;
    return;
  }
  el.hidden = false;
  const dotCls = running > 0 || activeSwarms > 0 ? 'dot-live dot-pulse' : state.sseStatus === 'live' ? 'dot-live' : 'dot-muted';
  el.innerHTML = `<span class="status-dot ${dotCls}" aria-hidden="true"></span><span>${esc(parts.join(' · '))}</span>`;
}

function renderSidebar() {
  renderSidebarCounts();
  renderSidebarProjects();
  renderSidebarChats();
}

function renderSidebarCounts() {
  const running = state.sessions.filter((s) => s.running).length;
  const activeSwarms = state.swarms.filter((sw) => sw.workingCount > 0 || sw.status === 'active' || sw.status === 'working').length;
  const unreadAlerts = state.alerts.filter((a) => a.timestamp > state.lastReadAlertTs).length;
  const mcpReady = state.mcpServers.filter((m) => m.status === 'READY' || m.status === 'CONFIGURED').length;
  const mcpTotal = state.mcpServers.length;

  const swDot = $('sb-swarms-dot');
  if (swDot) swDot.hidden = activeSwarms <= 0;
  const swCount = $('sb-swarms-count');
  if (swCount) swCount.textContent = String(state.swarms.length);
  const agCount = $('sb-agents-count');
  if (agCount) agCount.textContent = String(state.agents.length);
  const mcpEl = $('sb-mcp-ratio');
  if (mcpEl) mcpEl.textContent = mcpTotal > 0 ? `${mcpReady}/${mcpTotal}` : '—';
  const projCount = $('sb-projects-count');
  if (projCount) projCount.textContent = String(state.projects.length);

  const sbAlertsDot = $('sb-alerts-dot');
  if (sbAlertsDot) sbAlertsDot.hidden = unreadAlerts <= 0;
  const settingsAlertsCount = $('settings-alerts-count');
  if (settingsAlertsCount) settingsAlertsCount.textContent = unreadAlerts > 0 ? `${unreadAlerts} new` : String(state.alerts.length);

  // Subtle emerald/rose dot on top-left hamburger
  const hamDot = $('sidebar-status-dot');
  if (hamDot) {
    if (running > 0) {
      hamDot.hidden = false;
      hamDot.classList.remove('is-alert');
    } else if (unreadAlerts > 0) {
      hamDot.hidden = false;
      hamDot.classList.add('is-alert');
    } else {
      hamDot.hidden = true;
    }
  }
}

function renderSidebarProjects() {
  const container = $('sidebar-projects-list');
  if (!container) return;
  const q = state.sidebarQuery.trim().toLowerCase();

  const matches = state.projects
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => {
      if (!q) return true;
      return `${p.name} ${p.path} ${p.branch}`.toLowerCase().includes(q);
    });

  if (matches.length === 0) {
    const emptyText = q
      ? 'No matching projects'
      : !state.hasSynced
        ? 'Loading workspaces…'
        : 'No workspaces detected';
    setInnerHtmlIfChanged(
      'sb-projects',
      container,
      `<div class="sb-empty-hint">${emptyText}</div>`
    );
    return;
  }

  const html = matches
    .map(({ p, idx }) => {
      const isActive = state.activeView === 'project' && state.openProject?.key === p.key;
      return `
        <button type="button" class="sb-row${isActive ? ' is-active' : ''}" data-open-project-idx="${idx}">
          <span class="sb-row-left">
            <svg class="sb-icon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
            <span class="sb-label">${esc(p.name)}</span>
          </span>
          <span class="sb-row-right">
            ${p.runningCount > 0 ? '<span class="status-dot dot-live dot-pulse" aria-hidden="true"></span>' : ''}
            <span class="sb-badge mono">${esc(p.sessionCount)}</span>
          </span>
        </button>`;
    })
    .join('');

  setInnerHtmlIfChanged('sb-projects', container, html);
}

function getChronoBucket(updatedAt) {
  const ts = typeof updatedAt === 'number' ? updatedAt : Date.parse(String(updatedAt || ''));
  if (!Number.isFinite(ts) || ts <= 0) return 'Older';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86400000;
  const startOf7Days = startOfToday - 7 * 86400000;
  if (ts >= startOfToday) return 'Today';
  if (ts >= startOfYesterday) return 'Yesterday';
  if (ts >= startOf7Days) return 'Previous 7 Days';
  return 'Older';
}

function renderSidebarChatRow(s) {
  const isActive = state.activeView === 'chat' && state.openSessionId === s.id;
  return `
    <button type="button" class="sb-row sb-chat-row${isActive ? ' is-active' : ''}" data-open-session="${esc(s.id)}">
      <span class="sb-row-left">
        ${s.running ? '<span class="status-dot dot-live dot-pulse" aria-hidden="true"></span>' : ''}
        <span class="sb-chat-title">${esc(s.title)}</span>
      </span>
      ${s.isSwarm ? '<span class="sb-swarm-dot">Swarm</span>' : ''}
    </button>`;
}

function renderSidebarChats() {
  const container = $('sidebar-chats-list');
  if (!container) return;
  const q = state.sidebarQuery.trim().toLowerCase();

  const matchesQuery = (s) => {
    if (!q) return true;
    const hay = `${s.title} ${s.project} ${s.workspacePath} ${s.snippet} ${s.model} ${s.id} ${s.tags.join(' ')}`.toLowerCase();
    return hay.includes(q);
  };

  const activeList = state.sessions.filter((s) => !s.archived && matchesQuery(s));
  const archivedList = state.sessions.filter((s) => s.archived && matchesQuery(s));

  if (activeList.length === 0 && archivedList.length === 0) {
    const emptyText = q
      ? 'No matching chats'
      : !state.hasSynced
        ? 'Loading chats…'
        : 'No chats yet';
    setInnerHtmlIfChanged(
      'sb-chats',
      container,
      `<div class="sb-empty-hint">${emptyText}</div>`
    );
    return;
  }

  const groups = {
    Pinned: [],
    Today: [],
    Yesterday: [],
    'Previous 7 Days': [],
    Older: [],
  };

  for (const s of activeList) {
    if (s.pinned) groups.Pinned.push(s);
    else groups[getChronoBucket(s.updatedAt)].push(s);
  }

  const parts = [];
  for (const [label, list] of Object.entries(groups)) {
    if (!list.length) continue;
    parts.push(`<div class="sb-group-label">${esc(label)}</div>`);
    for (const s of list) {
      parts.push(renderSidebarChatRow(s));
    }
  }

  if (archivedList.length > 0) {
    const showArch = Boolean(q || state.sidebarArchivedOpen);
    parts.push(`
      <button type="button" class="sb-archived-toggle" data-toggle-archived="1" aria-expanded="${showArch}">
        <span>Archived (${archivedList.length})</span>
        <span>${showArch ? '▾' : '›'}</span>
      </button>`);
    if (showArch) {
      for (const s of archivedList) {
        parts.push(renderSidebarChatRow(s));
      }
    }
  }

  setInnerHtmlIfChanged('sb-chats', container, parts.join(''));
}

function renderCleanSessionRow(s, { showProject = false } = {}) {
  const cleanSnippet = s.snippet ? stripMarkdownForPreview(s.snippet).slice(0, 74) : '';
  const metaParts = [
    showProject ? s.project : '',
    s.turns > 0 ? `${s.turns} turn${s.turns === 1 ? '' : 's'}` : '',
    cleanSnippet,
  ].filter(Boolean);
  const badge = s.running
    ? '<span class="quiet-tag quiet-tag-live">Running</span>'
    : s.isSwarm
      ? '<span class="quiet-tag">Swarm</span>'
      : '';

  return `
    <button type="button" class="clean-row clean-row-tap" data-open-session="${esc(s.id)}">
      <div class="clean-row-line1">
        <div class="clean-row-title-wrap">
          <span class="status-dot ${dotClassForStatus(s.status)}${s.running ? ' dot-pulse' : ''}" aria-hidden="true"></span>
          <span class="clean-row-title">${esc(s.title)}</span>
        </div>
        <div class="clean-row-right">
          ${badge}
          <span class="clean-row-time mono">${esc(formatRelativeTime(s.updatedAt))}</span>
        </div>
      </div>
      <div class="clean-row-sub">${esc(metaParts.join(' · ') || shortId(s.id))}</div>
    </button>`;
}

function renderSwarms() {
  const container = $('swarms-list');
  const countPill = $('swarms-count-pill');
  if (countPill) countPill.textContent = String(state.swarms.length);
  if (!container) return;

  if (state.swarms.length === 0) {
    setInnerHtmlIfChanged(
      'swarms-list',
      container,
      `<div class="empty-state">
        <div class="empty-title">No swarms detected</div>
        <div class="empty-sub">Active multi-agent swarms and message boards appear here.</div>
      </div>`
    );
    return;
  }

  const html = state.swarms
    .map((sw) => {
      const meta = [
        `${sw.workers.length} worker${sw.workers.length === 1 ? '' : 's'}`,
        `${sw.messageCount} post${sw.messageCount === 1 ? '' : 's'}`,
        sw.goal ? sw.goal.slice(0, 72) : '',
      ].filter(Boolean);
      return `
        <button type="button" class="clean-row clean-row-tap" data-open-swarm="${esc(sw.id)}">
          <div class="clean-row-line1">
            <div class="clean-row-title-wrap">
              <span class="status-dot ${sw.workingCount > 0 ? 'dot-live dot-pulse' : 'dot-muted'}" aria-hidden="true"></span>
              <span class="clean-row-title">${esc(sw.title)}</span>
            </div>
            <div class="clean-row-right">
              ${sw.workingCount > 0 ? `<span class="quiet-tag quiet-tag-live">${esc(sw.workingCount)} active</span>` : ''}
              <span class="clean-row-time mono">${esc(formatRelativeTime(sw.updatedAt))}</span>
            </div>
          </div>
          <div class="clean-row-sub">${esc(meta.join(' · '))}</div>
        </button>`;
    })
    .join('');

  setInnerHtmlIfChanged('swarms-list', container, html);
}

function renderAgents() {
  const container = $('agents-list');
  const countPill = $('agents-count-pill');
  if (countPill) countPill.textContent = String(state.agents.length);
  if (!container) return;

  if (state.agents.length === 0) {
    setInnerHtmlIfChanged(
      'agents-list',
      container,
      `<div class="empty-state">
        <div class="empty-title">No active agents</div>
        <div class="empty-sub">Subagents and swarm workers appear here in real time.</div>
      </div>`
    );
    return;
  }

  const html = state.agents
    .map((a) => {
      const sub = [a.role, a.parentTitle, a.focus].filter(Boolean).join(' · ');
      const targetAttr = a.conversationId
        ? `data-open-session="${esc(a.conversationId)}"`
        : a.parentId
          ? `data-jump-parent="${esc(a.parentId)}" data-jump-swarm="${a.isSwarmWorker ? '1' : '0'}"`
          : '';
      const isLive = a.status === 'working' || a.status === 'running';
      return `
        <button type="button" class="clean-row${targetAttr ? ' clean-row-tap' : ''}" ${targetAttr}>
          <div class="clean-row-line1">
            <div class="clean-row-title-wrap">
              <span class="status-dot ${dotClassForStatus(a.status, { isWorker: true })}${isLive ? ' dot-pulse' : ''}" aria-hidden="true"></span>
              <span class="clean-row-title">${esc(a.name)}</span>
            </div>
            <div class="clean-row-right">
              <span class="quiet-tag${isLive ? ' quiet-tag-live' : ''}">${esc(a.status)}</span>
              ${targetAttr ? '<span class="row-chevron" aria-hidden="true">›</span>' : ''}
            </div>
          </div>
          <div class="clean-row-sub">${esc(sub || a.model || 'Agent')}</div>
        </button>`;
    })
    .join('');

  setInnerHtmlIfChanged('agents-list', container, html);
}

function renderMcp() {
  const container = $('mcp-list');
  if (!container) return;

  if (state.mcpServers.length === 0) {
    setInnerHtmlIfChanged('mcp-list', container, '<div class="settings-empty">No MCP servers configured. Tap Refresh to scan.</div>');
    return;
  }

  const html = state.mcpServers
    .map((m) => {
      const dotCls = m.status === 'READY' ? 'dot-live' : m.status === 'ERROR' ? 'dot-rose' : 'dot-muted';
      const tagCls = m.status === 'READY' ? 'quiet-tag-live' : m.status === 'ERROR' ? 'quiet-tag-rose' : '';
      const sub = [`${m.toolCount} tool${m.toolCount === 1 ? '' : 's'}`, m.pluginName, m.error].filter(Boolean).join(' · ');
      return `
        <div class="settings-row">
          <div class="settings-row-copy">
            <div class="settings-row-title-line">
              <span class="status-dot ${dotCls}" aria-hidden="true"></span>
              <span class="settings-label">${esc(m.name)}</span>
            </div>
            ${sub ? `<div class="settings-sub">${esc(sub)}</div>` : ''}
          </div>
          <span class="quiet-tag ${tagCls}">${esc(m.status)}</span>
        </div>`;
    })
    .join('');

  setInnerHtmlIfChanged('mcp-list', container, html);
}

function renderPlugins() {
  const container = $('plugins-list');
  const pill = $('plugins-count-pill');
  const totalCount = state.plugins.length + state.standaloneSkills.length;
  if (pill) pill.textContent = String(totalCount);
  if (!container) return;

  if (totalCount === 0) {
    setInnerHtmlIfChanged('plugins-list', container, '<div class="settings-empty">No plugins or skills installed.</div>');
    return;
  }

  const pluginRows = state.plugins.map((p) => {
    const sub = [p.version ? `v${p.version}` : '', p.skillsCount > 0 ? `${p.skillsCount} skills` : '', p.description].filter(Boolean).join(' · ');
    return `
      <div class="settings-row">
        <div class="settings-row-copy">
          <div class="settings-label">${esc(p.name)}</div>
          ${sub ? `<div class="settings-sub">${esc(sub)}</div>` : ''}
        </div>
        <span class="quiet-tag${p.enabled ? ' quiet-tag-live' : ''}">${p.enabled ? 'Enabled' : 'Disabled'}</span>
      </div>`;
  });

  const skillRows = state.standaloneSkills.map(
    (sk) => `
      <div class="settings-row">
        <div class="settings-row-copy">
          <div class="settings-label">${esc(sk.name)}</div>
          ${sk.description ? `<div class="settings-sub">${esc(sk.description)}</div>` : ''}
        </div>
        <span class="quiet-tag">Skill</span>
      </div>`
  );

  setInnerHtmlIfChanged('plugins-list', container, [...pluginRows, ...skillRows].join(''));
}

function renderDevices() {
  const container = $('devices-list');
  const pill = $('devices-count-pill');
  const active = state.devices.filter((d) => !d.revoked).length;
  if (pill) pill.textContent = `${active}/${state.maxPairedDevices}`;
  if (!container) return;

  if (state.devices.length === 0) {
    setInnerHtmlIfChanged('devices-list', container, '<div class="settings-empty">No paired devices found.</div>');
    return;
  }

  const myId = state.currentDeviceId || state.auth?.deviceId || '';
  const html = state.devices
    .map((d) => {
      const isCurrent = Boolean(myId && d.id === myId);
      const sub = [d.platform, isCurrent ? 'This device' : '', d.lastSeen ? `Active ${formatRelativeTime(d.lastSeen)}` : ''].filter(Boolean).join(' · ');
      return `
        <div class="settings-row">
          <div class="settings-row-copy">
            <div class="settings-row-title-line">
              <span class="status-dot ${d.revoked ? 'dot-rose' : isCurrent ? 'dot-live' : 'dot-muted'}" aria-hidden="true"></span>
              <span class="settings-label">${esc(d.name)}</span>
            </div>
            ${sub ? `<div class="settings-sub">${esc(sub)}</div>` : ''}
          </div>
          ${
            d.revoked
              ? '<span class="quiet-tag quiet-tag-rose">Revoked</span>'
              : `<button type="button" class="btn btn-danger btn-sm btn-pill" data-revoke-device="${esc(d.id)}" data-device-name="${esc(d.name)}">Revoke</button>`
          }
        </div>`;
    })
    .join('');

  setInnerHtmlIfChanged('devices-list', container, html);
}

async function respondToAlert(alertId, { decision = undefined, answer = undefined } = {}) {
  if (!alertId || respondingAlertIds.has(alertId)) return;
  const existing = state.alerts.find((a) => a.id === alertId);
  respondingAlertIds.add(alertId);
  renderActionPromptBanner();
  renderAlerts();

  try {
    const payload = {};
    if (decision) payload.decision = decision;
    if (answer && String(answer).trim()) payload.answer = String(answer).trim();
    if (state.selectedModel) payload.model = state.selectedModel;

    const res = await apiFetch(`/api/v1/alerts/${encodeURIComponent(alertId)}/respond`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    if (res?.alert) {
      const updated = normalizeAlert(res.alert);
      if (updated) mergeAlerts([updated]);
    }
    closeWebNotification(alertId);
    persistCache();

    let toastMsg = 'Response sent';
    let toastKind = 'success';
    if (decision === 'dismiss') {
      toastMsg = 'Prompt dismissed';
      toastKind = 'info';
    } else if (res?.deliveryMode === 'hook_direct' && res?.decision === 'deny') {
      toastMsg = 'Command denied remotely';
      toastKind = 'info';
    } else if (res?.deliveryMode === 'hook_direct') {
      toastMsg = 'Command approved remotely';
    } else if (res?.deliveryMode === 'continuation_conversation') {
      toastMsg = 'Answer sent to Antigravity';
    } else if (res?.deliveryMode === 'queued_outbox') {
      toastMsg = 'Answer queued in local outbox';
      toastKind = 'info';
    } else if (res?.note) {
      toastMsg = res.note;
    }
    showToast(toastMsg, toastKind, 2800);

    const activeConv = res?.conversationId || existing?.conversationId;
    if (activeConv && state.activeView === 'chat' && state.openSessionId === activeConv) {
      loadSessionDetail(activeConv, { silent: true, skipEtag: true }).catch(() => undefined);
    }
  } catch (err) {
    showToast(err.message || 'Failed to respond to alert', 'error', 3200);
  } finally {
    respondingAlertIds.delete(alertId);
    renderActionPromptBanner();
    renderAlerts();
    renderSidebarCounts();
  }
}

function updateActionCountdownLabel(expiresAt) {
  const el = $('action-prompt-countdown');
  if (!el || !expiresAt) return;
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) {
    el.textContent = '';
    return;
  }
  const sec = Math.max(0, Math.ceil((expMs - Date.now()) / 1000));
  el.textContent = sec > 0 ? `${sec}s` : 'Timed out';
  el.classList.toggle('apb-urgent', sec <= 10);
}

function renderActionPromptBanner() {
  const host = $('action-prompt-banner');
  if (!host) return;
  if (actionCountdownTimer) {
    clearInterval(actionCountdownTimer);
    actionCountdownTimer = null;
  }

  const pending = state.alerts.filter(isAlertPendingAction);
  if (pending.length === 0) {
    host.hidden = true;
    setInnerHtmlIfChanged('action-prompt-banner', host, '');
    return;
  }

  const top = pending[0];
  const isApproval = top.kind === 'approval';
  const busy = respondingAlertIds.has(top.id);
  const badgeText = isApproval ? 'Approval Required' : 'Model Question';
  const queueHtml = pending.length > 1 ? `<span class="apb-queue-count">+${pending.length - 1}</span>` : '';
  const openBtnHtml = top.conversationId
    ? `<button type="button" class="apb-icon-btn" data-apb-open="${esc(top.conversationId)}" title="Open chat" aria-label="Open chat">
         <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
       </button>`
    : '';

  const controlsHtml = isApproval
    ? `<div class="apb-actions">
         <button type="button" class="apb-btn apb-btn-approve" data-apb-approve="${esc(top.id)}" ${busy ? 'disabled' : ''}>
           ${busy ? 'Sending…' : '✓ Approve'}
         </button>
         <button type="button" class="apb-btn apb-btn-deny" data-apb-deny="${esc(top.id)}" ${busy ? 'disabled' : ''}>
           ✕ Deny
         </button>
       </div>`
    : `${top.options?.length
        ? `<div class="apb-options">
             ${top.options.slice(0, 6).map((opt) => `<button type="button" class="apb-chip" data-apb-option="${esc(opt)}" data-apb-alert="${esc(top.id)}" ${busy ? 'disabled' : ''}>${esc(opt)}</button>`).join('')}
           </div>`
        : ''}
       <form class="apb-reply-form" data-apb-reply-form="${esc(top.id)}">
         <input type="text" class="apb-reply-input" name="answer" placeholder="Type your answer…" autocomplete="off" ${busy ? 'disabled' : ''}>
         <button type="submit" class="apb-reply-send" aria-label="Send answer" ${busy ? 'disabled' : ''}>
           <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
         </button>
       </form>`;

  const html = `
    <div class="apb-card${isApproval ? '' : ' apb-question'}">
      <div class="apb-head">
        <span class="apb-badge">
          <span class="status-dot ${isApproval ? 'dot-amber' : 'dot-live'} dot-pulse" aria-hidden="true"></span>
          ${esc(badgeText)}
        </span>
        ${queueHtml}
        <span class="apb-head-spacer"></span>
        ${top.expiresAt ? `<span id="action-prompt-countdown" class="apb-countdown mono"></span>` : ''}
        ${openBtnHtml}
        <button type="button" class="apb-icon-btn" data-apb-dismiss="${esc(top.id)}" title="Dismiss" aria-label="Dismiss" ${busy ? 'disabled' : ''}>&times;</button>
      </div>
      ${top.projectName ? `<div class="apb-project">${esc(top.projectName)}</div>` : ''}
      <div class="apb-title">${esc(top.title)}</div>
      ${top.body && top.body !== top.title ? `<div class="apb-body">${esc(top.body)}</div>` : ''}
      ${top.commandPreview ? `<pre class="apb-code mono">$ ${esc(top.commandPreview)}</pre>` : ''}
      ${controlsHtml}
    </div>`;

  host.hidden = false;
  setInnerHtmlIfChanged('action-prompt-banner', host, html);

  if (top.expiresAt) {
    updateActionCountdownLabel(top.expiresAt);
    actionCountdownTimer = setInterval(() => updateActionCountdownLabel(top.expiresAt), 1000);
  }
}

function getAlertStatusPill(a) {
  if (isAlertPendingAction(a)) {
    return a.kind === 'approval'
      ? { label: 'Approval', cls: 'alert-pill-amber' }
      : { label: 'Question', cls: 'alert-pill-amber' };
  }
  if (a.status === 'resolved') {
    if (a.resolution?.decision === 'deny') return { label: 'Denied', cls: 'alert-pill-rose' };
    if (a.resolution?.decision === 'allow') return { label: 'Approved', cls: 'alert-pill-emerald' };
    return { label: 'Answered', cls: 'alert-pill-emerald' };
  }
  if (a.status === 'expired') return { label: 'Expired', cls: 'alert-pill-muted' };
  if (a.status === 'dismissed') return { label: 'Dismissed', cls: 'alert-pill-muted' };
  if (a.kind === 'completed') return { label: 'Finished', cls: 'alert-pill-emerald' };
  if (a.kind === 'error') return { label: 'Error', cls: 'alert-pill-rose' };
  return null;
}

function renderAlerts() {
  const container = $('alerts-list');
  if (!container) return;

  if (state.alerts.length === 0) {
    setInnerHtmlIfChanged(
      'alerts-list',
      container,
      `<div class="empty-state">
        <div class="empty-title">No alerts yet</div>
        <div class="empty-sub">Session completions, model questions, and approval requests stream here live.</div>
      </div>`
    );
    return;
  }

  const html = state.alerts
    .map((a) => {
      const pending = isAlertPendingAction(a);
      const busy = respondingAlertIds.has(a.id);
      const dotCls = pending
        ? 'dot-amber'
        : a.kind === 'error' || a.severity === 'error'
          ? 'dot-rose'
          : a.kind === 'completed' || a.status === 'resolved' || a.severity === 'success'
            ? 'dot-live'
            : a.severity === 'warning' || a.severity === 'warn'
              ? 'dot-amber'
              : 'dot-muted';
      const pill = getAlertStatusPill(a);
      const targetAttr = a.swarmId
        ? `data-open-swarm="${esc(a.swarmId)}"`
        : a.conversationId
          ? `data-open-session="${esc(a.conversationId)}"`
          : '';
      const inlineActionsHtml = pending
        ? a.kind === 'approval'
          ? `<div class="alert-inline-actions">
               <button type="button" class="alert-mini-btn alert-mini-approve" data-alert-approve="${esc(a.id)}" ${busy ? 'disabled' : ''}>✓ Approve</button>
               <button type="button" class="alert-mini-btn alert-mini-deny" data-alert-deny="${esc(a.id)}" ${busy ? 'disabled' : ''}>✕ Deny</button>
             </div>`
          : a.options?.length
            ? `<div class="alert-inline-actions">
                 ${a.options.slice(0, 4).map((opt) => `<button type="button" class="alert-mini-btn" data-alert-option="${esc(opt)}" data-alert-id="${esc(a.id)}" ${busy ? 'disabled' : ''}>${esc(opt)}</button>`).join('')}
               </div>`
            : ''
        : a.resolution?.answer
          ? `<div class="alert-reply-note">Reply: ${esc(a.resolution.answer)}</div>`
          : '';

      return `
        <div class="alert-card${targetAttr ? ' clean-row-tap' : ''}" ${targetAttr}>
          <div class="alert-card-head">
            <div class="clean-row-title-wrap">
              <span class="status-dot ${dotCls}" aria-hidden="true"></span>
              <span class="clean-row-title">${esc(a.title)}</span>
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
              ${pill ? `<span class="alert-status-pill ${pill.cls}">${esc(pill.label)}</span>` : ''}
              <span class="clean-row-time mono">${esc(formatRelativeTime(a.timestamp))}</span>
            </div>
          </div>
          ${a.projectName ? `<div class="apb-project">${esc(a.projectName)}</div>` : ''}
          ${a.body ? `<div class="clean-row-sub">${esc(a.body)}</div>` : ''}
          ${a.commandPreview ? `<pre class="apb-code mono">$ ${esc(a.commandPreview)}</pre>` : ''}
          ${inlineActionsHtml}
        </div>`;
    })
    .join('');

  setInnerHtmlIfChanged('alerts-list', container, html);
}

function renderDiagnostics() {
  const set = (id, val) => {
    const el = $(id);
    if (el) el.textContent = String(val || '—');
  };
  const endpoint = describeBridgeEndpoint(state.auth?.baseUrl);
  set('diag-host', sanitizeHostDisplayName(state.auth?.hostName, endpoint));
  set('diag-url', `${endpoint.modeLabel} · ${state.auth?.baseUrl || '—'}`);
  set('diag-ls', state.lsConnected === true ? 'Connected' : state.lsConnected === false ? 'Local FS' : state.lsMode || '—');
  set('diag-health', state.healthStatus ? (state.healthStatus.ok ? `OK${state.healthStatus.version ? ` · v${state.healthStatus.version}` : ''}` : 'Unreachable') : '—');
  set('diag-device', shortId(state.currentDeviceId || state.auth?.deviceId));
  set('diag-sse', state.sseStatus === 'live' ? 'SSE Live' : state.sseStatus === 'offline' ? 'Offline' : 'Syncing');
  set('diag-sync', state.lastSyncAt ? formatRelativeTime(state.lastSyncAt) : '—');
}

/* ==================== CHATGPT PROJECT WORKSPACE VIEW ==================== */
function sessionMatchesProject(s, project) {
  if (!s || !project) return false;
  if (project.projectId && s.projectId && s.projectId === project.projectId) return true;
  const pPath = normalizePathKey(project.path);
  const sPath = normalizePathKey(s.workspacePath);
  if (pPath && sPath && (sPath === pPath || sPath.startsWith(`${pPath}/`))) return true;
  if (project.name && s.project && s.project.toLowerCase() === project.name.toLowerCase()) return true;
  if (project.recentSessionIds?.includes(s.id)) return true;
  if (project.name && Array.isArray(s.tags) && s.tags.some((t) => t.toLowerCase() === `workspace:${project.name.toLowerCase()}`)) {
    return true;
  }
  return false;
}

function mergeProjectSessions(project, remoteList = []) {
  const byId = new Map();
  for (const s of [...remoteList, ...(project.sessionsPreview || []), ...state.sessions.filter((x) => sessionMatchesProject(x, project))]) {
    if (!s?.id) continue;
    const prev = byId.get(s.id);
    if (!prev || s.turns > prev.turns) byId.set(s.id, s);
  }
  return Array.from(byId.values()).sort((a, b) => {
    const ta = Date.parse(String(a.updatedAt || '')) || 0;
    const tb = Date.parse(String(b.updatedAt || '')) || 0;
    return tb - ta;
  });
}

function renderProjectHeader(project, countOverride = null) {
  $('project-ws-title').textContent = project.name;
  const count = countOverride !== null ? countOverride : project.sessionCount;
  const gitStateDot = project.dirty ? 'dot-amber' : project.isGit ? 'dot-live' : 'dot-muted';
  const gitLabel = project.dirty
    ? `${project.dirtyCount > 0 ? `${project.dirtyCount} ` : ''}modified`
    : project.isGit
      ? 'clean'
      : '';
  const pills = [];
  if (project.branch) {
    pills.push(`<span class="meta-pill mono"><span class="status-dot ${gitStateDot}" aria-hidden="true"></span>${esc(project.branch)}${gitLabel ? ` · ${esc(gitLabel)}` : ''}</span>`);
  }
  pills.push(`<span class="meta-pill">${esc(count)} chat${count === 1 ? '' : 's'}</span>`);
  if (project.path) {
    pills.push(`<span class="mono">${esc(shortPath(project.path))}</span>`);
  }
  $('project-ws-meta').innerHTML = pills.join('');

  const input = $('project-composer-input');
  if (input) input.placeholder = `New chat in ${project.name}…`;

  const diffBtn = $('btn-project-diff');
  if (diffBtn) {
    diffBtn.hidden = !project.isGit;
    diffBtn.classList.toggle('is-dirty', Boolean(project.dirty));
    const subEl = $('project-diff-sub');
    if (subEl) {
      subEl.textContent = project.dirty
        ? `${Math.max(1, project.dirtyCount || 1)} changed file${(project.dirtyCount || 1) === 1 ? '' : 's'} · tap to inspect diff`
        : 'Working tree clean · tap to check';
    }
  }
}

async function openProjectWorkspace(project) {
  if (!project) return;
  closeSidebar();
  state.openProject = project;
  renderFingerprints.delete('project-sessions-list');
  setActiveView('project');

  // Immediately render locally-known sessions (sessionsPreview + cached sessions)
  const immediate = mergeProjectSessions(project, []);
  state.openProjectSessions = immediate;
  renderProjectHeader(project, immediate.length > 0 ? immediate.length : project.sessionCount);
  if (immediate.length > 0) {
    renderProjectSessions(immediate);
  } else {
    $('project-sessions-list').innerHTML = renderSkeletonRows(3);
  }

  await loadProjectSessions(project);
}

async function loadProjectSessions(project, { silent = false } = {}) {
  if (!project) return;
  const queryKey = project.projectId || project.path || project.name;
  try {
    const res = await apiFetch(
      `/api/v1/sessions?project=${encodeURIComponent(queryKey)}&includeArchived=true&limit=100`
    );
    const remote = pickArray(res, ['sessions', 'conversations', 'items'])
      .map(normalizeSession)
      .filter(Boolean);
    const merged = mergeProjectSessions(project, remote);
    state.openProjectSessions = merged;
    renderProjectHeader(project, merged.length);
    renderProjectSessions(merged);
  } catch (err) {
    if (!silent) {
      const fallback = mergeProjectSessions(project, []);
      if (fallback.length > 0) {
        renderProjectHeader(project, fallback.length);
        renderProjectSessions(fallback);
      } else {
        $('project-sessions-list').innerHTML = `<div class="callout callout-error">${esc(err.message || 'Could not load project chats.')}</div>`;
      }
    }
  }
}

function renderProjectSessions(list) {
  const container = $('project-sessions-list');
  const countEl = $('project-sessions-count');
  if (countEl) countEl.textContent = String(list?.length || 0);
  if (!container) return;

  if (!list || list.length === 0) {
    setInnerHtmlIfChanged(
      'project-sessions-list',
      container,
      `<div class="empty-state">
        <div class="empty-title">No chats in ${esc(state.openProject?.name || 'this project')} yet</div>
        <div class="empty-sub">Start a conversation using the pill composer above.</div>
      </div>`
    );
    return;
  }

  setInnerHtmlIfChanged('project-sessions-list', container, list.map((s) => renderCleanSessionRow(s)).join(''));
}

/* ==================== CHAT TRANSCRIPT & SESSION CONTROLLER ==================== */
const VLIST_THRESHOLD = 48;
const VLIST_WINDOW_SIZE = 34;
const VLIST_OVERSCAN = 10;
const VLIST_EST_TURN_HEIGHT = 136;
let transcriptScrollRaf = 0;

function eventDedupKey(ev) {
  return `${ev?.conversationId || ''}|${ev?.stepIndex ?? ''}|${ev?.role || ''}|${ev?.timestamp || ''}|${String(ev?.text || '').slice(0, 64)}`;
}

function findAttachedSwarm(detail) {
  if (!detail) return null;
  const rawSw = detail.swarm;
  if (rawSw && rawSw.id) {
    const workers = Array.isArray(rawSw.members) ? rawSw.members : Array.isArray(rawSw.workers) ? rawSw.workers : [];
    const activeCount = Number(rawSw.activeCount ?? workers.filter((w) => String(w.state || '').toLowerCase() === 'working').length) || 0;
    const memberCount = Number(rawSw.memberCount ?? workers.length) || 0;
    const messageCount = Number(rawSw.messageCount ?? rawSw.lastSeq ?? 0) || 0;
    const active = String(rawSw.status || '').toLowerCase() === 'active' || activeCount > 0;
    return {
      id: rawSw.id,
      title: rawSw.title || 'Active Swarm',
      active,
      activeCount,
      memberCount,
      messageCount,
    };
  }
  const swId = findAttachedSwarmId(detail);
  if (!swId) return null;
  const match = state.swarms.find((sw) => sw.id === swId);
  if (!match) {
    return {
      id: swId,
      title: detail.title || 'Active Swarm',
      active: Boolean(detail.running),
      activeCount: detail.running ? 1 : 0,
      memberCount: 0,
      messageCount: 0,
    };
  }
  const workers = Array.isArray(match.workers) ? match.workers : [];
  const activeCount = Number(match.activeCount ?? workers.filter((w) => w.working).length) || 0;
  const memberCount = Number(match.memberCount ?? workers.length) || 0;
  const messageCount = Number(match.messageCount ?? match.messages?.length ?? 0) || 0;
  return {
    id: match.id,
    title: match.title || 'Active Swarm',
    active: Boolean(match.active || activeCount > 0),
    activeCount,
    memberCount,
    messageCount,
  };
}

function renderChatSwarmBanner() {
  const banner = $('chat-swarm-banner');
  if (!banner) return;
  const sw = state.openSessionId ? findAttachedSwarm(state.openSessionDetail) : null;
  if (!sw) {
    banner.hidden = true;
    banner.dataset.swarmId = '';
    return;
  }
  banner.hidden = false;
  banner.dataset.swarmId = sw.id;
  banner.classList.toggle('is-active', sw.active);
  const dotEl = $('chat-swarm-dot');
  if (dotEl) {
    dotEl.className = `status-dot ${sw.active ? 'dot-live' : 'dot-idle'}`;
  }
  const titleEl = $('chat-swarm-title');
  if (titleEl) titleEl.textContent = sw.title || 'Active Swarm';
  const metaParts = [];
  if (sw.activeCount > 0) {
    metaParts.push(sw.memberCount > 0 ? `${sw.activeCount}/${sw.memberCount} working` : `${sw.activeCount} working`);
  } else if (sw.memberCount > 0) {
    metaParts.push(`${sw.memberCount} workers`);
  }
  if (sw.messageCount > 0) {
    metaParts.push(`${sw.messageCount} posts`);
  }
  const metaEl = $('chat-swarm-meta');
  if (metaEl) {
    metaEl.textContent = metaParts.join(' · ') || (sw.active ? 'Live swarm board' : 'Open swarm board');
  }
}

async function openChatSession(sessionId, { fromProject = null } = {}) {
  if (!sessionId) return;
  stopChatLivePoll();
  closeSidebar();
  state.openSessionId = sessionId;
  state.chatParentProject = fromProject || null;
  state.draftProject = null;
  state.activeContinuationId = null;
  state.optimisticTurns = [];
  state.sessionPagination = { totalEvents: 0, oldestIndex: 0, hasMore: false, loadingOlder: false };
  state.sessionForceBottom = true;
  state.sessionVirtualBlocks = [];
  state.sessionVirtualWindow = { start: 0, end: 0 };
  state.sessionHeightCache.clear();
  renderFingerprints.delete('session-transcript');

  $('detail-continuation-banner').hidden = true;
  if ($('chat-swarm-banner')) $('chat-swarm-banner').hidden = true;
  $('btn-session-bottom').hidden = true;

  setActiveView('chat');
  renderChatCanvasMode();
  renderComposerContext();

  const cached =
    state.sessions.find((s) => s.id === sessionId) ||
    state.openProjectSessions.find((s) => s.id === sessionId);
  if (cached) {
    state.openSessionDetail = cached;
    renderChatSwarmBanner();
  }

  $('session-transcript').innerHTML = renderSkeletonRows(4);
  await loadSessionDetail(sessionId);
}

async function loadSessionDetail(sessionId, { silent = false, skipEtag = false } = {}) {
  try {
    const raw = await apiFetch(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}?maxEvents=40`,
      { skipEtag }
    );
    if (state.openSessionId !== sessionId) return;

    const detail = normalizeSession(raw?.session || raw?.conversation || raw) || {
      id: sessionId,
      title: `Session ${shortId(sessionId)}`,
      status: 'idle',
      events: [],
    };
    detail.swarm = raw?.swarm || null;
    if (raw?.swarm?.id) detail.swarmId = raw.swarm.id;

    let events = Array.isArray(raw?.events)
      ? [...raw.events]
      : Array.isArray(raw?.messages)
        ? [...raw.messages]
        : Array.isArray(raw?.transcript)
          ? [...raw.transcript]
          : Array.isArray(detail.events)
            ? [...detail.events]
            : [];

    let totalEvents = Number(raw?.totalEvents ?? events.length) || events.length;
    let oldestIndex = Number(raw?.oldestIndex ?? 0) || 0;
    let hasMore = Boolean(raw?.hasMore);

    // Preserve already-paginated older events during background silent refreshes
    const prevDetail = state.openSessionDetail;
    const prevPag = state.sessionPagination;
    if (
      silent &&
      prevDetail &&
      prevDetail.id === sessionId &&
      Array.isArray(prevDetail.events) &&
      prevDetail.events.length > 0 &&
      prevPag.oldestIndex < oldestIndex
    ) {
      const freshKeys = new Set(events.map(eventDedupKey));
      const prefixCount = Math.max(0, Math.min(prevDetail.events.length, oldestIndex - prevPag.oldestIndex));
      const preserved = prevDetail.events.slice(0, prefixCount).filter((e) => !freshKeys.has(eventDedupKey(e)));
      events = [...preserved, ...events];
      oldestIndex = prevPag.oldestIndex;
      hasMore = prevPag.hasMore;
    }

    // Respect backend-returned activeConversationId for continuous follow-up threads
    if (raw?.activeConversationId && raw.activeConversationId !== sessionId) {
      state.activeContinuationId = raw.activeConversationId;
    }

    // If an active continuation isn't yet merged in raw.events, fetch & merge seamlessly
    const contId = state.activeContinuationId;
    const alreadyMerged =
      (Array.isArray(raw?.continuations) && raw.continuations.some((c) => (typeof c === 'string' ? c : c?.id) === contId)) ||
      events.some((e) => e?.conversationId === contId);
    if (contId && contId !== sessionId && !alreadyMerged) {
      try {
        const contRaw = await apiFetch(
          `/api/v1/sessions/${encodeURIComponent(contId)}?maxEvents=40`,
          { skipEtag: true }
        );
        const contEvents = Array.isArray(contRaw?.events) ? contRaw.events : [];
        if (contEvents.length > 0) {
          events = [...events, ...contEvents];
        }
      } catch {
        // Non-fatal if continuation transcript hasn't flushed to disk yet
      }
    }

    const outbox = Array.isArray(raw?.outbox) ? raw.outbox : [];

    // Reconcile optimistic user messages against server events/outbox
    const serverUserTexts = new Set(
      [
        ...events
          .filter((e) => ['user', 'human', 'user_input'].includes(String(e.role || e.type || '').toLowerCase()))
          .map((e) => String(e.text || '').trim()),
        ...outbox.map((o) => String(o.text || '').trim()),
      ].filter(Boolean)
    );
    state.optimisticTurns = state.optimisticTurns.filter((opt) => !serverUserTexts.has(opt.text.trim()));

    // Stop awaiting pulse once an assistant reply appears after latest optimistic turn
    const lastEv = events[events.length - 1];
    if (lastEv && String(lastEv.role || '').toLowerCase() === 'assistant' && Date.now() < state.awaitingReplyUntil) {
      const lastTs = Date.parse(String(lastEv.timestamp || '')) || 0;
      if (lastTs > state.awaitingReplyUntil - 65000) {
        stopChatLivePoll();
      }
    }

    detail.events = events;
    detail.outbox = outbox;
    detail.continuations = Array.isArray(raw?.continuations) ? raw.continuations : [];
    detail.activeConversationId = raw?.activeConversationId || sessionId;
    detail.activeStatus = raw?.activeStatus || detail.status;
    state.openSessionDetail = detail;
    if ((detail.running || detail.activeStatus === 'running') && !chatPollTimer) {
      startChatLivePoll();
    }
    state.sessionPagination = {
      totalEvents,
      oldestIndex,
      hasMore,
      loadingOlder: false,
    };

    const forceBottom = state.sessionForceBottom;
    state.sessionForceBottom = false;
    renderSessionTranscript(events, outbox, { forceBottom });
    renderTopbar();
  } catch (err) {
    if (!silent) {
      $('session-transcript').innerHTML = `<div class="callout callout-error">${esc(err.message || 'Could not load chat history.')}</div>`;
    }
  }
}

async function loadOlderSessionEvents() {
  const sessionId = state.openSessionId;
  const detail = state.openSessionDetail;
  const pag = state.sessionPagination;
  if (!sessionId || !detail || pag.loadingOlder || !pag.hasMore || pag.oldestIndex <= 0) return;

  const container = $('session-transcript');
  const prevScrollHeight = container ? container.scrollHeight : 0;
  const prevScrollTop = container ? container.scrollTop : 0;
  const cursor = pag.oldestIndex;

  state.sessionPagination = { ...pag, loadingOlder: true };
  renderSessionTranscript(detail.events || [], detail.outbox || [], { preserveScroll: true });

  try {
    const raw = await apiFetch(
      `/api/v1/sessions/${encodeURIComponent(sessionId)}?maxEvents=40&before=${encodeURIComponent(cursor)}`,
      { skipEtag: true }
    );
    if (state.openSessionId !== sessionId) return;

    const olderEvents = Array.isArray(raw?.events) ? raw.events : [];
    const currentEvents = Array.isArray(state.openSessionDetail?.events) ? state.openSessionDetail.events : [];
    const existingKeys = new Set(currentEvents.map(eventDedupKey));
    const freshOlder = olderEvents.filter((ev) => !existingKeys.has(eventDedupKey(ev)));
    const nextEvents = [...freshOlder, ...currentEvents];
    const nextOldest = Math.min(cursor, Number(raw?.oldestIndex ?? 0) || 0);

    state.openSessionDetail.events = nextEvents;
    state.sessionPagination = {
      totalEvents: Math.max(pag.totalEvents, Number(raw?.totalEvents ?? nextEvents.length) || nextEvents.length),
      oldestIndex: nextOldest,
      hasMore: Boolean(raw?.hasMore) && nextOldest > 0 && freshOlder.length > 0,
      loadingOlder: false,
    };

    renderSessionTranscript(nextEvents, state.openSessionDetail.outbox || [], {
      preserveScroll: true,
      anchorPrevHeight: prevScrollHeight,
      anchorPrevTop: prevScrollTop,
    });
  } catch {
    state.sessionPagination = { ...state.sessionPagination, loadingOlder: false };
    if (state.openSessionId === sessionId) {
      renderSessionTranscript(detail.events || [], detail.outbox || [], { preserveScroll: true });
    }
  }
}

function normalizeToolEntry(tc) {
  if (typeof tc === 'string') return { name: tc, summary: '', status: 'done' };
  return {
    name: tc.name || tc.toolName || 'tool',
    summary: tc.summary || tc.target || tc.path || '',
    status: String(tc.status || (tc.error ? 'error' : 'done')).toLowerCase(),
  };
}

function renderQuietDisclosure({ thinking = '', toolCalls = [] }) {
  const cleanThinking = String(thinking || '').trim();
  const items = Array.isArray(toolCalls) ? toolCalls.map(normalizeToolEntry) : [];
  if (!cleanThinking && items.length === 0) return '';

  const hasErr = items.some((t) => t.status === 'error' || t.status === 'failed');
  const labelParts = [];
  if (cleanThinking) labelParts.push(items.length > 0 ? 'Thought' : 'Thought process');
  if (items.length > 0) labelParts.push(`Used ${items.length} tool${items.length === 1 ? '' : 's'}`);
  const summaryLabel = labelParts.join(' · ');

  const uniqueNames = [...new Set(items.map((t) => t.name).filter(Boolean))];
  const previewText =
    uniqueNames.length === 0
      ? ''
      : uniqueNames.length <= 2
        ? uniqueNames.join(', ')
        : `${uniqueNames.slice(0, 2).join(', ')} +${uniqueNames.length - 2}`;

  const thoughtHtml = cleanThinking
    ? `<div class="tool-thought-text">${esc(cleanThinking.slice(0, 1600))}</div>`
    : '';

  const rowsHtml = items.length
    ? `<div class="tool-rows">
        ${items
          .map((t) => {
            const isErr = t.status === 'error' || t.status === 'failed';
            return `
              <div class="tool-row">
                <span class="tool-row-left">
                  <span class="tool-row-dot${isErr ? ' is-err' : ''}" aria-hidden="true"></span>
                  <span class="tool-row-main"><span class="tool-row-name mono">${esc(t.name)}</span>${t.summary ? ` — ${esc(String(t.summary).slice(0, 96))}` : ''}</span>
                </span>
                <span class="tool-row-status mono${isErr ? ' is-err' : ''}">${esc(t.status)}</span>
              </div>`;
          })
          .join('')}
      </div>`
    : '';

  return `
    <details class="tool-disclosure${hasErr ? ' has-error' : ''}">
      <summary>
        <span class="tool-pill-dot" aria-hidden="true"></span>
        <span class="tool-pill-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="4 17 10 11 4 5"/><line x1="12" y1="19" x2="20" y2="19"/></svg>
        </span>
        <span class="tool-pill-label">${esc(summaryLabel)}</span>
        ${previewText ? `<span class="tool-pill-preview">${esc(previewText)}</span>` : ''}
        <span class="tool-disclosure-caret" aria-hidden="true">›</span>
      </summary>
      <div class="tool-disclosure-body">
        ${thoughtHtml}
        ${rowsHtml}
      </div>
    </details>`;
}

function renderSingleTurnHtml(m, idx) {
  if (m._standaloneTools) {
    return `<div class="chat-turn" data-vidx="${idx}">${renderQuietDisclosure({ toolCalls: m._standaloneTools })}</div>`;
  }

  const role = String(m.role || m.type || m.kind || 'assistant').toLowerCase();
  const text = m.text || m.content || m.message || m.body || '';
  const time = formatRelativeTime(m.timestamp || m.time || m.createdAt);

  if (role === 'error' || m.isError || String(m.status || '').toUpperCase() === 'ERROR') {
    return `<div class="chat-turn" data-vidx="${idx}"><div class="chat-error">${renderMarkdown(text || m.error || 'Unknown error')}</div></div>`;
  }

  if (role === 'system') {
    return `<div class="chat-turn" data-vidx="${idx}"><div class="chat-system-note">${esc(text)}</div></div>`;
  }

  const isUser = role === 'user' || role === 'human' || role === 'user_input';
  if (isUser) {
    const meta = [m.caption, time].filter(Boolean).join(' · ');
    return `
      <div class="chat-turn chat-user" data-vidx="${idx}">
        <div class="chat-user-bubble">${renderMarkdown(text)}</div>
        ${meta ? `<div class="chat-user-meta mono">${esc(meta)}</div>` : ''}
      </div>`;
  }

  const disclosureHtml = renderQuietDisclosure({
    thinking: m.thinking || '',
    toolCalls: m._mergedTools || [],
  });

  const copyId = `msg_${idx}`;
  if (text) assistantRawTexts.set(copyId, String(text));

  const modelBadge = m.model ? shortModelLabel(m.model) : '';
  const footerHtml = text
    ? `<div class="chat-assistant-foot">
        <button type="button" class="msg-copy-btn" data-copy-msg="${copyId}" aria-label="Copy response">
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect width="14" height="14" x="8" y="8" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/></svg>
          <span class="copy-label">Copy</span>
        </button>
        ${modelBadge ? `<span class="msg-model-pill mono">${esc(modelBadge)}</span>` : ''}
        ${time ? `<span class="msg-meta-time mono">${esc(time)}</span>` : ''}
      </div>`
    : '';

  return `
    <div class="chat-turn chat-assistant" data-vidx="${idx}">
      ${disclosureHtml}
      ${text ? `<div class="chat-assistant-body">${renderMarkdown(text)}</div>` : ''}
      ${footerHtml}
    </div>`;
}

function estimateBlockHeight(idx) {
  return state.sessionHeightCache.get(idx) || VLIST_EST_TURN_HEIGHT;
}

function measureVisibleVirtualHeights(container) {
  if (!container) return;
  const nodes = container.querySelectorAll('.chat-turn[data-vidx]');
  for (const node of nodes) {
    const idx = Number(node.dataset.vidx);
    if (!Number.isNaN(idx) && node.offsetHeight > 0) {
      state.sessionHeightCache.set(idx, node.offsetHeight + 22);
    }
  }
}

function renderVirtualizedWindow(container, blocks, { start, end, force = false } = {}) {
  const total = blocks.length;
  const useVirtual = total > VLIST_THRESHOLD;
  const s = useVirtual ? Math.max(0, Math.min(start, total)) : 0;
  const e = useVirtual ? Math.max(s, Math.min(end, total)) : total;
  state.sessionVirtualWindow = { start: s, end: e };

  const pag = state.sessionPagination;
  const loadMoreHtml =
    (pag.hasMore || pag.loadingOlder) && s === 0
      ? `<div class="transcript-load-more-wrap">
          <button type="button" class="transcript-load-more" data-load-older-turns="1"${pag.loadingOlder ? ' disabled' : ''}>
            ${pag.loadingOlder ? 'Loading earlier messages…' : `Load earlier messages (${pag.oldestIndex} older)`}
          </button>
        </div>`
      : '';

  let topPad = 0;
  let bottomPad = 0;
  if (useVirtual) {
    for (let i = 0; i < s; i += 1) topPad += estimateBlockHeight(i);
    for (let i = e; i < total; i += 1) bottomPad += estimateBlockHeight(i);
  }

  assistantRawTexts.clear();
  const visibleHtml = [];
  if (loadMoreHtml) visibleHtml.push(loadMoreHtml);
  if (topPad > 0) visibleHtml.push(`<div class="vlist-spacer" style="height:${topPad}px" aria-hidden="true"></div>`);
  for (let i = s; i < e; i += 1) {
    visibleHtml.push(renderSingleTurnHtml(blocks[i], i));
  }
  if (bottomPad > 0) visibleHtml.push(`<div class="vlist-spacer" style="height:${bottomPad}px" aria-hidden="true"></div>`);

  if ((Date.now() < state.awaitingReplyUntil || state.openSessionDetail?.running) && e >= total) {
    visibleHtml.push(`
      <div class="working-indicator">
        <div class="working-row">
          <span class="working-dot" aria-hidden="true"></span>
          <span>Antigravity is working…</span>
        </div>
        ${state.activeContinuationId ? '<div class="working-sub">Continued via linked Antigravity turn</div>' : ''}
      </div>`);
  }

  const html = visibleHtml.join('');
  if (force) renderFingerprints.delete('session-transcript');
  const changed = setInnerHtmlIfChanged('session-transcript', container, html);
  if (changed) {
    measureVisibleVirtualHeights(container);
  }
  return changed;
}

function updateVirtualWindowOnScroll(container) {
  const blocks = state.sessionVirtualBlocks;
  if (!container || blocks.length <= VLIST_THRESHOLD) return;
  const scrollTop = container.scrollTop;
  const viewHeight = container.clientHeight || 640;

  let acc = 0;
  let firstVisible = 0;
  for (let i = 0; i < blocks.length; i += 1) {
    const h = estimateBlockHeight(i);
    if (acc + h >= scrollTop) {
      firstVisible = i;
      break;
    }
    acc += h;
  }

  let lastVisible = firstVisible;
  let span = 0;
  while (lastVisible < blocks.length && span < viewHeight + 320) {
    span += estimateBlockHeight(lastVisible);
    lastVisible += 1;
  }

  const cur = state.sessionVirtualWindow;
  const nearTopEdge = firstVisible < cur.start + 4 && cur.start > 0;
  const nearBottomEdge = lastVisible > cur.end - 4 && cur.end < blocks.length;
  if (!nearTopEdge && !nearBottomEdge) return;

  const nextStart = Math.max(0, firstVisible - VLIST_OVERSCAN);
  const nextEnd = Math.min(blocks.length, Math.max(lastVisible + VLIST_OVERSCAN, nextStart + VLIST_WINDOW_SIZE));
  const savedTop = container.scrollTop;
  renderVirtualizedWindow(container, blocks, { start: nextStart, end: nextEnd });
  container.scrollTop = savedTop;
}

function renderSessionTranscript(events, outbox = [], { forceBottom = false, preserveScroll = false, anchorPrevHeight = 0, anchorPrevTop = 0 } = {}) {
  const container = $('session-transcript');
  if (!container) return;

  renderChatSwarmBanner();

  const eventUserTexts = new Set(
    (Array.isArray(events) ? events : [])
      .filter((e) => ['user', 'human', 'user_input'].includes(String(e.role || e.type || '').toLowerCase()))
      .map((e) => String(e.text || '').trim())
  );

  const rawStream = [...(Array.isArray(events) ? events : [])];
  for (const item of Array.isArray(outbox) ? outbox : []) {
    const txt = String(item?.text || '').trim();
    if (!txt || eventUserTexts.has(txt)) continue;
    rawStream.push({
      role: 'user',
      text: txt,
      timestamp: item.createdAt,
      caption: item.delivered ? 'Sent via mobile' : 'Queued on bridge',
    });
  }
  for (const opt of state.optimisticTurns) {
    rawStream.push({
      role: 'user',
      text: opt.text,
      timestamp: opt.createdAt,
      caption: opt.status === 'sending' ? 'Sending…' : 'Sent',
    });
  }

  if (rawStream.length === 0) {
    state.sessionVirtualBlocks = [];
    setInnerHtmlIfChanged(
      'session-transcript',
      container,
      `<div class="empty-state">
        <div class="empty-title">Start the conversation</div>
        <div class="empty-sub">Send a message below or tap + for quick prompts.</div>
      </div>`
    );
    updateScrollBottomBtn(container, $('btn-session-bottom'));
    return;
  }

  // Collapse consecutive standalone tool events into the immediately following assistant turn
  const blocks = [];
  let pendingTools = [];

  for (const m of rawStream) {
    const role = String(m.role || m.type || m.kind || 'assistant').toLowerCase();
    const isTool = role === 'tool' || role === 'tool_call' || role === 'tool_result' || Boolean(m.toolName);
    if (isTool) {
      pendingTools.push(m);
      continue;
    }

    const isUser = role === 'user' || role === 'human' || role === 'user_input';
    const isErr = role === 'error' || m.isError || String(m.status || '').toUpperCase() === 'ERROR';
    const isSys = role === 'system';

    if (!isUser && !isErr && !isSys) {
      const attached = [
        ...pendingTools,
        ...(Array.isArray(m.toolCalls) ? m.toolCalls : Array.isArray(m.tools) ? m.tools : []),
      ];
      pendingTools = [];
      blocks.push({ ...m, _mergedTools: attached });
    } else {
      if (pendingTools.length) {
        blocks.push({ _standaloneTools: pendingTools });
        pendingTools = [];
      }
      blocks.push(m);
    }
  }
  if (pendingTools.length) {
    blocks.push({ _standaloneTools: pendingTools });
  }

  const wasNearBottom =
    forceBottom ||
    (!preserveScroll && container.scrollHeight - container.scrollTop - container.clientHeight < 140);

  state.sessionVirtualBlocks = blocks;
  const total = blocks.length;
  const initialStart = preserveScroll
    ? 0
    : Math.max(0, total - VLIST_WINDOW_SIZE);
  const initialEnd = preserveScroll
    ? Math.min(total, VLIST_WINDOW_SIZE + VLIST_OVERSCAN)
    : total;

  const changed = renderVirtualizedWindow(container, blocks, {
    start: initialStart,
    end: initialEnd,
    force: forceBottom,
  });

  if (preserveScroll && anchorPrevHeight > 0) {
    const delta = container.scrollHeight - anchorPrevHeight;
    container.scrollTop = Math.max(0, anchorPrevTop + delta);
    updateScrollBottomBtn(container, $('btn-session-bottom'));
    return;
  }

  if (forceBottom || (changed && wasNearBottom)) {
    const snapBottom = () => {
      if (!state.openSessionId || !container) return;
      container.scrollTop = container.scrollHeight;
      updateScrollBottomBtn(container, $('btn-session-bottom'));
    };
    snapBottom();
    requestAnimationFrame(() => {
      snapBottom();
      requestAnimationFrame(snapBottom);
    });
  } else {
    updateScrollBottomBtn(container, $('btn-session-bottom'));
  }
}

function updateScrollBottomBtn(scrollEl, btnEl) {
  if (!scrollEl || !btnEl) return;
  const distFromBottom = scrollEl.scrollHeight - scrollEl.scrollTop - scrollEl.clientHeight;
  btnEl.hidden = distFromBottom < 140;
}

/* ==================== CREATE CHAT & SEND PROMPT ==================== */
async function createNewChatFromPrompt(prompt, { project = null, fromProjectView = false } = {}) {
  const cleanPrompt = String(prompt || '').trim();
  if (!cleanPrompt) return;

  // CRITICAL: NEVER pass a filesystem path as projectId!
  const activeSplit = splitModelAndEffort(state.selectedModel);
  const resolvedModel = composeModelId(activeSplit.baseId, activeSplit.effort);
  const payload = {
    prompt: cleanPrompt,
    model: resolvedModel,
    effort: activeSplit.effort || undefined,
    projectId: isGenuineProjectId(project?.projectId) ? project.projectId : undefined,
    workspacePath: project?.path || undefined,
    project: project?.name || undefined,
    tags: ['mobile'],
  };

  // Immediately transition into active chat transcript with optimistic user bubble
  stopChatLivePoll();
  state.openSessionId = '__pending__';
  state.openSessionDetail = {
    id: '__pending__',
    title: cleanPrompt.slice(0, 48),
    project: project?.name || '',
    events: [],
    outbox: [],
  };
  state.chatParentProject = fromProjectView && project ? project : null;
  state.activeContinuationId = null;
  state.optimisticTurns = [
    {
      id: `opt_${Date.now()}`,
      text: cleanPrompt,
      createdAt: new Date().toISOString(),
      status: 'sending',
    },
  ];
  state.awaitingReplyUntil = Date.now() + 60000;
  renderFingerprints.delete('session-transcript');

  setActiveView('chat');
  renderChatCanvasMode();
  renderComposerContext();
  renderSessionTranscript([], []);

  const res = await apiFetch('/api/v1/sessions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });

  const createdId = res?.session?.id || res?.id || res?.conversationId || '';
  if (state.optimisticTurns[0]) state.optimisticTurns[0].status = 'sent';

  if (createdId) {
    state.openSessionId = createdId;
    state.openSessionDetail.id = createdId;
    startChatLivePoll();
    await Promise.allSettled([
      loadSessionDetail(createdId, { silent: true, skipEtag: true }),
      refreshSessionsOnly(),
    ]);
  } else {
    stopChatLivePoll();
    await refreshSessionsOnly();
  }
}

async function handleChatComposerSubmit(event) {
  event.preventDefault();
  const input = $('composer-input');
  const sendBtn = $('btn-send-prompt');
  const prompt = (input.value || '').trim();
  if (!prompt || sendBtn.disabled) return;

  // Mode 1: New Chat empty canvas -> create a new Antigravity session
  if (!state.openSessionId) {
    const project = state.draftProject;
    input.value = '';
    autoResizeTextarea(input);
    updateSendButtonState(input, sendBtn);
    sendBtn.disabled = true;
    try {
      await createNewChatFromPrompt(prompt, { project, fromProjectView: false });
    } catch (err) {
      startNewChat({ project });
      input.value = prompt;
      autoResizeTextarea(input);
      updateSendButtonState(input, sendBtn);
      showToast(err.message || 'Could not start chat', 'error');
    } finally {
      sendBtn.disabled = false;
    }
    return;
  }

  // Mode 2: Existing active conversation -> send follow-up prompt
  const detail = state.openSessionDetail;
  if (!detail?.id || detail.id === '__pending__') return;

  const optTurn = {
    id: `opt_${Date.now()}`,
    text: prompt,
    createdAt: new Date().toISOString(),
    status: 'sending',
  };
  state.optimisticTurns.push(optTurn);
  input.value = '';
  autoResizeTextarea(input);
  updateSendButtonState(input, sendBtn);
  state.awaitingReplyUntil = Date.now() + 60000;
  renderSessionTranscript(detail.events || [], detail.outbox || []);
  const scroller = $('session-transcript');
  if (scroller) scroller.scrollTop = scroller.scrollHeight;

  sendBtn.disabled = true;
  try {
    const targetSessionId = state.activeContinuationId || detail.id;
    const activeSplit = splitModelAndEffort(state.selectedModel);
    const resolvedModel = composeModelId(activeSplit.baseId, activeSplit.effort);
    const res = await apiFetch(`/api/v1/sessions/${encodeURIComponent(targetSessionId)}/prompt`, {
      method: 'POST',
      body: JSON.stringify({
        prompt,
        model: resolvedModel,
        effort: activeSplit.effort || undefined,
        workspacePath: detail.workspacePath || undefined,
      }),
    });
    optTurn.status = 'sent';

    const nextId = res?.conversationId || res?.session?.id || '';
    const mode = res?.mode || 'dispatched';
    if (nextId && nextId !== detail.id) {
      state.activeContinuationId = nextId;
      const banner = $('detail-continuation-banner');
      banner.textContent = 'Continued via linked Antigravity turn';
      banner.hidden = false;
      startChatLivePoll();
    } else if (mode === 'queued_outbox' || res?.delivered === false) {
      stopChatLivePoll();
      showToast('Queued on local bridge (Antigravity LS offline)', 'info');
    } else {
      startChatLivePoll();
    }

    await Promise.allSettled([
      loadSessionDetail(detail.id, { silent: true, skipEtag: true }),
      refreshSessionsOnly(),
    ]);
  } catch (err) {
    state.optimisticTurns = state.optimisticTurns.filter((t) => t.id !== optTurn.id);
    stopChatLivePoll();
    input.value = prompt;
    autoResizeTextarea(input);
    updateSendButtonState(input, sendBtn);
    renderSessionTranscript(detail.events || [], detail.outbox || []);
    showToast(err.message || 'Failed to send message', 'error');
  } finally {
    sendBtn.disabled = false;
  }
}

async function handleProjectComposerSubmit(event) {
  event.preventDefault();
  if (!state.openProject) return;
  const input = $('project-composer-input');
  const sendBtn = $('btn-project-send');
  const prompt = (input.value || '').trim();
  if (!prompt || sendBtn.disabled) return;

  const project = state.openProject;
  input.value = '';
  autoResizeTextarea(input);
  updateSendButtonState(input, sendBtn);
  sendBtn.disabled = true;
  try {
    await createNewChatFromPrompt(prompt, { project, fromProjectView: true });
  } catch (err) {
    setActiveView('project');
    input.value = prompt;
    autoResizeTextarea(input);
    updateSendButtonState(input, sendBtn);
    showToast(err.message || 'Could not start project chat', 'error');
  } finally {
    sendBtn.disabled = false;
  }
}

/* ==================== SESSION OVERFLOW ACTIONS ==================== */
function findAttachedSwarmId(detail) {
  if (!detail) return '';
  if (detail.swarmId) return detail.swarmId;
  const match = state.swarms.find(
    (sw) => sw.id === detail.id || sw.workers.some((w) => w.conversationId === detail.id)
  );
  return match?.id || (detail.isSwarm ? detail.id : '');
}

function openSessionOverflowMenu() {
  const detail = state.openSessionDetail;
  if (!detail?.id || detail.id === '__pending__') return;

  $('session-menu-title').textContent = detail.title || `Session ${shortId(detail.id)}`;
  const subParts = [detail.project, detail.model, detail.turns ? `${detail.turns} turns` : ''].filter(Boolean);
  $('session-menu-sub').textContent = subParts.join(' · ') || shortId(detail.id);

  const attachedSwarmId = findAttachedSwarmId(detail);
  const swarmBtn = $('menu-open-swarm');
  if (swarmBtn) swarmBtn.hidden = !attachedSwarmId;
  const diffBtn = $('menu-open-diff');
  if (diffBtn) diffBtn.hidden = !detail.workspacePath;

  $('menu-pin-label').textContent = detail.pinned ? 'Unpin Chat' : 'Pin Chat';
  $('menu-star-label').textContent = detail.starred ? 'Remove Star' : 'Star Chat';
  $('menu-archive-label').textContent = detail.archived ? 'Unarchive Chat' : 'Archive Chat';

  openModal('modal-session-menu');
}

async function handleSessionAction(action) {
  const detail = state.openSessionDetail;
  if (!detail?.id) return;
  closeModal('modal-session-menu');

  if (action === 'diff') {
    openWorkspaceDiffSheet({
      sessionId: detail.id,
      title: detail.project || detail.title || 'Workspace',
    });
    return;
  }

  if (action === 'swarm') {
    const swId = findAttachedSwarmId(detail);
    if (swId) openSwarmRoom(swId, { returnView: 'chat' });
    return;
  }

  if (action === 'refresh') {
    await loadSessionDetail(detail.id, { skipEtag: true });
    showToast('Transcript refreshed', 'info', 1500);
    return;
  }

  if (action === 'rename') {
    $('rename-input').value = detail.title || '';
    openModal('modal-rename');
    setTimeout(() => $('rename-input')?.focus(), 80);
    return;
  }

  if (action === 'delete') {
    openConfirm({
      title: 'Delete Chat',
      body: `Permanently delete "${detail.title}"?`,
      okLabel: 'Delete',
      onConfirm: async () => {
        await apiFetch(`/api/v1/sessions/${encodeURIComponent(detail.id)}`, {
          method: 'DELETE',
          headers: { 'X-Confirm-Delete': 'true' },
        });
        showToast('Chat deleted', 'success');
        const parentProj = state.chatParentProject;
        startNewChat();
        await refreshSessionsOnly();
        if (parentProj) {
          await openProjectWorkspace(parentProj);
        }
      },
    });
    return;
  }

  const patch = {};
  if (action === 'pin') patch.pinned = !detail.pinned;
  if (action === 'star') patch.starred = !detail.starred;
  if (action === 'archive') patch.archived = !detail.archived;

  try {
    await apiFetch(`/api/v1/sessions/${encodeURIComponent(detail.id)}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    Object.assign(detail, patch);
    showToast(
      action === 'pin'
        ? patch.pinned ? 'Pinned' : 'Unpinned'
        : action === 'star'
          ? patch.starred ? 'Starred' : 'Unstarred'
          : patch.archived ? 'Archived' : 'Restored',
      'success'
    );
    await refreshSessionsOnly();
  } catch (err) {
    showToast(err.message || `Could not ${action} chat`, 'error');
  }
}

async function handleRenameSubmit(event) {
  event.preventDefault();
  const detail = state.openSessionDetail;
  if (!detail?.id) return;
  const title = ($('rename-input').value || '').trim();
  if (!title) return;
  const btn = $('btn-save-rename');
  btn.disabled = true;
  try {
    await apiFetch(`/api/v1/sessions/${encodeURIComponent(detail.id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
    detail.title = title;
    closeModal('modal-rename');
    showToast('Chat renamed', 'success');
    await refreshSessionsOnly();
  } catch (err) {
    showToast(err.message || 'Rename failed', 'error');
  } finally {
    btn.disabled = false;
  }
}

/* ==================== COMPOSER + ACTION SHEET ==================== */
function openComposerActionSheet() {
  syncModelUi();
  const projBlock = $('sheet-projects-block');
  const projList = $('composer-sheet-projects');

  if (projBlock && projList) {
    // Allow picking a project workspace when composing a new chat
    projBlock.hidden = Boolean(state.openSessionId);
    if (!state.openSessionId) {
      const items = [
        `<button type="button" class="sheet-proj-row${!state.draftProject ? ' is-active' : ''}" data-pick-draft-project="-1">
          <span>Default Workspace</span>
          <span class="sb-badge">${!state.draftProject ? '✓' : ''}</span>
        </button>`,
        ...state.projects.map((p, idx) => {
          const active = state.draftProject?.key === p.key;
          return `
            <button type="button" class="sheet-proj-row${active ? ' is-active' : ''}" data-pick-draft-project="${idx}">
              <span>${esc(p.name)}</span>
              <span class="sb-badge mono">${active ? '✓' : esc(p.branch || `${p.sessionCount}`)}</span>
            </button>`;
        }),
      ];
      projList.innerHTML = items.join('');
    }
  }
  openModal('modal-composer-sheet');
}

/* ==================== SWARM MULTI-AGENT ROOM ==================== */
async function openSwarmRoom(swarmId, { returnView = 'swarms' } = {}) {
  if (!swarmId) return;
  closeSidebar();
  state.openSwarmId = swarmId;
  state.swarmReturnView = returnView;
  renderFingerprints.delete('swarm-summary');
  renderFingerprints.delete('swarm-mentions');
  renderFingerprints.delete('swarm-board');
  $('btn-swarm-bottom').hidden = true;

  const cached = state.swarms.find((s) => s.id === swarmId);
  if (cached) {
    state.openSwarmDetail = cached;
  }

  setActiveView('swarm-room');
  if (cached) {
    renderSwarmDetail(cached);
  } else {
    $('swarm-board').innerHTML = renderSkeletonRows(4);
  }
  await loadSwarmDetail(swarmId);
}

async function loadSwarmDetail(swarmId, { silent = false } = {}) {
  const btn = $('btn-topbar-refresh');
  if (btn && !silent && state.activeView === 'swarm-room') btn.classList.add('is-spinning');
  try {
    const raw = await apiFetch(`/api/v1/swarms/${encodeURIComponent(swarmId)}`);
    if (state.openSwarmId !== swarmId) return;

    const detail = normalizeSwarm(raw?.swarm || raw) || {
      id: swarmId,
      title: `Swarm ${shortId(swarmId)}`,
      workers: [],
      threads: [],
      messages: [],
    };

    const boardMsgs = Array.isArray(raw?.messages)
      ? raw.messages.map((m, idx) => ({
          seq: m.seq ?? idx + 1,
          agent: m.agent || 'member',
          text: m.text || '',
          channel: m.kind || m.channel || '',
          time: m.time || m.createdAt || '',
          source: m.source || 'board',
        }))
      : detail.messages;

    const outboxMsgs = Array.isArray(raw?.outbox)
      ? raw.outbox.map((ob) => ({
          seq: 'mobile',
          agent: 'mobile',
          text: ob.text || '',
          channel: ob.delivered ? 'Mobile Relay' : 'Queued',
          time: ob.createdAt || '',
          source: 'outbox',
        }))
      : [];

    detail.messages = [...boardMsgs, ...outboxMsgs];
    state.openSwarmDetail = detail;
    renderTopbar();
    renderSwarmDetail(detail);
  } catch (err) {
    if (!silent) {
      $('swarm-board').innerHTML = `<div class="callout callout-error">${esc(err.message || 'Could not load swarm room.')}</div>`;
    }
  } finally {
    if (btn) btn.classList.remove('is-spinning');
  }
}

function renderSwarmDetail(sw) {
  const summary = $('detail-swarm-summary');
  if (summary) {
    const roster = sw.workers
      .map(
        (w) => `
          <button type="button" class="worker-pill" data-insert-mention="@${esc(w.name)}">
            <span class="status-dot ${dotClassForStatus(w.status, { isWorker: true })}${w.status === 'working' || w.status === 'running' ? ' dot-pulse' : ''}"></span>
            <span>${esc(w.name)}</span>
            <span class="worker-state mono">${esc(w.status)}</span>
          </button>`
      )
      .join('');
    const threadsHtml = sw.threads?.length
      ? `<div class="thread-strip">
          ${sw.threads
            .map(
              (t) => `
                <div class="thread-pill">
                  <div class="thread-pill-title">${esc(t.title)}</div>
                  ${t.goal ? `<div class="thread-pill-goal">${esc(t.goal)}</div>` : ''}
                </div>`
            )
            .join('')}
        </div>`
      : '';
    const summaryHtml = `
      ${sw.goal ? `<div class="swarm-goal-line">${esc(sw.goal)}</div>` : ''}
      ${roster ? `<div class="roster-scroll">${roster}</div>` : ''}
      ${threadsHtml}`;
    summary.hidden = !summaryHtml.trim();
    setInnerHtmlIfChanged('swarm-summary', summary, summaryHtml);
  }

  const mentionBar = $('swarm-mention-chips');
  if (mentionBar) {
    const names = ['@coordinator', '@all', ...sw.workers.map((w) => `@${w.name}`)];
    const unique = Array.from(new Set(names)).slice(0, 12);
    setInnerHtmlIfChanged(
      'swarm-mentions',
      mentionBar,
      unique
        .map((m) => `<button type="button" class="mention-chip" data-insert-mention="${esc(m)}">${esc(m)}</button>`)
        .join('')
    );
  }

  const board = $('swarm-board');
  if (!board) return;
  if (!sw.messages || sw.messages.length === 0) {
    setInnerHtmlIfChanged(
      'swarm-board',
      board,
      `<div class="empty-state">
        <div class="empty-title">Quiet room</div>
        <div class="empty-sub">Tap a @worker chip below to message the swarm.</div>
      </div>`
    );
    return;
  }

  const wasNearBottom = board.scrollHeight - board.scrollTop - board.clientHeight < 140;
  const html = sw.messages
    .map(
      (m) => `
        <article class="board-msg">
          <div class="board-msg-head">
            <div class="board-msg-left">
              <span class="seq-tag">${m.seq === 'mobile' ? '↗' : `#${esc(m.seq)}`}</span>
              <span class="board-agent">${esc(m.agent)}</span>
              ${m.channel ? `<span class="quiet-tag">${esc(m.channel)}</span>` : ''}
            </div>
            <span class="clean-row-time mono">${esc(formatRelativeTime(m.time) || m.time)}</span>
          </div>
          <div class="board-body">${renderMarkdown(m.text, { highlightMentions: true })}</div>
        </article>`
    )
    .join('');

  if (setInnerHtmlIfChanged('swarm-board', board, html)) {
    if (wasNearBottom || board.scrollTop === 0) {
      board.scrollTop = board.scrollHeight;
    }
    updateScrollBottomBtn(board, $('btn-swarm-bottom'));
  }
}

async function handleSendSwarmMessage(event) {
  event.preventDefault();
  if (!state.openSwarmId) return;
  const input = $('swarm-message-input');
  const btn = $('btn-send-swarm');
  const text = (input.value || '').trim();
  if (!text || btn.disabled) return;

  btn.disabled = true;
  const targetMatch = text.match(/^@([a-zA-Z0-9_-]+)/);
  const target = targetMatch ? targetMatch[1] : undefined;

  try {
    const res = await apiFetch(`/api/v1/swarms/${encodeURIComponent(state.openSwarmId)}/message`, {
      method: 'POST',
      body: JSON.stringify({ text, target, dispatchConversation: true }),
    });
    input.value = '';
    autoResizeTextarea(input);
    updateSendButtonState(input, btn);
    showToast(res?.delivered ? 'Relayed to swarm' : 'Queued for swarm', 'success');
    await loadSwarmDetail(state.openSwarmId, { silent: true });
  } catch (err) {
    showToast(err.message || 'Could not post swarm message', 'error');
  } finally {
    btn.disabled = false;
  }
}

/* ==================== ALERTS VIEW ==================== */
function openAlertsView(returnView = state.activeView) {
  closeSidebar();
  state.alertsReturnView = returnView === 'alerts' ? 'chat' : returnView;
  setActiveView('alerts');
  markAlertsRead();
  renderAlerts();
}

function markAlertsRead() {
  const newest = state.alerts[0]?.timestamp || Date.now();
  state.lastReadAlertTs = Math.max(state.lastReadAlertTs, newest);
  try {
    localStorage.setItem(STORAGE_ALERTS_READ_KEY, String(state.lastReadAlertTs));
  } catch {
    // Ignore
  }
  renderSidebarCounts();
}

/* ==================== MODALS & CONFIRM ==================== */
function openModal(id) {
  const el = $(id);
  if (el) el.hidden = false;
}

function closeModal(id) {
  const el = $(id);
  if (el) el.hidden = true;
}

/* ==================== FILES CHANGED & GIT DIFF SHEET ==================== */
const diffSheetState = {
  projectQuery: '',
  sessionId: '',
  title: '',
  summary: null,
  expanded: new Set(),
  fileCache: new Map(),
  loadingFiles: new Set(),
};

function parseUnifiedDiffLines(rawDiff) {
  if (!rawDiff) return [];
  const out = [];
  let oldNum = 0;
  let newNum = 0;
  let inHunk = false;
  const hunkRe = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;
  for (const line of String(rawDiff).replace(/\r\n/g, '\n').split('\n')) {
    if (
      line.startsWith('diff --git ') ||
      line.startsWith('index ') ||
      line.startsWith('new file mode') ||
      line.startsWith('deleted file mode') ||
      line.startsWith('--- ') ||
      line.startsWith('+++ ')
    ) {
      continue;
    }
    const hm = hunkRe.exec(line);
    if (hm) {
      oldNum = Number(hm[1]) || 1;
      newNum = Number(hm[2]) || 1;
      inHunk = true;
      out.push({ kind: 'hunk', gutter: '  ··  ', text: line });
      continue;
    }
    if (!inHunk) continue;
    if (line.startsWith('+')) {
      out.push({ kind: 'add', gutter: `    ${String(newNum++).padStart(3)}`, text: line });
    } else if (line.startsWith('-')) {
      out.push({ kind: 'del', gutter: `${String(oldNum++).padStart(3)}    `, text: line });
    } else if (line.startsWith(' ')) {
      out.push({ kind: 'ctx', gutter: `${String(oldNum++).padStart(3)} ${String(newNum++).padStart(3)}`, text: line });
    } else if (line) {
      out.push({ kind: 'ctx', gutter: '       ', text: line });
    }
  }
  return out;
}

function renderDiffSheet() {
  const summary = diffSheetState.summary;
  const subEl = $('diff-sheet-sub');
  const statsEl = $('diff-sheet-stats');
  const listEl = $('diff-files-list');
  if (!listEl) return;

  if (subEl) {
    const repo = summary?.projectName || diffSheetState.title || 'Workspace';
    subEl.textContent = summary?.branch ? `${repo} · ${summary.branch}` : repo;
  }

  if (statsEl) {
    if (summary?.isGit && summary.totalFiles > 0) {
      statsEl.hidden = false;
      statsEl.innerHTML = `<span>${esc(summary.totalFiles)} file${summary.totalFiles === 1 ? '' : 's'}</span><span class="diff-stat-add">+${esc(summary.totalAdditions)}</span><span class="diff-stat-del">-${esc(summary.totalDeletions)}</span>`;
    } else {
      statsEl.hidden = true;
    }
  }

  if (!summary) {
    listEl.innerHTML = '<div class="diff-empty-note">Loading changed files…</div>';
    return;
  }
  if (!summary.isGit) {
    listEl.innerHTML = '<div class="diff-empty-note">This workspace is not a Git repository.</div>';
    return;
  }
  if (!summary.files || summary.files.length === 0) {
    listEl.innerHTML = '<div class="diff-empty-note">Working tree clean — no uncommitted changes.</div>';
    return;
  }

  listEl.innerHTML = summary.files
    .map((f) => {
      const expanded = diffSheetState.expanded.has(f.path);
      const cached = diffSheetState.fileCache.get(f.path);
      const loading = diffSheetState.loadingFiles.has(f.path);
      const stLower = String(f.status || 'M').toLowerCase();
      const badgeTxt = stLower === 'u' ? '?' : String(f.status || 'M').toUpperCase();
      const slashIdx = f.path.lastIndexOf('/');
      const dirPart = slashIdx > 0 ? f.path.slice(0, slashIdx + 1) : '';
      const namePart = slashIdx >= 0 ? f.path.slice(slashIdx + 1) : f.path;
      const statsHtml = f.sensitive
        ? '<span class="sheet-effort-hint">Locked</span>'
        : f.binary
          ? '<span class="sheet-effort-hint">BIN</span>'
          : `${f.additions > 0 ? `<span class="diff-stat-add">+${esc(f.additions)}</span>` : ''}${f.deletions > 0 ? `<span class="diff-stat-del">-${esc(f.deletions)}</span>` : ''}`;

      let bodyHtml = '';
      if (expanded) {
        if (loading && !cached) {
          bodyHtml = '<div class="diff-body"><div class="diff-empty-note">Loading diff…</div></div>';
        } else if (f.sensitive || cached?.sensitive) {
          bodyHtml = '<div class="diff-body"><div class="diff-empty-note">Diff hidden for security (sensitive credential or .env file).</div></div>';
        } else if (f.binary || cached?.binary) {
          bodyHtml = '<div class="diff-body"><div class="diff-empty-note">Binary file — text diff preview unavailable.</div></div>';
        } else if (cached && !cached.ok) {
          bodyHtml = `<div class="diff-body"><div class="diff-empty-note">${esc(cached.error || 'Failed to load diff.')}</div></div>`;
        } else {
          const parsed = parseUnifiedDiffLines(cached?.diff || '');
          const linesHtml = parsed.length
            ? parsed
                .map(
                  (ln) =>
                    `<div class="diff-line diff-line-${ln.kind}"><span class="diff-line-gutter">${esc(ln.gutter)}</span><span>${esc(ln.text)}</span></div>`
                )
                .join('')
            : '<div class="diff-empty-note">No textual diff hunks.</div>';
          bodyHtml = `<div class="diff-body">
            <div class="diff-toolbar">
              <span class="diff-toolbar-path">${esc(f.path)}</span>
              ${cached?.diff ? `<button type="button" class="btn btn-ghost btn-xs" data-copy-diff="${esc(f.path)}">Copy</button>` : ''}
            </div>
            <div class="diff-code-scroll">${linesHtml}</div>
            ${cached?.truncated ? '<div class="diff-empty-note">Diff truncated at 64 KB.</div>' : ''}
          </div>`;
        }
      }

      return `<div class="diff-file-card">
        <button type="button" class="diff-file-head" data-toggle-diff-file="${esc(f.path)}">
          <span class="diff-badge diff-badge-${esc(stLower)}">${esc(badgeTxt)}</span>
          <span class="diff-file-name-wrap">
            <span class="diff-file-name">${esc(namePart)}</span>
            ${dirPart ? `<span class="diff-file-dir">${esc(dirPart)}</span>` : ''}
          </span>
          <span class="diff-file-stats">${statsHtml}</span>
          <span class="row-chevron" aria-hidden="true">${expanded ? '▾' : '›'}</span>
        </button>
        ${bodyHtml}
      </div>`;
    })
    .join('');
}

async function fetchDiffEndpoint(relFile = '') {
  if (diffSheetState.projectQuery) {
    const qs = new URLSearchParams({ project: diffSheetState.projectQuery });
    if (relFile) qs.set('file', relFile);
    return apiFetch(`/api/v1/projects/diff?${qs.toString()}`, { skipEtag: true });
  }
  const qs = relFile ? `?file=${encodeURIComponent(relFile)}` : '';
  return apiFetch(`/api/v1/sessions/${encodeURIComponent(diffSheetState.sessionId)}/diff${qs}`, { skipEtag: true });
}

async function openWorkspaceDiffSheet({ projectQuery = '', sessionId = '', title = 'Workspace' } = {}) {
  diffSheetState.projectQuery = projectQuery;
  diffSheetState.sessionId = sessionId;
  diffSheetState.title = title;
  diffSheetState.summary = null;
  diffSheetState.expanded.clear();
  diffSheetState.fileCache.clear();
  diffSheetState.loadingFiles.clear();
  renderDiffSheet();
  openModal('modal-diff-sheet');
  try {
    diffSheetState.summary = await fetchDiffEndpoint();
    renderDiffSheet();
  } catch (err) {
    const listEl = $('diff-files-list');
    if (listEl) listEl.innerHTML = `<div class="diff-empty-note">${esc(err.message || 'Unable to load changes.')}</div>`;
  }
}

async function toggleDiffFileRow(relPath) {
  if (diffSheetState.expanded.has(relPath)) {
    diffSheetState.expanded.delete(relPath);
    renderDiffSheet();
    return;
  }
  diffSheetState.expanded.add(relPath);
  if (!diffSheetState.fileCache.has(relPath) && !diffSheetState.loadingFiles.has(relPath)) {
    diffSheetState.loadingFiles.add(relPath);
    renderDiffSheet();
    try {
      const res = await fetchDiffEndpoint(relPath);
      diffSheetState.fileCache.set(relPath, res);
    } catch (err) {
      diffSheetState.fileCache.set(relPath, { ok: false, path: relPath, error: err.message || 'Failed to load diff' });
    } finally {
      diffSheetState.loadingFiles.delete(relPath);
    }
  }
  renderDiffSheet();
}

/* ==================== IN-APP FILE & IMAGE VIEWER ==================== */
const filePreviewState = {
  href: '',
  label: '',
  loading: false,
  data: null,
  error: '',
  zoom: 1,
};

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function applyFilePreviewImageZoom() {
  const img = $('file-preview-body')?.querySelector('.fp-image-el');
  const label = $('file-preview-body')?.querySelector('.fp-zoom-label');
  if (label) label.textContent = `${Math.round(filePreviewState.zoom * 100)}%`;
  if (!img) return;
  if (filePreviewState.zoom <= 1.01) {
    img.classList.remove('is-zoomed');
    img.style.width = '';
  } else {
    img.classList.add('is-zoomed');
    img.style.width = `${Math.round(filePreviewState.zoom * 100)}%`;
  }
}

function renderFilePreviewModal() {
  const titleEl = $('file-preview-title');
  const subEl = $('file-preview-sub');
  const metaEl = $('file-preview-meta');
  const bodyEl = $('file-preview-body');
  const copyBtn = $('btn-file-preview-copy');
  if (!bodyEl) return;

  const data = filePreviewState.data;
  const fallbackName = (filePreviewState.label || filePreviewState.href || 'File Preview')
    .replace(/^file:\/\//i, '')
    .replace(/#.*$/, '')
    .split(/[/\\]/)
    .filter(Boolean)
    .pop() || 'File Preview';

  if (titleEl) titleEl.textContent = data?.name || fallbackName;
  if (subEl) subEl.textContent = data?.path || filePreviewState.href || '';

  const showCopy = Boolean(data && data.kind === 'text' && data.content);
  if (copyBtn) copyBtn.hidden = !showCopy;

  if (filePreviewState.loading) {
    if (metaEl) {
      metaEl.hidden = true;
      metaEl.innerHTML = '';
    }
    bodyEl.innerHTML = '<div class="fp-empty-state">Loading preview…</div>';
    return;
  }

  if (filePreviewState.error || !data) {
    if (metaEl) {
      metaEl.hidden = true;
      metaEl.innerHTML = '';
    }
    bodyEl.innerHTML = `<div class="fp-empty-state">${esc(filePreviewState.error || 'Unable to preview file.')}</div>`;
    return;
  }

  const badges = [];
  if (data.kind === 'image') {
    badges.push(`<span class="fp-badge">${esc(data.mimeType || 'image')}</span>`);
  } else if (data.kind === 'text') {
    badges.push(`<span class="fp-badge">${esc((data.language || 'text').toUpperCase())}</span>`);
  } else {
    badges.push('<span class="fp-badge">BINARY</span>');
  }
  if (data.size > 0) {
    badges.push(`<span class="fp-badge">${esc(formatFileSize(data.size))}</span>`);
  }
  if (data.kind === 'text' && data.totalLines > 0) {
    const lineBadge = data.startLine
      ? data.endLine && data.endLine > data.startLine
        ? `L${data.startLine}–L${data.endLine}`
        : `L${data.startLine}`
      : `${data.totalLines} lines`;
    badges.push(`<span class="fp-badge ${data.startLine ? 'fp-badge-live' : ''}">${esc(lineBadge)}</span>`);
  }
  if (data.truncated) {
    badges.push('<span class="fp-badge fp-badge-warn">Truncated 256 KB</span>');
  }
  if (metaEl) {
    metaEl.innerHTML = badges.join('');
    metaEl.hidden = badges.length === 0;
  }

  if (data.kind === 'image') {
    const rawUrl = data.externalUrl
      ? data.externalUrl
      : data.rawUrl && state.auth?.baseUrl && state.auth?.token
        ? `${state.auth.baseUrl}${data.rawUrl}${data.rawUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(state.auth.token)}`
        : buildRawFileUrl(data.path || filePreviewState.href);
    bodyEl.innerHTML = `
      <div class="fp-image-stage">
        <div class="fp-image-toolbar">
          <span class="fp-zoom-label mono">${Math.round(filePreviewState.zoom * 100)}%</span>
          <div class="fp-zoom-controls">
            <button type="button" class="btn btn-secondary btn-xs btn-pill" data-fp-zoom="out" aria-label="Zoom out">−</button>
            <button type="button" class="btn btn-secondary btn-xs btn-pill" data-fp-zoom="reset">100%</button>
            <button type="button" class="btn btn-secondary btn-xs btn-pill" data-fp-zoom="in" aria-label="Zoom in">+</button>
          </div>
        </div>
        <div class="fp-image-viewport">
          <img class="fp-image-el" src="${esc(rawUrl)}" alt="${esc(data.name || 'Image')}" data-fp-zoom="toggle">
        </div>
      </div>`;
    applyFilePreviewImageZoom();
    return;
  }

  if (data.kind === 'binary') {
    bodyEl.innerHTML = `<div class="fp-empty-state">${esc(data.message || 'Binary file cannot be previewed as text.')}</div>`;
    return;
  }

  const lines = String(data.content || '').split(/\r?\n/);
  const hlStart = Number(data.startLine) || 0;
  const hlEnd = Number(data.endLine) || hlStart;
  const rowsHtml = lines
    .map((line, i) => {
      const ln = i + 1;
      const isHl = hlStart > 0 && ln >= hlStart && ln <= hlEnd;
      const highlighted = highlightEscapedCode(esc(line), data.language || 'text');
      return `<div class="fp-line${isHl ? ' fp-line-hl' : ''}" data-fp-ln="${ln}"><span class="fp-ln">${ln}</span><span class="fp-code">${highlighted || ' '}</span></div>`;
    })
    .join('');

  bodyEl.innerHTML = `<div class="fp-code-wrap">${rowsHtml}</div>`;
  if (hlStart > 0) {
    requestAnimationFrame(() => {
      const target = bodyEl.querySelector(`[data-fp-ln="${hlStart}"]`);
      if (target) target.scrollIntoView({ block: 'center' });
    });
  }
}

async function openFilePreviewModal(rawHref, label = '', { forceImage = false } = {}) {
  const href = String(rawHref || '').trim();
  if (!href) return;
  filePreviewState.href = href;
  filePreviewState.label = label || '';
  filePreviewState.zoom = 1;
  filePreviewState.error = '';

  const lower = href.toLowerCase();
  if (forceImage && (lower.startsWith('https://') || lower.startsWith('http://'))) {
    filePreviewState.loading = false;
    filePreviewState.data = {
      ok: true,
      kind: 'image',
      name: label || href.split('/').pop() || 'Image',
      path: href,
      mimeType: 'image',
      size: 0,
      externalUrl: href,
    };
    renderFilePreviewModal();
    openModal('modal-file-preview');
    return;
  }

  filePreviewState.loading = true;
  filePreviewState.data = null;
  renderFilePreviewModal();
  openModal('modal-file-preview');

  try {
    const res = await apiFetch(`/api/v1/files?path=${encodeURIComponent(href)}`, { skipEtag: true });
    if (!res || res.ok === false) {
      filePreviewState.error = res?.error || 'Unable to load file preview.';
      filePreviewState.data = null;
    } else {
      filePreviewState.data = res;
    }
  } catch (err) {
    filePreviewState.error = err?.message || 'Unable to load file preview.';
    filePreviewState.data = null;
  } finally {
    filePreviewState.loading = false;
    renderFilePreviewModal();
  }
}

function resolveSwarmIdFromHref(href) {
  try {
    const parsed = new URL(href);
    const param = parsed.searchParams.get('swarmId') || parsed.searchParams.get('conversationId') || parsed.searchParams.get('id');
    if (param) return param;
  } catch {
    // Ignore non-standard URL syntax
  }
  const attached =
    state.openSessionDetail?.swarmId ||
    state.openSessionDetail?.swarm?.id ||
    $('chat-swarm-banner')?.dataset?.swarmId ||
    '';
  if (attached) return attached;
  const activeIds = new Set([state.openSessionId, state.openSessionDetail?.activeConversationId].filter(Boolean));
  const matched = (state.swarms || []).find((sw) => activeIds.has(sw.id));
  if (matched) return matched.id;
  if ((state.swarms || []).length === 1) return state.swarms[0].id;
  return '';
}

function handleMarkdownLinkClick(href, kind, label = '') {
  const cleanHref = String(href || '').trim();
  const resolvedKind = kind || classifyMarkdownHref(esc(cleanHref));
  if (!cleanHref || !resolvedKind) return;

  if (resolvedKind === 'swarm') {
    const swarmId = resolveSwarmIdFromHref(cleanHref);
    if (swarmId) {
      openSwarmRoom(swarmId, { returnView: state.activeView === 'chat' ? 'chat' : 'swarms' });
    } else {
      setActiveView('swarms');
      showToast('Opened Swarms list', 'info', 1600);
    }
    return;
  }

  if (resolvedKind === 'conversation') {
    const convId = cleanHref.replace(/^conversation:\/\//i, '').replace(/^\/+/, '').split(/[?#]/)[0];
    if (convId) openChatSession(convId);
    return;
  }

  if (resolvedKind === 'file') {
    openFilePreviewModal(cleanHref, label);
    return;
  }

  if (resolvedKind === 'web') {
    window.open(cleanHref, '_blank', 'noopener,noreferrer');
  }
}

function closeAllModals() {
  for (const id of ['modal-model-sheet', 'modal-composer-sheet', 'modal-session-menu', 'modal-diff-sheet', 'modal-file-preview', 'modal-rename', 'modal-confirm']) {
    closeModal(id);
  }
  stopCameraScanner();
}

function openConfirm({ title, body, okLabel = 'Confirm', onConfirm }) {
  $('confirm-title').textContent = title;
  $('confirm-body').textContent = body;
  $('btn-confirm-ok').textContent = okLabel;
  state.confirmHandler = onConfirm;
  openModal('modal-confirm');
}

/* ==================== IN-APP CAMERA QR SCANNER ==================== */
function supportsNativeQrScanner() {
  return Boolean(
    typeof window !== 'undefined' &&
      'BarcodeDetector' in window &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === 'function'
  );
}

async function startCameraScanner() {
  // Always clean up any previous scanner session or hung pairing attempt before starting a new scan
  stopCameraScanner();
  if (pairingAbortController) {
    try { pairingAbortController.abort(); } catch { /* ignore */ }
    pairingAbortController = null;
  }
  if ($('pair-auto-card')) $('pair-auto-card').hidden = true;
  if ($('pair-form-error')) $('pair-form-error').hidden = true;

  if (!supportsNativeQrScanner()) {
    showToast('Camera QR scanner requires Android Chrome. Use manual code below.', 'info', 4000);
    $('input-pair-code')?.focus();
    return;
  }

  const overlay = $('modal-scanner');
  const video = $('scanner-video');
  const statusEl = $('scanner-status');
  overlay.hidden = false;
  statusEl.textContent = 'Starting camera…';

  try {
    scannerStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' } },
      audio: false,
    });
    video.srcObject = scannerStream;
    await video.play();
    scannerActive = true;
    statusEl.textContent = 'Point rear camera at the QR code in Antigravity Side Pane.';

    const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
    const scanLoop = async () => {
      if (!scannerActive) return;
      try {
        if (video.readyState >= 2) {
          const barcodes = await detector.detect(video);
          for (const b of barcodes) {
            const parsed = parseScannedQr(b.rawValue || '');
            if (parsed) {
              stopCameraScanner();
              await completePairingFlow(parsed, { isAuto: true });
              return;
            }
          }
        }
      } catch {
        // Ignore transient frame errors
      }
      if (scannerActive) {
        scannerRaf = requestAnimationFrame(scanLoop);
      }
    };
    scannerRaf = requestAnimationFrame(scanLoop);
  } catch (err) {
    stopCameraScanner();
    showToast(err?.message || 'Camera permission denied. Enter pairing code manually.', 'error', 4000);
    $('input-pair-code')?.focus();
  }
}

function stopCameraScanner() {
  scannerActive = false;
  if (scannerRaf) {
    cancelAnimationFrame(scannerRaf);
    scannerRaf = 0;
  }
  const video = $('scanner-video');
  if (video) {
    try { video.pause(); } catch { /* ignore */ }
    video.srcObject = null;
  }
  if (scannerStream) {
    for (const track of scannerStream.getTracks()) {
      try { track.stop(); } catch { /* ignore */ }
    }
    scannerStream = null;
  }
  const overlay = $('modal-scanner');
  if (overlay) overlay.hidden = true;
}

/* ==================== SHELL VISIBILITY & PAIRING FLOW ==================== */
function showPairView() {
  $('app-shell').hidden = true;
  $('view-pair').hidden = false;
  const urlInput = $('input-bridge-url');
  if (urlInput && !urlInput.value && /^https?:$/i.test(window.location.protocol)) {
    urlInput.value = window.location.origin;
  }
  const hint = $('scanner-hint');
  if (hint && !supportsNativeQrScanner()) {
    hint.textContent = 'Point your phone camera at the desktop QR to auto-open & pair, or enter code below.';
  }
}

function showConnectedShell() {
  $('view-pair').hidden = true;
  $('app-shell').hidden = false;
  setActiveView('chat');
  renderChatCanvasMode();
  renderComposerContext();
  syncModelUi();
  updateSendButtonState($('composer-input'), $('btn-send-prompt'));
  updateSendButtonState($('project-composer-input'), $('btn-project-send'));
  updateSendButtonState($('swarm-message-input'), $('btn-send-swarm'));
}

async function completePairingFlow(payload, { isAuto = false } = {}) {
  const autoCard = $('pair-auto-card');
  const autoDot = $('pair-auto-dot');
  const autoTitle = $('pair-auto-title');
  const autoMeta = $('pair-auto-meta');
  const autoErr = $('pair-auto-error');
  const retryScanBtn = $('btn-retry-scan');
  const formErr = $('pair-form-error');

  if (formErr) formErr.hidden = true;
  if (isAuto && autoCard) {
    autoCard.hidden = false;
    autoErr.hidden = true;
    if (retryScanBtn) retryScanBtn.hidden = true;
    if (autoDot) autoDot.className = 'status-dot dot-live';
    autoTitle.textContent = `Pairing with ${payload.hostName || 'Antigravity Host'}…`;
    autoMeta.textContent = payload.fp ? `fp:${payload.fp}` : payload.baseUrl;
  }

  try {
    const auth = await exchangePairing({
      baseUrl: payload.baseUrl,
      code: payload.code,
      deviceName: payload.deviceName || $('input-device-name')?.value || detectDeviceName(),
      hostNameHint: payload.hostName,
    });
    if (autoCard) autoCard.hidden = true;
    showConnectedShell();
    showToast(`Paired with ${auth.hostName}`, 'success');
    startLiveSync();
    await syncAll();
  } catch (err) {
    // Strip stale #pair= hash so reloading never loops on an expired/failed code
    try {
      if (window.location.hash && window.location.hash.includes('pair=')) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    } catch { /* ignore */ }
    if (isAuto && autoCard) {
      if (autoDot) autoDot.className = 'status-dot dot-rose';
      autoTitle.textContent = 'Automatic pairing could not complete';
      autoErr.textContent = err.message || 'Pairing code expired or invalid.';
      autoErr.hidden = false;
      if (retryScanBtn) retryScanBtn.hidden = false;
      if ($('input-bridge-url') && payload.baseUrl) $('input-bridge-url').value = payload.baseUrl;
      if ($('input-pair-code') && payload.code) $('input-pair-code').value = payload.code;
    } else if (formErr) {
      formErr.textContent = err.message || 'Could not pair with bridge.';
      formErr.hidden = false;
    }
  }
}

/* ==================== TEXTAREA & TOUCH SWIPE HELPERS ==================== */
function autoResizeTextarea(el) {
  if (!el) return;
  el.style.height = 'auto';
  el.style.height = `${Math.min(136, Math.max(36, el.scrollHeight))}px`;
}

function updateSendButtonState(inputEl, btnEl) {
  if (!inputEl || !btnEl) return;
  const empty = !(inputEl.value || '').trim();
  btnEl.classList.toggle('is-empty', empty);
}

function bindTouchSwipeForSidebar() {
  const shell = $('app-shell');
  if (!shell) return;
  let startX = 0;
  let startY = 0;
  let tracking = false;
  let mode = null; // 'open' | 'close'

  shell.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      startX = t.clientX;
      startY = t.clientY;
      if (!state.sidebarOpen && startX <= 32) {
        tracking = true;
        mode = 'open';
      } else if (state.sidebarOpen) {
        tracking = true;
        mode = 'close';
      } else {
        tracking = false;
        mode = null;
      }
    },
    { passive: true }
  );

  shell.addEventListener(
    'touchend',
    (e) => {
      if (!tracking || !e.changedTouches.length) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;
      tracking = false;
      if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
      if (mode === 'open' && dx > 48) openSidebar();
      else if (mode === 'close' && dx < -48) closeSidebar();
    },
    { passive: true }
  );
}

/* ==================== EVENT WIRING ==================== */
function bindEvents() {
  // Theme toggles
  $('btn-pair-theme')?.addEventListener('click', toggleTheme);
  $('btn-sidebar-theme')?.addEventListener('click', toggleTheme);
  document.querySelectorAll('.theme-opt').forEach((btn) => {
    btn.addEventListener('click', () => applyTheme(btn.dataset.setTheme));
  });

  // Pairing code auto-format & manual form
  $('input-pair-code')?.addEventListener('input', (e) => {
    e.target.value = formatCodeInput(e.target.value);
  });
  $('form-manual-pair')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = $('btn-manual-pair');
    btn.disabled = true;
    try {
      await completePairingFlow({
        baseUrl: $('input-bridge-url').value,
        code: $('input-pair-code').value,
        deviceName: $('input-device-name').value || 'Android Web',
      });
    } finally {
      btn.disabled = false;
    }
  });

  // Camera QR scanner
  $('btn-open-scanner')?.addEventListener('click', startCameraScanner);
  $('btn-retry-scan')?.addEventListener('click', startCameraScanner);
  $('btn-close-scanner')?.addEventListener('click', stopCameraScanner);

  // Sidebar open/close & swipe
  $('btn-open-sidebar')?.addEventListener('click', toggleSidebar);
  $('sidebar-backdrop')?.addEventListener('click', closeSidebar);
  bindTouchSwipeForSidebar();

  // Sidebar top: search & compose
  $('sidebar-search')?.addEventListener('input', (e) => {
    state.sidebarQuery = e.target.value || '';
    $('btn-sidebar-search-clear').hidden = !state.sidebarQuery;
    renderSidebarProjects();
    renderSidebarChats();
  });
  $('btn-sidebar-search-clear')?.addEventListener('click', () => {
    state.sidebarQuery = '';
    $('sidebar-search').value = '';
    $('btn-sidebar-search-clear').hidden = true;
    renderSidebarProjects();
    renderSidebarChats();
  });
  $('btn-sidebar-new-chat')?.addEventListener('click', () => startNewChat({ focus: true }));

  // Sidebar workspace quick nav
  $('sidebar-nav')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-nav-view]');
    if (!row) return;
    const view = row.dataset.navView;
    closeSidebar();
    setActiveView(view);
    if (view === 'control' && !state.healthStatus) {
      checkBridgeHealth().catch(() => undefined);
    }
  });

  // Sidebar projects click
  $('sidebar-projects-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-open-project-idx]');
    if (!row) return;
    const project = state.projects[Number(row.dataset.openProjectIdx)];
    if (project) openProjectWorkspace(project);
  });

  // Sidebar chats click & archived toggle
  $('sidebar-chats-list')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-toggle-archived]')) {
      state.sidebarArchivedOpen = !state.sidebarArchivedOpen;
      renderSidebarChats();
      return;
    }
    const row = e.target.closest('[data-open-session]');
    if (row) openChatSession(row.dataset.openSession);
  });

  // Sidebar footer actions
  $('sidebar-live-btn')?.addEventListener('click', () => {
    connectSse();
    syncAll({ silent: true }).catch(() => undefined);
    showToast('Syncing with bridge…', 'info', 1400);
  });
  $('btn-sidebar-alerts')?.addEventListener('click', () => openAlertsView(state.activeView));

  // Topbar buttons
  $('btn-topbar-back')?.addEventListener('click', () => {
    if (state.activeView === 'chat' && state.chatParentProject) {
      const proj = state.chatParentProject;
      stopChatLivePoll();
      state.openSessionId = null;
      state.openSessionDetail = null;
      state.chatParentProject = null;
      openProjectWorkspace(proj);
    } else if (state.activeView === 'swarm-room') {
      state.openSwarmId = null;
      state.openSwarmDetail = null;
      setActiveView(state.swarmReturnView || 'swarms');
    } else if (state.activeView === 'alerts') {
      setActiveView(state.alertsReturnView || 'chat');
    } else {
      startNewChat();
    }
  });

  $('btn-model-picker')?.addEventListener('click', () => {
    renderConnectionStatus();
    syncModelUi();
    openModal('modal-model-sheet');
  });

  $('btn-new-chat')?.addEventListener('click', () => {
    if (state.activeView === 'project' && state.openProject) {
      $('project-composer-input')?.focus();
      return;
    }
    startNewChat({ focus: true });
  });

  $('btn-chat-swarm')?.addEventListener('click', () => {
    const sw = findAttachedSwarm(state.openSessionDetail);
    if (sw?.id) openSwarmRoom(sw.id, { returnView: 'chat' });
  });

  $('chat-swarm-banner')?.addEventListener('click', () => {
    const sw = findAttachedSwarm(state.openSessionDetail);
    const id = sw?.id || $('chat-swarm-banner')?.dataset?.swarmId;
    if (id) openSwarmRoom(id, { returnView: 'chat' });
  });

  $('btn-chat-overflow')?.addEventListener('click', openSessionOverflowMenu);

  $('btn-topbar-refresh')?.addEventListener('click', () => {
    if (state.activeView === 'swarm-room' && state.openSwarmId) {
      loadSwarmDetail(state.openSwarmId);
    } else if (state.activeView === 'control') {
      syncAll();
      checkBridgeHealth().catch(() => undefined);
      showToast('Synced with bridge', 'info', 1500);
    }
  });

  $('btn-alerts-read')?.addEventListener('click', () => {
    markAlertsRead();
    showToast('Alerts marked read', 'info', 1500);
  });

  $('btn-project-diff')?.addEventListener('click', () => {
    if (!state.openProject) return;
    openWorkspaceDiffSheet({
      projectQuery: state.openProject.path || state.openProject.name,
      title: state.openProject.name,
    });
  });

  $('btn-diff-refresh')?.addEventListener('click', () => {
    openWorkspaceDiffSheet({
      projectQuery: diffSheetState.projectQuery,
      sessionId: diffSheetState.sessionId,
      title: diffSheetState.title,
    });
  });

  // Model & effort picker + diff viewer clicks
  document.addEventListener('click', (e) => {
    const diffToggleBtn = e.target.closest('[data-toggle-diff-file]');
    if (diffToggleBtn) {
      toggleDiffFileRow(diffToggleBtn.dataset.toggleDiffFile);
      return;
    }

    const copyDiffBtn = e.target.closest('[data-copy-diff]');
    if (copyDiffBtn) {
      const rawDiff = diffSheetState.fileCache.get(copyDiffBtn.dataset.copyDiff)?.diff || '';
      if (rawDiff) {
        copyTextToClipboard(rawDiff).then((ok) => {
          if (ok) flashCopiedButton(copyDiffBtn, copyDiffBtn);
        });
      }
      return;
    }

    const effortBtn = e.target.closest('[data-pick-effort]');
    if (effortBtn) {
      setSelectedEffort(effortBtn.dataset.pickEffort);
      return;
    }

    const modelBtn = e.target.closest('[data-pick-model]');
    if (modelBtn) {
      setSelectedModel(modelBtn.dataset.pickModel);
      return;
    }

    // Working Copy button on ANY fenced code block
    const copyCodeBtn = e.target.closest('[data-copy-code]');
    if (copyCodeBtn) {
      const codeEl = copyCodeBtn.closest('.md-code-block')?.querySelector('pre code');
      if (codeEl) {
        copyTextToClipboard(codeEl.textContent || '').then((ok) => {
          if (ok) flashCopiedButton(copyCodeBtn, copyCodeBtn.querySelector('.copy-label'));
        });
      }
      return;
    }

    // Working ghost Copy button under assistant messages
    const copyMsgBtn = e.target.closest('[data-copy-msg]');
    if (copyMsgBtn) {
      const raw = assistantRawTexts.get(copyMsgBtn.dataset.copyMsg) || '';
      if (raw) {
        copyTextToClipboard(raw).then((ok) => {
          if (ok) flashCopiedButton(copyMsgBtn, copyMsgBtn.querySelector('.copy-label'));
        });
      }
      return;
    }

    // Interactive markdown links (file://, sidecar://swarm, conversation://, https://)
    const mdLink = e.target.closest('[data-md-href]');
    if (mdLink) {
      e.preventDefault();
      handleMarkdownLinkClick(mdLink.dataset.mdHref, mdLink.dataset.mdKind, mdLink.dataset.mdLabel || mdLink.textContent || '');
      return;
    }

    // Inline markdown image card -> open zoomable image viewer
    const mdImg = e.target.closest('[data-md-img]');
    if (mdImg) {
      e.preventDefault();
      openFilePreviewModal(mdImg.dataset.mdImg, mdImg.dataset.mdAlt || 'Image', { forceImage: true });
      return;
    }

    // Image viewer zoom controls & tap-to-toggle zoom
    const zoomEl = e.target.closest('[data-fp-zoom]');
    if (zoomEl) {
      const action = zoomEl.dataset.fpZoom;
      if (action === 'in') filePreviewState.zoom = Math.min(4, Number((filePreviewState.zoom + 0.5).toFixed(2)));
      else if (action === 'out') filePreviewState.zoom = Math.max(1, Number((filePreviewState.zoom - 0.5).toFixed(2)));
      else if (action === 'reset') filePreviewState.zoom = 1;
      else if (action === 'toggle') filePreviewState.zoom = filePreviewState.zoom > 1.05 ? 1 : 2.25;
      applyFilePreviewImageZoom();
      return;
    }

    // Copy full text file from File Preview modal
    const copyFileBtn = e.target.closest('#btn-file-preview-copy');
    if (copyFileBtn && filePreviewState.data?.content) {
      copyTextToClipboard(filePreviewState.data.content).then((ok) => {
        if (ok) flashCopiedButton(copyFileBtn, copyFileBtn);
      });
    }
  });

  $('btn-model-sync')?.addEventListener('click', () => {
    connectSse();
    syncAll({ silent: true }).catch(() => undefined);
    showToast('Synced with bridge', 'info', 1500);
  });

  // Empty New Chat 2x2 starter cards
  document.querySelectorAll('.starter-card').forEach((card) => {
    card.addEventListener('click', () => {
      const prompt = card.dataset.starterPrompt || '';
      const input = $('composer-input');
      if (!input || !prompt) return;
      input.value = prompt;
      autoResizeTextarea(input);
      updateSendButtonState(input, $('btn-send-prompt'));
      input.focus();
    });
  });

  // Chat Composer & + Action Sheet
  $('btn-composer-plus')?.addEventListener('click', openComposerActionSheet);
  $('btn-clear-composer-project')?.addEventListener('click', () => {
    state.draftProject = null;
    renderComposerContext();
    renderChatCanvasMode();
  });

  $('sheet-quick-prompts')?.addEventListener('click', (e) => {
    const tile = e.target.closest('[data-quick-prompt]');
    if (!tile) return;
    const input = $('composer-input');
    input.value = tile.dataset.quickPrompt || '';
    autoResizeTextarea(input);
    updateSendButtonState(input, $('btn-send-prompt'));
    closeModal('modal-composer-sheet');
    input.focus();
  });

  $('composer-sheet-projects')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-pick-draft-project]');
    if (!row) return;
    const idx = Number(row.dataset.pickDraftProject);
    state.draftProject = idx >= 0 ? state.projects[idx] || null : null;
    renderComposerContext();
    renderChatCanvasMode();
    closeModal('modal-composer-sheet');
  });

  $('form-chat-composer')?.addEventListener('submit', handleChatComposerSubmit);
  $('composer-input')?.addEventListener('input', (e) => {
    autoResizeTextarea(e.target);
    updateSendButtonState(e.target, $('btn-send-prompt'));
  });
  $('composer-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
      e.preventDefault();
      $('form-chat-composer')?.requestSubmit();
    }
  });

  // Transcript scroll: virtualized windowing, upward infinite scroll, & floating scroll-to-bottom pill
  $('session-transcript')?.addEventListener(
    'scroll',
    (e) => {
      const el = e.target;
      updateScrollBottomBtn(el, $('btn-session-bottom'));
      if (transcriptScrollRaf) return;
      transcriptScrollRaf = requestAnimationFrame(() => {
        transcriptScrollRaf = 0;
        updateVirtualWindowOnScroll(el);
        if (
          el.scrollTop < 260 &&
          state.sessionPagination.hasMore &&
          !state.sessionPagination.loadingOlder
        ) {
          loadOlderSessionEvents();
        }
      });
    },
    { passive: true }
  );
  $('session-transcript')?.addEventListener('click', (e) => {
    const loadMoreBtn = e.target.closest('[data-load-older-turns]');
    if (loadMoreBtn) {
      loadOlderSessionEvents();
    }
  });
  $('btn-session-bottom')?.addEventListener('click', () => {
    const el = $('session-transcript');
    if (!el) return;
    if (state.sessionVirtualBlocks.length > VLIST_THRESHOLD) {
      const total = state.sessionVirtualBlocks.length;
      renderVirtualizedWindow(el, state.sessionVirtualBlocks, {
        start: Math.max(0, total - VLIST_WINDOW_SIZE),
        end: total,
      });
    }
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  });

  // Session Overflow Menu actions
  $('modal-session-menu')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-session-action]');
    if (btn) handleSessionAction(btn.dataset.sessionAction);
  });

  // Project Workspace view events
  $('form-project-composer')?.addEventListener('submit', handleProjectComposerSubmit);
  $('project-composer-input')?.addEventListener('input', (e) => {
    autoResizeTextarea(e.target);
    updateSendButtonState(e.target, $('btn-project-send'));
  });
  $('project-composer-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
      e.preventDefault();
      $('form-project-composer')?.requestSubmit();
    }
  });
  $('project-sessions-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-open-session]');
    if (row) openChatSession(row.dataset.openSession, { fromProject: state.openProject });
  });

  // Swarms list & Swarm Room events
  $('swarms-list')?.addEventListener('click', (e) => {
    const row = e.target.closest('[data-open-swarm]');
    if (row) openSwarmRoom(row.dataset.openSwarm, { returnView: 'swarms' });
  });
  $('form-swarm-message')?.addEventListener('submit', handleSendSwarmMessage);
  $('swarm-message-input')?.addEventListener('input', (e) => {
    autoResizeTextarea(e.target);
    updateSendButtonState(e.target, $('btn-send-swarm'));
  });
  $('swarm-message-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !window.matchMedia('(pointer: coarse)').matches) {
      e.preventDefault();
      $('form-swarm-message')?.requestSubmit();
    }
  });
  $('swarm-board')?.addEventListener('scroll', (e) => {
    updateScrollBottomBtn(e.target, $('btn-swarm-bottom'));
  });
  $('btn-swarm-bottom')?.addEventListener('click', () => {
    const el = $('swarm-board');
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  });

  const insertMention = (e) => {
    const btn = e.target.closest('[data-insert-mention]');
    if (!btn) return;
    const input = $('swarm-message-input');
    const tag = `${btn.dataset.insertMention} `;
    if (!input.value.includes(tag.trim())) {
      input.value = `${tag}${input.value}`;
    }
    input.focus();
    autoResizeTextarea(input);
    updateSendButtonState(input, $('btn-send-swarm'));
  };
  $('swarm-mention-chips')?.addEventListener('click', insertMention);
  $('detail-swarm-summary')?.addEventListener('click', insertMention);

  // Agents view click
  $('agents-list')?.addEventListener('click', (e) => {
    const sessRow = e.target.closest('[data-open-session]');
    if (sessRow) {
      openChatSession(sessRow.dataset.openSession);
      return;
    }
    const parentRow = e.target.closest('[data-jump-parent]');
    if (!parentRow) return;
    if (parentRow.dataset.jumpSwarm === '1') openSwarmRoom(parentRow.dataset.jumpParent, { returnView: 'agents' });
    else openChatSession(parentRow.dataset.jumpParent);
  });

  // Floating Action Prompt Banner interactions
  $('action-prompt-banner')?.addEventListener('click', (e) => {
    const approveBtn = e.target.closest('[data-apb-approve]');
    if (approveBtn) {
      respondToAlert(approveBtn.dataset.apbApprove, { decision: 'allow' });
      return;
    }
    const denyBtn = e.target.closest('[data-apb-deny]');
    if (denyBtn) {
      respondToAlert(denyBtn.dataset.apbDeny, { decision: 'deny' });
      return;
    }
    const optBtn = e.target.closest('[data-apb-option]');
    if (optBtn) {
      respondToAlert(optBtn.dataset.apbAlert, { decision: 'answer', answer: optBtn.dataset.apbOption });
      return;
    }
    const dismissBtn = e.target.closest('[data-apb-dismiss]');
    if (dismissBtn) {
      respondToAlert(dismissBtn.dataset.apbDismiss, { decision: 'dismiss' });
      return;
    }
    const openBtn = e.target.closest('[data-apb-open]');
    if (openBtn) {
      openChatSession(openBtn.dataset.apbOpen);
    }
  });

  $('action-prompt-banner')?.addEventListener('submit', (e) => {
    const form = e.target.closest('[data-apb-reply-form]');
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector('input[name="answer"]');
    const text = input?.value?.trim() || '';
    if (!text) return;
    respondToAlert(form.dataset.apbReplyForm, { decision: 'answer', answer: text });
    if (input) input.value = '';
  });

  // Alerts view click & inline action buttons
  $('alerts-list')?.addEventListener('click', (e) => {
    const approveBtn = e.target.closest('[data-alert-approve]');
    if (approveBtn) {
      e.stopPropagation();
      respondToAlert(approveBtn.dataset.alertApprove, { decision: 'allow' });
      return;
    }
    const denyBtn = e.target.closest('[data-alert-deny]');
    if (denyBtn) {
      e.stopPropagation();
      respondToAlert(denyBtn.dataset.alertDeny, { decision: 'deny' });
      return;
    }
    const optBtn = e.target.closest('[data-alert-option]');
    if (optBtn) {
      e.stopPropagation();
      respondToAlert(optBtn.dataset.alertId, { decision: 'answer', answer: optBtn.dataset.alertOption });
      return;
    }
    const swRow = e.target.closest('[data-open-swarm]');
    if (swRow) {
      openSwarmRoom(swRow.dataset.openSwarm, { returnView: 'alerts' });
      return;
    }
    const sessRow = e.target.closest('[data-open-session]');
    if (sessRow) {
      openChatSession(sessRow.dataset.openSession);
    }
  });

  // Control & MCP Settings actions
  $('btn-settings-alerts')?.addEventListener('click', () => openAlertsView('control'));
  $('btn-enable-notifs')?.addEventListener('click', requestNotificationOptIn);
  $('btn-check-health')?.addEventListener('click', () => checkBridgeHealth({ notify: true }));
  $('btn-refresh-now')?.addEventListener('click', () => {
    syncAll();
    checkBridgeHealth().catch(() => undefined);
    showToast('Synced with bridge', 'info', 1500);
  });

  $('btn-mcp-refresh')?.addEventListener('click', async () => {
    const btn = $('btn-mcp-refresh');
    btn.disabled = true;
    btn.classList.add('is-spinning');
    try {
      await apiFetch('/api/v1/mcp/refresh', { method: 'POST' });
      showToast('MCP servers refreshed', 'success');
      const res = await apiFetch('/api/v1/mcp', { skipEtag: true });
      state.mcpServers = pickArray(res, ['servers', 'mcpServers', 'states', 'items'])
        .map(normalizeMcp)
        .filter(Boolean);
      renderMcp();
      renderSidebarCounts();
    } catch (err) {
      showToast(err.message || 'MCP refresh failed', 'error');
    } finally {
      btn.disabled = false;
      btn.classList.remove('is-spinning');
    }
  });

  $('devices-list')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-revoke-device]');
    if (!btn) return;
    const deviceId = btn.dataset.revokeDevice;
    const deviceName = btn.dataset.deviceName || 'this device';
    openConfirm({
      title: 'Revoke Device',
      body: `Invalidate access for "${deviceName}"?`,
      okLabel: 'Revoke',
      onConfirm: async () => {
        await apiFetch(`/api/v1/devices/${encodeURIComponent(deviceId)}`, { method: 'DELETE' });
        showToast(`Revoked ${deviceName}`, 'success');
        if (deviceId === (state.currentDeviceId || state.auth?.deviceId)) {
          handleUnauthorized();
          return;
        }
        const res = await apiFetch('/api/v1/devices', { skipEtag: true });
        state.devices = pickArray(res, ['devices', 'items']).map(normalizeDevice).filter(Boolean);
        renderDevices();
      },
    });
  });

  const promptUnpairConfirm = () => {
    const ep = describeBridgeEndpoint(state.auth?.baseUrl);
    openConfirm({
      title: 'Sign Out & Switch Bridge',
      body: `Disconnect from ${ep.modeLabel} (${ep.shortEndpoint}) and return to QR pairing?`,
      okLabel: 'Sign Out',
      onConfirm: async () => {
        stopLiveSync();
        closeSidebar();
        closeAllModals();
        clearAuth();
        showPairView();
        showToast('Signed out cleanly', 'info');
      },
    });
  };
  $('btn-unpair')?.addEventListener('click', promptUnpairConfirm);
  $('btn-sidebar-unpair')?.addEventListener('click', promptUnpairConfirm);
  $('btn-control-unpair-top')?.addEventListener('click', promptUnpairConfirm);

  // Rename & Confirm modals
  $('form-rename')?.addEventListener('submit', handleRenameSubmit);
  $('btn-confirm-ok')?.addEventListener('click', async () => {
    const fn = state.confirmHandler;
    state.confirmHandler = null;
    closeModal('modal-confirm');
    if (typeof fn === 'function') {
      try {
        await fn();
      } catch (err) {
        showToast(err.message || 'Action failed', 'error');
      }
    }
  });

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
  });
  document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) closeModal(backdrop.id);
    });
  });

  // Global keyboard & network listeners
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllModals();
      if (state.sidebarOpen) closeSidebar();
    }
  });
  window.addEventListener('online', () => {
    if (state.auth) {
      sseRetryDelay = 1000;
      connectSse();
      syncAll({ silent: true }).catch(() => undefined);
    }
  });
  window.addEventListener('offline', () => {
    if (state.auth) setSseStatus('offline');
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.auth) {
      const isStale = !lastSseActivityAt || Date.now() - lastSseActivityAt > 25000;
      if (state.sseStatus !== 'live' || isStale) {
        sseRetryDelay = 1000;
        connectSse();
      }
      syncAll({ silent: true }).catch(() => undefined);
    }
  });
}

/* ==================== BOOTSTRAP ==================== */
async function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('message', (event) => {
    const msg = event?.data;
    if (!msg || msg.type !== 'agm-notif-action') return;
    if (msg.action === 'approve' && msg.alertId) {
      respondToAlert(msg.alertId, { decision: 'allow' });
      return;
    }
    if (msg.action === 'deny' && msg.alertId) {
      respondToAlert(msg.alertId, { decision: 'deny' });
      return;
    }
    if (msg.swarmId) {
      openSwarmRoom(msg.swarmId);
    } else if (msg.conversationId) {
      openChatSession(msg.conversationId);
    } else {
      openAlertsView();
    }
  });
  if (window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1') {
    return;
  }
  try {
    await navigator.serviceWorker.register('./sw.js', { scope: './' });
  } catch {
    // Non-fatal
  }
}

async function boot() {
  const savedTheme = localStorage.getItem(STORAGE_THEME_KEY) || 'dark';
  applyTheme(savedTheme);
  syncModelUi();
  bindEvents();
  registerServiceWorker();

  // 1. Zero-Friction Auto-Pairing Hash (#pair=<CODE>&v=1&fp=<FP>&name=<HOST>)
  const hashPayload = parsePairingHash(window.location.hash);
  if (hashPayload) {
    try {
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    } catch {
      // Ignore
    }
    showPairView();
    await completePairingFlow(hashPayload, { isAuto: true });
    return;
  }

  // 2. Restore existing paired session with <50ms SWR localStorage hydration
  const existing = loadAuth();
  if (existing) {
    state.auth = existing;
    showConnectedShell();
    const hydrated = hydrateFromCache(existing.baseUrl);
    if (hydrated) {
      renderAll();
    }
    startLiveSync();
    await syncAll({ silent: hydrated });
    return;
  }

  // 3. Default onboarding screen
  showPairView();
}

boot();
