/**
 * Zero-dependency ISO/IEC 18004 QR Code encoder (Byte mode, Error Correction Level M,
 * automatic Versions 1–10 up to 213 UTF-8 bytes) with SVG and Unicode half-block ASCII renderers.
 *
 * Pure Node.js ESM — no external packages required.
 */

// GF(256) with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
}

export function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

const rsGenCache = new Map();

/**
 * Returns Reed-Solomon generator polynomial coefficients (excluding leading 1)
 * for degree `ecCount`, roots alpha^0 .. alpha^(ecCount - 1).
 */
export function rsGeneratorPoly(ecCount) {
  if (rsGenCache.has(ecCount)) return rsGenCache.get(ecCount);
  let poly = [1];
  for (let i = 0; i < ecCount; i++) {
    const root = GF_EXP[i];
    const next = new Array(poly.length + 1).fill(0);
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  const gen = Uint8Array.from(poly.slice(1));
  rsGenCache.set(ecCount, gen);
  return gen;
}

/**
 * Computes `ecCount` Reed-Solomon error-correction codewords for `data`.
 */
export function rsComputeRemainder(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) {
      rem[j] = rem[j + 1];
    }
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j], factor);
      }
    }
  }
  return rem;
}

// ISO/IEC 18004 Table 9 — Error Correction Level M (format indicator 0b00), Versions 1–10
const VERSION_SPECS_M = [
  null, // 1-indexed
  { version: 1, size: 21, totalCodewords: 26, dataCodewords: 16, ecPerBlock: 10, blocks: [[1, 16]], align: [], charCountBits: 8, maxBytes: 14 },
  { version: 2, size: 25, totalCodewords: 44, dataCodewords: 28, ecPerBlock: 16, blocks: [[1, 28]], align: [6, 18], charCountBits: 8, maxBytes: 26 },
  { version: 3, size: 29, totalCodewords: 70, dataCodewords: 44, ecPerBlock: 26, blocks: [[1, 44]], align: [6, 22], charCountBits: 8, maxBytes: 42 },
  { version: 4, size: 33, totalCodewords: 100, dataCodewords: 64, ecPerBlock: 18, blocks: [[2, 32]], align: [6, 26], charCountBits: 8, maxBytes: 62 },
  { version: 5, size: 37, totalCodewords: 134, dataCodewords: 86, ecPerBlock: 24, blocks: [[2, 43]], align: [6, 30], charCountBits: 8, maxBytes: 84 },
  { version: 6, size: 41, totalCodewords: 172, dataCodewords: 108, ecPerBlock: 16, blocks: [[4, 27]], align: [6, 34], charCountBits: 8, maxBytes: 106 },
  { version: 7, size: 45, totalCodewords: 196, dataCodewords: 124, ecPerBlock: 18, blocks: [[4, 31]], align: [6, 22, 38], charCountBits: 8, maxBytes: 122 },
  { version: 8, size: 49, totalCodewords: 242, dataCodewords: 154, ecPerBlock: 22, blocks: [[2, 38], [2, 39]], align: [6, 24, 42], charCountBits: 8, maxBytes: 152 },
  { version: 9, size: 53, totalCodewords: 292, dataCodewords: 182, ecPerBlock: 22, blocks: [[3, 36], [2, 37]], align: [6, 26, 46], charCountBits: 8, maxBytes: 180 },
  { version: 10, size: 57, totalCodewords: 346, dataCodewords: 216, ecPerBlock: 26, blocks: [[4, 43], [1, 44]], align: [6, 28, 50], charCountBits: 16, maxBytes: 213 },
];

export const MAX_QR_BYTES = VERSION_SPECS_M[10].maxBytes;

/**
 * Computes 15-bit BCH(15,5) format info with XOR mask 0x5412 for Level M (0b00) and mask 0..7.
 */
export function computeFormatBitsM(mask) {
  const data = (0b00 << 3) | (mask & 0x7);
  let v = data << 10;
  for (let i = 14; i >= 10; i--) {
    if ((v >>> i) & 1) v ^= 0x537 << (i - 10);
  }
  return ((data << 10) | v) ^ 0x5412;
}

/**
 * Computes 18-bit BCH(18,6) version info for QR Versions >= 7.
 */
export function computeVersionBits(version) {
  let v = version << 12;
  for (let i = 17; i >= 12; i--) {
    if ((v >>> i) & 1) v ^= 0x1f25 << (i - 12);
  }
  return (version << 12) | v;
}

function selectVersion(byteLength) {
  for (let v = 1; v < VERSION_SPECS_M.length; v++) {
    if (byteLength <= VERSION_SPECS_M[v].maxBytes) {
      return VERSION_SPECS_M[v];
    }
  }
  throw new RangeError(
    `QR payload too long (${byteLength} UTF-8 bytes; max ${MAX_QR_BYTES} bytes for Version 10 Level M)`
  );
}

function buildDataCodewords(payloadBytes, spec) {
  const bits = [];
  const pushBits = (value, width) => {
    for (let i = width - 1; i >= 0; i--) {
      bits.push((value >>> i) & 1);
    }
  };

  // Byte mode indicator (0100) + byte length + payload bytes
  pushBits(0b0100, 4);
  pushBits(payloadBytes.length, spec.charCountBits);
  for (let i = 0; i < payloadBytes.length; i++) {
    pushBits(payloadBytes[i], 8);
  }

  const totalDataBits = spec.dataCodewords * 8;
  // Terminator (up to 4 zero bits)
  const termLen = Math.min(4, totalDataBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);

  // Pad to 8-bit boundary
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(spec.dataCodewords);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) {
      b = (b << 1) | bits[i * 8 + j];
    }
    codewords[i] = b;
  }

  // Alternating pad codewords 0xEC, 0x11
  let padToggle = 0;
  for (let i = byteCount; i < spec.dataCodewords; i++) {
    codewords[i] = padToggle === 0 ? 0xec : 0x11;
    padToggle ^= 1;
  }
  return codewords;
}

function buildInterleavedCodewords(dataCodewords, spec) {
  const dataBlocks = [];
  const ecBlocks = [];
  let offset = 0;
  let maxDataLen = 0;

  for (const [count, blockDataLen] of spec.blocks) {
    if (blockDataLen > maxDataLen) maxDataLen = blockDataLen;
    for (let i = 0; i < count; i++) {
      const block = dataCodewords.subarray(offset, offset + blockDataLen);
      offset += blockDataLen;
      dataBlocks.push(block);
      ecBlocks.push(rsComputeRemainder(block, spec.ecPerBlock));
    }
  }

  const out = new Uint8Array(spec.totalCodewords);
  let pos = 0;
  for (let i = 0; i < maxDataLen; i++) {
    for (const block of dataBlocks) {
      if (i < block.length) out[pos++] = block[i];
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (const ec of ecBlocks) {
      out[pos++] = ec[i];
    }
  }
  return out;
}

function createGrid(size, fill = false) {
  return Array.from({ length: size }, () => new Array(size).fill(fill));
}

function cloneGrid(grid) {
  return grid.map((row) => row.slice());
}

function placeFunctionPatterns(spec) {
  const { size, align, version } = spec;
  const modules = createGrid(size, false);
  const isFunc = createGrid(size, false);

  const setFunc = (r, c, dark) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      modules[r][c] = Boolean(dark);
      isFunc[r][c] = true;
    }
  };

  // 1. Three 7x7 finder patterns with 1-module white separator
  const drawFinder = (topR, topC) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = topR + dr;
        const c = topC + dc;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const dark =
          inOuter &&
          (dr === 0 ||
            dr === 6 ||
            dc === 0 ||
            dc === 6 ||
            (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // 2. Timing patterns (row 6 and col 6)
  for (let i = 8; i < size - 8; i++) {
    const dark = i % 2 === 0;
    if (!isFunc[6][i]) setFunc(6, i, dark);
    if (!isFunc[i][6]) setFunc(i, 6, dark);
  }

  // 3. Alignment patterns (5x5 centered at combinations of spec.align)
  if (align.length > 0) {
    for (let i = 0; i < align.length; i++) {
      for (let j = 0; j < align.length; j++) {
        const cr = align[i];
        const cc = align[j];
        // Skip corners overlapping the three finder patterns
        if (
          (i === 0 && j === 0) ||
          (i === 0 && j === align.length - 1) ||
          (i === align.length - 1 && j === 0)
        ) {
          continue;
        }
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, dist !== 1);
          }
        }
      }
    }
  }

  // 4. Reserve format information modules + fixed dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = size - 8; i < size; i++) {
    setFunc(8, i, false);
  }
  for (let i = size - 7; i < size; i++) {
    setFunc(i, 8, false);
  }
  setFunc(size - 8, 8, true); // ISO/IEC 18004 fixed dark module at (4*v + 9, 8)

  // 5. Version information (V >= 7): two 6x3 blocks
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const dark = ((vBits >>> i) & 1) === 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(b, a, dark); // bottom-left
      setFunc(a, b, dark); // top-right
    }
  }

  return { modules, isFunc };
}

function drawFormatInfo(modules, size, mask) {
  const bits = computeFormatBitsM(mask);

  // First copy around top-left finder:
  // bit 0 (LSB) at (0, 8) .. bit 5 at (5, 8), bit 6 at (7, 8), bit 7 at (8, 8),
  // bit 8 at (8, 7), bit 9 at (8, 5) .. bit 14 (MSB) at (8, 0).
  for (let i = 0; i <= 5; i++) modules[i][8] = ((bits >>> i) & 1) === 1;
  modules[7][8] = ((bits >>> 6) & 1) === 1;
  modules[8][8] = ((bits >>> 7) & 1) === 1;
  modules[8][7] = ((bits >>> 8) & 1) === 1;
  for (let i = 9; i <= 14; i++) modules[8][14 - i] = ((bits >>> i) & 1) === 1;

  // Second copy split across top-right & bottom-left:
  // bits 0..7 along row 8 from (8, size-1) left to (8, size-8)
  for (let i = 0; i <= 7; i++) modules[8][size - 1 - i] = ((bits >>> i) & 1) === 1;
  // bits 8..14 along col 8 from (size-7, 8) down to (size-1, 8)
  for (let i = 8; i <= 14; i++) modules[size - 15 + i][8] = ((bits >>> i) & 1) === 1;
  // Fixed dark module
  modules[size - 8][8] = true;
}

function placeDataBits(modules, isFunc, codewords) {
  const size = modules.length;
  const totalBits = codewords.length * 8;
  let bitIdx = 0;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5; // skip vertical timing column
    for (let step = 0; step < size; step++) {
      const r = upward ? size - 1 - step : step;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (isFunc[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        modules[r][c] = dark;
      }
    }
    upward = !upward;
  }
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    case 7: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return false;
  }
}

function applyMask(baseModules, isFunc, mask) {
  const size = baseModules.length;
  const out = cloneGrid(baseModules);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!isFunc[r][c] && maskBit(mask, r, c)) {
        out[r][c] = !out[r][c];
      }
    }
  }
  drawFormatInfo(out, size, mask);
  return out;
}

function computePenalty(modules) {
  const size = modules.length;
  let penalty = 0;

  // Rule 1: Adjacent modules in row/col of same color (5+ -> 3 + (len - 5))
  for (let r = 0; r < size; r++) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5);
  }

  // Rule 2: 2x2 blocks of same color (+3 each)
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const color = modules[r][c];
      if (
        color === modules[r][c + 1] &&
        color === modules[r + 1][c] &&
        color === modules[r + 1][c + 1]
      ) {
        penalty += 3;
      }
    }
  }

  // Rule 3: Finder-like patterns 10111010000 or 00001011101 (+40 each)
  const checkLineFinder = (getBit) => {
    let bits = 0;
    for (let i = 0; i < size; i++) {
      bits = ((bits << 1) | (getBit(i) ? 1 : 0)) & 0x7ff;
      if (i >= 10 && (bits === 0b10111010000 || bits === 0b00001011101)) {
        penalty += 40;
      }
    }
  };
  for (let r = 0; r < size; r++) checkLineFinder((c) => modules[r][c]);
  for (let c = 0; c < size; c++) checkLineFinder((r) => modules[r][c]);

  // Rule 4: Balance of dark modules vs 50% (+10 per 5% deviation)
  let darkCount = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c]) darkCount++;
    }
  }
  const total = size * size;
  const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total);
  penalty += k * 10;

  return penalty;
}

/**
 * Encodes UTF-8 `text` into a QR Code matrix (Byte mode, Error Correction Level M, Version 1–10).
 * @param {string} text
 * @returns {{ version: number, size: number, mask: number, ecLevel: "M", byteLength: number, matrix: boolean[][], modules: boolean[][] }}
 */
export function encodeQrMatrix(text) {
  if (typeof text !== "string" || text.length === 0) {
    throw new TypeError("QR payload must be a non-empty string");
  }
  const payloadBytes = Buffer.from(text, "utf8");
  const spec = selectVersion(payloadBytes.length);
  const dataCodewords = buildDataCodewords(payloadBytes, spec);
  const fullCodewords = buildInterleavedCodewords(dataCodewords, spec);

  const { modules: baseModules, isFunc } = placeFunctionPatterns(spec);
  placeDataBits(baseModules, isFunc, fullCodewords);

  let bestMask = 0;
  let bestPenalty = Infinity;
  let bestModules = null;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(baseModules, isFunc, mask);
    const p = computePenalty(candidate);
    if (p < bestPenalty) {
      bestPenalty = p;
      bestMask = mask;
      bestModules = candidate;
    }
  }

  return {
    version: spec.version,
    size: spec.size,
    mask: bestMask,
    ecLevel: "M",
    byteLength: payloadBytes.length,
    matrix: bestModules,
    modules: bestModules,
  };
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Renders a crisp, scannable standalone SVG QR Code with a single combined `<path>`.
 * Accepts either a payload string or a pre-encoded result from `encodeQrMatrix`.
 *
 * @param {string | { size: number, matrix: boolean[][] }} input
 * @param {{ margin?: number, moduleSize?: number, size?: number, dark?: string, light?: string, title?: string, className?: string }} [opts]
 * @returns {string}
 */
export function renderQrSvg(input, opts = {}) {
  const qr = typeof input === "string" ? encodeQrMatrix(input) : input;
  const matrix = qr.matrix || qr.modules;
  const count = matrix.length;
  const margin = Number.isInteger(opts.margin) && opts.margin >= 0 ? opts.margin : 4;
  const totalModules = count + margin * 2;
  const pixelSize = Number.isFinite(opts.size) && opts.size > 0
    ? Math.round(opts.size)
    : totalModules * (Number.isFinite(opts.moduleSize) && opts.moduleSize > 0 ? opts.moduleSize : 6);
  const dark = opts.dark || "#0b0d12";
  const light = opts.light || "#ffffff";
  const title = opts.title || "Antigravity Mobile Pairing QR";
  const classAttr = opts.className ? ` class="${escapeXml(opts.className)}"` : "";

  // Merge horizontally contiguous dark modules into single subpaths for compact SVG
  const parts = [];
  for (let r = 0; r < count; r++) {
    let c = 0;
    while (c < count) {
      if (!matrix[r][c]) {
        c++;
        continue;
      }
      const start = c;
      while (c < count && matrix[r][c]) c++;
      const run = c - start;
      parts.push(`M${start + margin} ${r + margin}h${run}v1h-${run}z`);
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalModules} ${totalModules}" width="${pixelSize}" height="${pixelSize}" role="img" aria-label="${escapeXml(title)}" shape-rendering="crispEdges"${classAttr}>`,
    `<title>${escapeXml(title)}</title>`,
    `<rect width="${totalModules}" height="${totalModules}" fill="${escapeXml(light)}"/>`,
    `<path fill="${escapeXml(dark)}" d="${parts.join("")}"/>`,
    `</svg>`,
  ].join("");
}

/**
 * Renders a compact scannable QR Code for terminal output using Unicode half-block glyphs.
 * Uses a 2-module light quiet zone so phone cameras lock reliably against dark terminals.
 *
 * @param {string | { matrix: boolean[][] }} input
 * @param {{ margin?: number, invert?: boolean }} [opts]
 * @returns {string}
 */
export function renderQrAscii(input, opts = {}) {
  const qr = typeof input === "string" ? encodeQrMatrix(input) : input;
  const matrix = qr.matrix || qr.modules;
  const count = matrix.length;
  const margin = Number.isInteger(opts.margin) && opts.margin >= 0 ? opts.margin : 2;
  const invert = opts.invert !== false; // default true: light background blocks on dark terminals
  const total = count + margin * 2;

  const isDark = (r, c) => {
    const mr = r - margin;
    const mc = c - margin;
    if (mr < 0 || mr >= count || mc < 0 || mc >= count) return false;
    return Boolean(matrix[mr][mc]);
  };

  // In a dark terminal, printing white-block glyphs for light modules and spaces for dark modules
  // creates high-contrast dark-on-light QR codes with proper light quiet zone.
  const cellOn = (r, c) => (invert ? !isDark(r, c) : isDark(r, c));

  const lines = [];
  for (let r = 0; r < total; r += 2) {
    let line = "";
    for (let c = 0; c < total; c++) {
      const top = cellOn(r, c);
      const bottom = r + 1 < total ? cellOn(r + 1, c) : invert;
      if (top && bottom) line += "█";
      else if (top && !bottom) line += "▀";
      else if (!top && bottom) line += "▄";
      else line += " ";
    }
    lines.push(line);
  }
  return lines.join("\n");
}
