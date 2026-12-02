'use strict';

/**
 * Compact, zero-dependency ISO/IEC 18004 QR Code SVG generator.
 * Supports Byte mode, Error Correction Level L, Versions 1–9 (up to 230 UTF-8 bytes).
 */

// [version, size, dataCodewords, ecPerBlock, numBlocks, alignmentCenters]
const VERSION_SPECS = [
  null,
  { v: 1, size: 21, dataCw: 19, ecPerBlock: 7, blocks: 1, align: [] },
  { v: 2, size: 25, dataCw: 34, ecPerBlock: 10, blocks: 1, align: [6, 18] },
  { v: 3, size: 29, dataCw: 55, ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { v: 4, size: 33, dataCw: 80, ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { v: 5, size: 37, dataCw: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { v: 6, size: 41, dataCw: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
  { v: 7, size: 45, dataCw: 156, ecPerBlock: 20, blocks: 2, align: [6, 22, 38] },
  { v: 8, size: 49, dataCw: 194, ecPerBlock: 24, blocks: 2, align: [6, 24, 42] },
  { v: 9, size: 53, dataCw: 232, ecPerBlock: 30, blocks: 2, align: [6, 26, 46] }
];

// GF(256) lookup tables with primitive polynomial 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = [1];
  for (let i = 0; i < degree; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) rem[j] = rem[j + 1];
    rem[ecCount - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecCount; j++) {
        rem[j] ^= gfMul(gen[j + 1], factor);
      }
    }
  }
  return rem;
}

function bchFormatBits(ecLevelBits, maskPattern) {
  const data = (ecLevelBits << 3) | maskPattern;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

function bchVersionBits(version) {
  let rem = version;
  for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
  return (version << 12) | rem;
}

function encodeDataCodewords(bytes, spec) {
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Byte mode indicator (0100) + 8-bit length (valid for versions 1-9)
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (const b of bytes) pushBits(b, 8);

  const maxBits = spec.dataCw * 8;
  const termLen = Math.min(4, maxBits - bits.length);
  pushBits(0, termLen);
  while (bits.length % 8 !== 0) bits.push(0);

  const codewords = [];
  for (let i = 0; i < bits.length; i += 8) {
    let val = 0;
    for (let j = 0; j < 8; j++) val = (val << 1) | bits[i + j];
    codewords.push(val);
  }
  const pads = [0xec, 0x11];
  let p = 0;
  while (codewords.length < spec.dataCw) {
    codewords.push(pads[p++ % 2]);
  }
  return codewords;
}

function buildFinalBytes(dataCw, spec) {
  const blockSize = spec.dataCw / spec.blocks;
  const dataBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataCw.slice(b * blockSize, (b + 1) * blockSize);
    dataBlocks.push(slice);
    ecBlocks.push(rsEncode(slice, spec.ecPerBlock));
  }
  const result = [];
  for (let i = 0; i < blockSize; i++) {
    for (let b = 0; b < spec.blocks; b++) result.push(dataBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) result.push(ecBlocks[b][i]);
  }
  return result;
}

function createMatrix(text) {
  const bytes = Buffer.from(String(text || ''), 'utf8');
  let spec = null;
  for (let v = 1; v < VERSION_SPECS.length; v++) {
    if (bytes.length <= VERSION_SPECS[v].dataCw - 2) {
      spec = VERSION_SPECS[v];
      break;
    }
  }
  if (!spec) {
    throw new Error('QR payload exceeds 230 bytes');
  }

  const n = spec.size;
  const modules = Array.from({ length: n }, () => new Uint8Array(n));
  const isFunc = Array.from({ length: n }, () => new Uint8Array(n));

  const setFunc = (r, c, dark) => {
    if (r < 0 || r >= n || c < 0 || c >= n) return;
    modules[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (tr, tc) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = tr + dr;
        const c = tc + dc;
        if (r < 0 || r >= n || c < 0 || c >= n) continue;
        const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
        const dark = dist !== 2 && dist !== 4;
        setFunc(r, c, dark);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, n - 7);
  drawFinder(n - 7, 0);

  // Timing patterns
  for (let i = 8; i < n - 8; i++) {
    setFunc(6, i, i % 2 === 0);
    setFunc(i, 6, i % 2 === 0);
  }

  // Alignment patterns
  const centers = spec.align;
  for (let i = 0; i < centers.length; i++) {
    for (let j = 0; j < centers.length; j++) {
      const cr = centers[i];
      const cc = centers[j];
      if ((i === 0 && j === 0) || (i === 0 && j === centers.length - 1) || (i === centers.length - 1 && j === 0)) {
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

  // Reserve format info areas + dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, n - 1 - i, false);
    setFunc(n - 1 - i, 8, false);
  }
  setFunc(n - 8, 8, true);

  // Version info for v >= 7
  if (spec.v >= 7) {
    const vBits = bchVersionBits(spec.v);
    for (let i = 0; i < 18; i++) {
      const bit = ((vBits >>> i) & 1) === 1;
      const a = n - 11 + (i % 3);
      const b = Math.floor(i / 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  // Place data + EC bits in zigzag order
  const finalBytes = buildFinalBytes(encodeDataCodewords(bytes, spec), spec);
  let bitIdx = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < n; vert++) {
      const r = upward ? n - 1 - vert : vert;
      for (let j = 0; j < 2; j++) {
        const c = right - j;
        if (!isFunc[r][c]) {
          let dark = false;
          if (bitIdx < finalBytes.length * 8) {
            dark = ((finalBytes[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          }
          modules[r][c] = dark ? 1 : 0;
          bitIdx++;
        }
      }
    }
  }

  // Apply mask 0 ((r + c) % 2 === 0) and evaluate best mask among 0..7
  const maskFns = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
  ];

  const writeFormat = (grid, maskIdx) => {
    // EC level L = 01
    const bits = bchFormatBits(0b01, maskIdx);
    for (let i = 0; i <= 5; i++) grid[8][i] = (bits >>> (14 - i)) & 1;
    grid[8][7] = (bits >>> 8) & 1;
    grid[8][8] = (bits >>> 7) & 1;
    grid[7][8] = (bits >>> 6) & 1;
    for (let i = 9; i < 15; i++) grid[14 - i][8] = (bits >>> (14 - i)) & 1;

    for (let i = 0; i < 8; i++) grid[8][n - 1 - i] = (bits >>> i) & 1;
    for (let i = 8; i < 15; i++) grid[n - 15 + i][8] = (bits >>> i) & 1;
    grid[n - 8][8] = 1;
  };

  let bestMask = 0;
  let bestScore = Infinity;
  let bestGrid = null;

  for (let m = 0; m < 8; m++) {
    const grid = modules.map((row, r) => {
      const copy = new Uint8Array(row);
      for (let c = 0; c < n; c++) {
        if (!isFunc[r][c] && maskFns[m](r, c)) copy[c] ^= 1;
      }
      return copy;
    });
    writeFormat(grid, m);

    // Simple penalty score (adjacent runs + balance)
    let score = 0;
    let darkCount = 0;
    for (let r = 0; r < n; r++) {
      let runR = 1;
      let runC = 1;
      for (let c = 0; c < n; c++) {
        darkCount += grid[r][c];
        if (c > 0) {
          if (grid[r][c] === grid[r][c - 1]) {
            runR++;
            if (runR === 5) score += 3;
            else if (runR > 5) score += 1;
          } else runR = 1;

          if (grid[c][r] === grid[c - 1][r]) {
            runC++;
            if (runC === 5) score += 3;
            else if (runC > 5) score += 1;
          } else runC = 1;
        }
        if (r > 0 && c > 0) {
          const v = grid[r][c];
          if (v === grid[r - 1][c] && v === grid[r][c - 1] && v === grid[r - 1][c - 1]) {
            score += 3;
          }
        }
      }
    }
    const pctDiff = Math.abs(Math.round((darkCount * 100) / (n * n)) - 50);
    score += Math.floor(pctDiff / 5) * 10;

    if (score < bestScore) {
      bestScore = score;
      bestMask = m;
      bestGrid = grid;
    }
  }

  return { size: n, version: spec.v, mask: bestMask, grid: bestGrid };
}

function generateQrSvg(text, { margin = 4, darkColor = '#192B41', lightColor = '#FFFFFF' } = {}) {
  const { size, grid } = createMatrix(text);
  const full = size + margin * 2;
  const rects = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (grid[r][c]) {
        rects.push(`M${c + margin},${r + margin}h1v1h-1z`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="${full}" height="${full}" fill="${lightColor}"/><path d="${rects.join('')}" fill="${darkColor}"/></svg>`;
}

module.exports = { createMatrix, generateQrSvg };
