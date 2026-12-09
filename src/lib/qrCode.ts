const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
let gfInit = false;

function initGf(): void {
  if (gfInit) return;
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    EXP[i] = EXP[i - 255];
  }
  gfInit = true;
}

function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return EXP[LOG[a] + LOG[b]];
}

function rsGeneratorPoly(ecLen: number): number[] {
  initGf();
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array<number>(poly.length + 1).fill(0);
    const factor = EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEc(data: Uint8Array, ecLen: number): Uint8Array {
  const gen = rsGeneratorPoly(ecLen);
  const work = new Uint8Array(data.length + ecLen);
  work.set(data, 0);
  for (let i = 0; i < data.length; i++) {
    const lead = work[i];
    if (lead !== 0) {
      for (let j = 1; j < gen.length; j++) {
        work[i + j] ^= gfMul(gen[j], lead);
      }
    }
  }
  return work.slice(data.length);
}

interface VersionSpec {
  version: number;
  size: number;
  dataCodewords: number;
  ecPerBlock: number;
  blocks: number;
  align: number[];
}

// Error correction level L specs for Versions 1..10 (single-block or balanced blocks up to ~271 UTF-8 bytes)
const VERSION_SPECS: VersionSpec[] = [
  { version: 1, size: 21, dataCodewords: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { version: 2, size: 25, dataCodewords: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { version: 3, size: 29, dataCodewords: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { version: 4, size: 33, dataCodewords: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { version: 5, size: 37, dataCodewords: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { version: 6, size: 41, dataCodewords: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
  { version: 7, size: 45, dataCodewords: 156, ecPerBlock: 20, blocks: 2, align: [6, 22, 38] },
  { version: 8, size: 49, dataCodewords: 194, ecPerBlock: 24, blocks: 2, align: [6, 24, 42] },
  { version: 9, size: 53, dataCodewords: 232, ecPerBlock: 30, blocks: 2, align: [6, 26, 46] },
  { version: 10, size: 57, dataCodewords: 274, ecPerBlock: 18, blocks: 4, align: [6, 28, 50] },
];

function encodeBytePayload(bytes: Uint8Array, spec: VersionSpec): Uint8Array {
  const countBits = spec.version <= 9 ? 8 : 16;
  const bits: number[] = [];
  const pushBits = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };

  pushBits(0b0100, 4); // Byte mode
  pushBits(bytes.length, countBits);
  for (const b of bytes) pushBits(b, 8);

  const totalDataBits = spec.dataCodewords * 8;
  const terminator = Math.min(4, totalDataBits - bits.length);
  pushBits(0, terminator);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = new Uint8Array(spec.dataCodewords);
  for (let i = 0; i < bits.length; i += 8) {
    let byte = 0;
    for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
    codewords[i >> 3] = byte;
  }

  const pads = [0xec, 0x11];
  for (let idx = bits.length >> 3, p = 0; idx < spec.dataCodewords; idx++, p++) {
    codewords[idx] = pads[p & 1];
  }

  if (spec.blocks === 1) {
    const ec = rsComputeEc(codewords, spec.ecPerBlock);
    const out = new Uint8Array(codewords.length + ec.length);
    out.set(codewords, 0);
    out.set(ec, codewords.length);
    return out;
  }

  const shortLen = Math.floor(spec.dataCodewords / spec.blocks);
  const longCount = spec.dataCodewords % spec.blocks;
  const shortCount = spec.blocks - longCount;
  const dataBlocks: Uint8Array[] = [];
  const ecBlocks: Uint8Array[] = [];
  let offset = 0;

  for (let b = 0; b < spec.blocks; b++) {
    const len = b < shortCount ? shortLen : shortLen + 1;
    const block = codewords.slice(offset, offset + len);
    offset += len;
    dataBlocks.push(block);
    ecBlocks.push(rsComputeEc(block, spec.ecPerBlock));
  }

  const totalBytes = spec.dataCodewords + spec.blocks * spec.ecPerBlock;
  const out = new Uint8Array(totalBytes);
  let pos = 0;
  const maxDataLen = shortLen + (longCount > 0 ? 1 : 0);
  for (let i = 0; i < maxDataLen; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      if (i < dataBlocks[b].length) out[pos++] = dataBlocks[b][i];
    }
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) {
      out[pos++] = ecBlocks[b][i];
    }
  }
  return out;
}

function buildMatrix(spec: VersionSpec, stream: Uint8Array): Uint8Array[] {
  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Uint8Array(n));
  const reserved = Array.from({ length: n }, () => new Uint8Array(n));

  const setModule = (r: number, c: number, dark: boolean, lock = true) => {
    if (r < 0 || c < 0 || r >= n || c >= n) return;
    modules[r][c] = dark ? 1 : 0;
    if (lock) reserved[r][c] = 1;
  };

  const drawFinder = (r0: number, c0: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = r0 + r;
        const cc = c0 + c;
        if (rr < 0 || cc < 0 || rr >= n || cc >= n) continue;
        const inOuter = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const dark =
          inOuter &&
          (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4));
        setModule(rr, cc, dark, true);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  for (let i = 8; i < n - 8; i++) {
    setModule(6, i, i % 2 === 0, true);
    setModule(i, 6, i % 2 === 0, true);
  }
  setModule(n - 8, 8, true, true);

  for (const ar of spec.align) {
    for (const ac of spec.align) {
      if (reserved[ar][ac]) continue;
      for (let dr = -2; dr <= 2; dr++) {
        for (let dc = -2; dc <= 2; dc++) {
          const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
          setModule(ar + dr, ac + dc, dark, true);
        }
      }
    }
  }

  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      reserved[8][i] = 1;
      reserved[i][8] = 1;
    }
  }
  for (let i = 0; i < 8; i++) {
    reserved[8][n - 1 - i] = 1;
    reserved[n - 1 - i][8] = 1;
  }

  if (spec.version >= 7) {
    const versionBits = encodeBch(spec.version, 0x1f25, 12);
    for (let i = 0; i < 18; i++) {
      const bit = Boolean((versionBits >> i) & 1);
      const r = Math.floor(i / 3);
      const c = n - 11 + (i % 3);
      setModule(r, c, bit, true);
      setModule(c, r, bit, true);
    }
  }

  let bitIdx = 0;
  const totalBits = stream.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((n - 1 - right) & 2) === 0;
    for (let step = 0; step < n; step++) {
      const r = upward ? n - 1 - step : step;
      for (let colOff = 0; colOff < 2; colOff++) {
        const c = right - colOff;
        if (reserved[r][c]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = Boolean((stream[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1);
          bitIdx++;
        }
        modules[r][c] = dark ? 1 : 0;
      }
    }
  }

  let bestMask = 0;
  let bestPenalty = Infinity;
  for (let mask = 0; mask < 8; mask++) {
    const candidate = applyMask(modules, reserved, mask);
    writeFormatBits(candidate, mask);
    const penalty = scorePenalty(candidate);
    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      bestMask = mask;
    }
  }

  const finalGrid = applyMask(modules, reserved, bestMask);
  writeFormatBits(finalGrid, bestMask);
  return finalGrid;
}

function encodeBch(data: number, poly: number, width: number): number {
  let rem = data << width;
  const topBit = 1 << width;
  for (let i = 5; i >= 0; i--) {
    if (rem & (topBit << i)) rem ^= poly << i;
  }
  return (data << width) | rem;
}

function maskCond(mask: number, r: number, c: number): boolean {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2) + ((r * c) % 3) === 0;
    case 6: return (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;
    default: return (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;
  }
}

function applyMask(src: Uint8Array[], reserved: Uint8Array[], mask: number): Uint8Array[] {
  const n = src.length;
  return src.map((row, r) => {
    const out = new Uint8Array(n);
    for (let c = 0; c < n; c++) {
      out[c] = reserved[r][c] ? row[c] : maskCond(mask, r, c) ? row[c] ^ 1 : row[c];
    }
    return out;
  });
}

function writeFormatBits(grid: Uint8Array[], mask: number): void {
  const n = grid.length;
  // EC level L = 01
  const fmt = encodeBch((0b01 << 3) | mask, 0x537, 10) ^ 0x5412;
  for (let i = 0; i <= 5; i++) grid[8][i] = (fmt >> i) & 1;
  grid[8][7] = (fmt >> 6) & 1;
  grid[8][8] = (fmt >> 7) & 1;
  grid[7][8] = (fmt >> 8) & 1;
  for (let i = 9; i < 15; i++) grid[14 - i][8] = (fmt >> i) & 1;
  for (let i = 0; i < 8; i++) grid[n - 1 - i][8] = (fmt >> i) & 1;
  for (let i = 8; i < 15; i++) grid[8][n - 15 + i] = (fmt >> i) & 1;
}

function scorePenalty(grid: Uint8Array[]): number {
  const n = grid.length;
  let score = 0;
  for (let r = 0; r < n; r++) {
    let runColor = grid[r][0];
    let runLen = 1;
    let colRunColor = grid[0][r];
    let colRunLen = 1;
    for (let c = 1; c < n; c++) {
      if (grid[r][c] === runColor) {
        runLen++;
        if (runLen === 5) score += 3;
        else if (runLen > 5) score += 1;
      } else {
        runColor = grid[r][c];
        runLen = 1;
      }
      if (grid[c][r] === colRunColor) {
        colRunLen++;
        if (colRunLen === 5) score += 3;
        else if (colRunLen > 5) score += 1;
      } else {
        colRunColor = grid[c][r];
        colRunLen = 1;
      }
    }
  }
  for (let r = 0; r < n - 1; r++) {
    for (let c = 0; c < n - 1; c++) {
      const v = grid[r][c];
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        score += 3;
      }
    }
  }
  return score;
}

export function generateQrMatrix(text: string): Uint8Array[] {
  const bytes = new TextEncoder().encode(text);
  const spec = VERSION_SPECS.find((v) => {
    const headerBits = v.version <= 9 ? 12 : 20;
    return Math.ceil((headerBits + bytes.length * 8) / 8) <= v.dataCodewords;
  });
  if (!spec) {
    throw new Error("QR payload exceeds supported length.");
  }
  const stream = encodeBytePayload(bytes, spec);
  return buildMatrix(spec, stream);
}

export function generateQrSvg(
  text: string,
  options?: { fgColor?: string; bgColor?: string; margin?: number }
): string {
  const grid = generateQrMatrix(text);
  const n = grid.length;
  const margin = options?.margin ?? 4;
  const fg = options?.fgColor ?? "#111827";
  const bg = options?.bgColor ?? "#ffffff";
  const total = n + margin * 2;
  const paths: string[] = [];

  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (grid[r][c]) {
        paths.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" shape-rendering="crispEdges"><rect width="${total}" height="${total}" fill="${bg}"/><path d="${paths.join("")}" fill="${fg}"/></svg>`;
}

export function generateQrDataUrl(
  text: string,
  options?: { fgColor?: string; bgColor?: string; margin?: number }
): string {
  const svg = generateQrSvg(text, options);
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
