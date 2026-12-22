import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const ASSETS_DIR = resolve(__dirname, '../public/assets');
const PROPS_DIR = resolve(ASSETS_DIR, 'props');
const SPRITES_DIR = resolve(ASSETS_DIR, 'sprites');

// ---------------------------------------------------------------------------
// Minimal Pure-Node PNG Encoder (RGBA 8-bit, zero external dependencies)
// ---------------------------------------------------------------------------

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    const srcStart = y * stride;
    for (let i = 0; i < stride; i += 1) {
      raw[rowStart + 1 + i] = rgba[srcStart + i];
    }
  }

  const compressed = deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Pixel Art Canvas & Drawing Primitives
// ---------------------------------------------------------------------------

function parseColor(hex, alphaOverride) {
  if (Array.isArray(hex)) return hex;
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  const a =
    alphaOverride !== undefined
      ? alphaOverride
      : clean.length === 8
        ? Number.parseInt(clean.slice(6, 8), 16)
        : 255;
  return [r, g, b, a];
}

function hash2d(x, y, seed = 1337) {
  let h = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

class PixelCanvas {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8Array(width * height * 4);
  }

  inBounds(x, y) {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  getPixel(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (!this.inBounds(ix, iy)) return [0, 0, 0, 0];
    const idx = (iy * this.width + ix) * 4;
    return [this.data[idx], this.data[idx + 1], this.data[idx + 2], this.data[idx + 3]];
  }

  set(x, y, color, alphaOverride) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (!this.inBounds(ix, iy)) return;
    const [sr, sg, sb, sa] = parseColor(color, alphaOverride);
    const idx = (iy * this.width + ix) * 4;
    if (sa === 255) {
      this.data[idx] = sr;
      this.data[idx + 1] = sg;
      this.data[idx + 2] = sb;
      this.data[idx + 3] = 255;
      return;
    }
    if (sa === 0) return;

    const da = this.data[idx + 3] / 255;
    const fa = sa / 255;
    const outA = fa + da * (1 - fa);
    if (outA <= 0) return;
    this.data[idx] = Math.round((sr * fa + this.data[idx] * da * (1 - fa)) / outA);
    this.data[idx + 1] = Math.round((sg * fa + this.data[idx + 1] * da * (1 - fa)) / outA);
    this.data[idx + 2] = Math.round((sb * fa + this.data[idx + 2] * da * (1 - fa)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  clearPixel(x, y) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (!this.inBounds(ix, iy)) return;
    const idx = (iy * this.width + ix) * 4;
    this.data[idx] = 0;
    this.data[idx + 1] = 0;
    this.data[idx + 2] = 0;
    this.data[idx + 3] = 0;
  }

  fillRect(x, y, w, h, color, alphaOverride) {
    const c = parseColor(color, alphaOverride);
    for (let dy = 0; dy < h; dy += 1) {
      for (let dx = 0; dx < w; dx += 1) {
        this.set(x + dx, y + dy, c);
      }
    }
  }

  strokeRect(x, y, w, h, color, alphaOverride) {
    const c = parseColor(color, alphaOverride);
    this.hline(x, y, w, c);
    this.hline(x, y + h - 1, w, c);
    this.vline(x, y, h, c);
    this.vline(x + w - 1, y, h, c);
  }

  hline(x, y, len, color, alphaOverride) {
    const c = parseColor(color, alphaOverride);
    for (let dx = 0; dx < len; dx += 1) {
      this.set(x + dx, y, c);
    }
  }

  vline(x, y, len, color, alphaOverride) {
    const c = parseColor(color, alphaOverride);
    for (let dy = 0; dy < len; dy += 1) {
      this.set(x, y + dy, c);
    }
  }

  fillEllipse(cx, cy, rx, ry, color, alphaOverride) {
    const c = parseColor(color, alphaOverride);
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny < 0.96) {
          this.set(x, y, c);
        }
      }
    }
  }

  blit(src, dstX, dstY) {
    for (let y = 0; y < src.height; y += 1) {
      for (let x = 0; x < src.width; x += 1) {
        const px = src.getPixel(x, y);
        if (px[3] > 0) {
          this.set(dstX + x, dstY + y, px);
        }
      }
    }
  }

  addOutline(outlineHex = '#242730', minAlpha = 180) {
    const outlineColor = parseColor(outlineHex);
    const toOutline = [];
    for (let y = 0; y < this.height; y += 1) {
      for (let x = 0; x < this.width; x += 1) {
        const cur = this.getPixel(x, y);
        if (cur[3] >= minAlpha) continue;
        const neighbors = [
          this.getPixel(x - 1, y),
          this.getPixel(x + 1, y),
          this.getPixel(x, y - 1),
          this.getPixel(x, y + 1),
        ];
        if (neighbors.some((n) => n[3] >= minAlpha)) {
          toOutline.push([x, y]);
        }
      }
    }
    for (const [x, y] of toOutline) {
      this.set(x, y, outlineColor);
    }
  }

  toPngBuffer() {
    return encodePng(this.width, this.height, this.data);
  }
}

// ---------------------------------------------------------------------------
// Palette (matched to docs/conceitos/saas_town_exterior_street.jpg)
// ---------------------------------------------------------------------------

const P = {
  outline: '#242730',
  shadow: '#1e212b',

  // Terracotta bricks
  brickBase: '#9e533e',
  brickLight: '#b8634a',
  brickWarm: '#c67358',
  brickDark: '#7f4030',
  brickMortar: '#643429',

  // Teal roof trim
  tealMain: '#2e8577',
  tealLight: '#46a593',
  tealHighlight: '#67c2b0',
  tealDark: '#1f5e55',

  // Slate rooftop
  roofBase: '#6d7484',
  roofLight: '#808899',
  roofDark: '#596070',
  roofLine: '#4a5160',

  // Concrete & stone trim
  stoneLight: '#dce0e6',
  stoneMid: '#c6cbd1',
  stoneShade: '#aeb5bd',
  stoneDark: '#878f9b',

  // Asphalt & road markings
  asphaltBase: '#4a4e57',
  asphaltDark: '#41454e',
  asphaltLight: '#545964',
  paintWhite: '#e6eaef',
  paintShade: '#cbd1da',

  // Grass & foliage
  grassDark: '#458038',
  grassMid: '#5a9e47',
  grassLight: '#73b859',
  grassBright: '#91cf6e',
  treeDeep: '#2c6633',
  treeDark: '#3c8040',
  treeMid: '#55a34d',
  treeLight: '#76c260',
  treeTip: '#99dc78',

  // Glass & warm interior glow
  glassDeep: '#3b5370',
  glassMid: '#5c82a8',
  glassLight: '#88b4d8',
  glassShine: '#c5e4fa',
  warmGlow: '#ffe5a3',
  warmMid: '#f7c96e',
  warmDeep: '#d49548',

  // Metal & iron
  ironDark: '#2c313d',
  ironMid: '#485062',
  ironLight: '#6c768c',
  steelLight: '#a9b2c2',
  steelMid: '#7d8699',
  steelDark: '#545c6e',

  // Wood
  woodDark: '#5c3823',
  woodMid: '#8a5738',
  woodLight: '#ad724b',
  woodHighlight: '#c98e63',

  // Car red
  carRedDark: '#961e26',
  carRedMid: '#cf343a',
  carRedBright: '#eb5052',
  carRedSpec: '#ff8a80',

  // Avatar
  skinLight: '#f6cca9',
  skinMid: '#eab68e',
  skinShade: '#cf946d',
  hairDark: '#4b2a1c',
  hairMid: '#6e4029',
  hairLight: '#91583a',
  hoodieDark: '#3730a3',
  hoodieMid: '#4f46e5',
  hoodieLight: '#6d68f7',
  pantsDark: '#282e3d',
  pantsMid: '#3a4256',
};

// ---------------------------------------------------------------------------
// Shared Texture Helpers
// ---------------------------------------------------------------------------

function fillBrickPattern(canvas, x, y, w, h, darkVariant = false, seed = 10) {
  const mortar = darkVariant ? '#502820' : P.brickMortar;
  const tones = darkVariant
    ? ['#7a3c2c', '#884634', '#6d3527', '#944e3b']
    : [P.brickBase, P.brickLight, P.brickDark, P.brickWarm];

  canvas.fillRect(x, y, w, h, mortar);

  const brickH = 4;
  const brickW = 8;
  for (let row = 0; row * brickH < h; row += 1) {
    const by = y + row * brickH;
    const offset = row % 2 === 1 ? Math.floor(brickW / 2) : 0;
    for (let bx = x - offset; bx < x + w; bx += brickW) {
      const hVal = hash2d(Math.floor(bx / brickW), row, seed);
      const tone = tones[Math.floor(hVal * tones.length) % tones.length];
      for (let dy = 0; dy < brickH - 1; dy += 1) {
        const py = by + dy;
        if (py < y || py >= y + h) continue;
        for (let dx = 0; dx < brickW - 1; dx += 1) {
          const px = bx + dx;
          if (px < x || px >= x + w) continue;
          if (dy === 0 && hVal > 0.45) {
            canvas.set(px, py, darkVariant ? '#9c5642' : P.brickWarm);
          } else if (dy === brickH - 2 && hVal < 0.35) {
            canvas.set(px, py, darkVariant ? '#632e22' : P.brickDark);
          } else {
            canvas.set(px, py, tone);
          }
        }
      }
    }
  }
}

function drawUpperWindow(canvas, x, y, w = 16, h = 20) {
  // Stone header & sill
  canvas.fillRect(x - 1, y - 1, w + 2, 2, P.stoneMid);
  canvas.hline(x - 1, y - 1, w + 2, P.stoneLight);
  // Outer dark frame
  canvas.fillRect(x, y + 1, w, h - 2, P.outline);
  canvas.fillRect(x + 1, y + 2, w - 2, h - 4, P.ironMid);
  // Glass panes
  const gx = x + 2;
  const gy = y + 3;
  const gw = w - 4;
  const gh = h - 6;
  canvas.fillRect(gx, gy, gw, gh, P.glassMid);
  // Upper shadow under lintel
  canvas.hline(gx, gy, gw, P.glassDeep);
  canvas.hline(gx, gy + 1, gw, P.glassDeep);
  // Diagonal glass reflections
  for (let i = 0; i < Math.min(gw, gh); i += 1) {
    if (gx + i < gx + gw && gy + gh - 1 - i >= gy) {
      canvas.set(gx + i, gy + gh - 1 - i, P.glassLight);
    }
    if (gx + i + 2 < gx + gw && gy + gh - 1 - i >= gy) {
      canvas.set(gx + i + 2, gy + gh - 1 - i, P.glassShine);
    }
  }
  // Horizontal sash divider
  const midY = gy + Math.floor(gh / 2);
  canvas.hline(gx, midY, gw, P.ironDark);
  canvas.hline(gx, midY + 1, gw, P.ironLight);
  // Stone sill at bottom
  canvas.fillRect(x - 1, y + h - 2, w + 2, 3, P.stoneMid);
  canvas.hline(x - 1, y + h - 2, w + 2, P.stoneLight);
  canvas.hline(x - 1, y + h, w + 2, P.stoneDark);
}

// ---------------------------------------------------------------------------
// 1. Tileset (16 tiles in 4x4 grid, 16x16 each, 1px extrusion -> 72x72)
// ---------------------------------------------------------------------------

function makeTileGrass(withFlowers, freeLot = false) {
  const c = new PixelCanvas(16, 16);
  const base = freeLot ? '#66a852' : P.grassMid;
  c.fillRect(0, 0, 16, 16, base);

  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, y, freeLot ? 71 : 19);
      if (n < 0.16) c.set(x, y, P.grassDark);
      else if (n > 0.82) c.set(x, y, P.grassLight);
      else if (n > 0.94) c.set(x, y, P.grassBright);
    }
  }

  // Pixel grass blade tufts
  const tufts = freeLot
    ? [
        [3, 4],
        [10, 6],
        [6, 12],
        [13, 13],
      ]
    : [
        [2, 3],
        [11, 4],
        [5, 10],
        [12, 12],
      ];
  for (const [tx, ty] of tufts) {
    c.set(tx, ty, P.grassDark);
    c.set(tx + 1, ty, P.grassDark);
    c.set(tx, ty - 1, P.grassLight);
    c.set(tx + 1, ty - 1, P.grassBright);
  }

  if (freeLot) {
    // Subtle mown stripes for free commercial lots
    for (let y = 0; y < 16; y += 1) {
      if ((y >> 2) % 2 === 0) {
        c.hline(0, y, 16, '#88cc6e', 28);
      }
    }
  }

  if (withFlowers) {
    const flowers = [
      [3, 4, '#fff9e6', '#f7c948'],
      [11, 3, '#ffd1dc', '#f5e050'],
      [6, 11, '#ffffff', '#ffcf48'],
      [12, 10, '#fff4cc', '#f28b82'],
    ];
    for (const [fx, fy, petal, center] of flowers) {
      c.set(fx, fy - 1, petal);
      c.set(fx, fy + 1, petal);
      c.set(fx - 1, fy, petal);
      c.set(fx + 1, fy, petal);
      c.set(fx, fy, center);
    }
  }
  return c;
}

function makeTileSidewalk() {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, P.stoneMid);

  // Subtle concrete grain
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, y, 42);
      if (n < 0.12) c.set(x, y, P.stoneShade);
      else if (n > 0.88) c.set(x, y, '#d2d7dd');
    }
  }

  // Paver seam borders (clean 16x16 slab with top-left highlight)
  c.hline(0, 0, 16, P.stoneLight);
  c.vline(0, 0, 16, P.stoneLight);
  c.hline(0, 15, 16, P.stoneShade);
  c.vline(15, 0, 16, P.stoneShade);
  // Subtle inner mortar line across middle
  c.hline(1, 8, 14, '#bcc2ca');
  c.hline(1, 9, 14, '#d1d6dc');
  return c;
}

function makeTileCurbSouth() {
  // Sidewalk top -> beveled curb edge -> shadow onto asphalt at bottom
  const c = makeTileSidewalk();
  c.fillRect(0, 10, 16, 2, P.stoneLight);
  c.fillRect(0, 12, 16, 2, P.stoneDark);
  c.hline(0, 14, 16, '#585f6c');
  c.hline(0, 15, 16, '#363942');
  // Curb joint notches
  c.vline(7, 10, 4, P.stoneShade);
  c.vline(8, 10, 4, '#eef1f5');
  return c;
}

function makeTileCurbNorth() {
  // Asphalt shadow at top -> raised curb edge -> sidewalk bottom
  const c = makeTileSidewalk();
  c.hline(0, 0, 16, '#363942');
  c.hline(0, 1, 16, '#626a78');
  c.fillRect(0, 2, 16, 2, P.stoneLight);
  c.hline(0, 4, 16, P.stoneShade);
  c.vline(7, 1, 3, P.stoneDark);
  c.vline(8, 1, 3, '#eef1f5');
  return c;
}

function makeTileAsphalt(variant = 'base') {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, P.asphaltBase);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, y, variant === 'dash' ? 91 : variant === 'parking' ? 97 : 83);
      if (n < 0.16) c.set(x, y, P.asphaltDark);
      else if (n > 0.86) c.set(x, y, P.asphaltLight);
    }
  }

  if (variant === 'dash') {
    // Crisp horizontal road lane dash
    c.fillRect(2, 6, 12, 4, P.paintWhite);
    c.hline(2, 9, 12, P.paintShade);
    c.hline(2, 6, 12, '#f5f7fa');
  } else if (variant === 'crosswalk') {
    // Crisp horizontal zebra bands (looks great tiled vertically across road)
    c.fillRect(1, 2, 14, 4, P.paintWhite);
    c.hline(1, 5, 14, P.paintShade);
    c.fillRect(1, 10, 14, 4, P.paintWhite);
    c.hline(1, 13, 14, P.paintShade);
  } else if (variant === 'parking') {
    // Crisp white painted parking "P" badge (like the concept art!)
    c.fillRect(3, 2, 10, 12, P.paintWhite);
    c.hline(3, 13, 10, P.paintShade);
    c.fillRect(4, 3, 8, 10, P.paintWhite);
    // Cut out "P" in asphalt dark
    c.vline(6, 4, 8, P.asphaltDark);
    c.vline(7, 4, 8, P.asphaltDark);
    c.hline(8, 4, 2, P.asphaltDark);
    c.hline(8, 7, 2, P.asphaltDark);
    c.vline(10, 5, 2, P.asphaltDark);
  }
  return c;
}

function makeTileBrick(dark = false) {
  const c = new PixelCanvas(16, 16);
  fillBrickPattern(c, 0, 0, 16, 16, dark, dark ? 31 : 23);
  return c;
}

function makeTileBrickWindow() {
  const c = makeTileBrick(false);
  drawUpperWindow(c, 2, 1, 12, 14);
  return c;
}

function makeTileRoofSlate() {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, P.roofBase);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, y, 55);
      if (n < 0.14) c.set(x, y, P.roofDark);
      else if (n > 0.88) c.set(x, y, P.roofLight);
    }
  }
  c.hline(0, 0, 16, P.roofLight);
  c.hline(0, 15, 16, P.roofLine);
  c.vline(15, 0, 16, P.roofDark);
  return c;
}

function makeTileRoofTrimTeal() {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, P.tealMain);
  c.hline(0, 0, 16, P.outline);
  c.fillRect(0, 1, 16, 3, P.tealHighlight);
  c.fillRect(0, 4, 16, 5, P.tealLight);
  c.fillRect(0, 9, 16, 4, P.tealMain);
  c.fillRect(0, 13, 16, 2, P.tealDark);
  c.hline(0, 15, 16, P.outline);
  // Subtle coping seam
  c.vline(8, 1, 14, P.tealDark, 90);
  return c;
}

function makeTileStorefrontGlass() {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, P.ironDark);
  c.fillRect(1, 1, 14, 14, P.glassDeep);
  c.fillRect(2, 2, 12, 12, P.glassMid);
  // Warm interior glow near bottom
  c.fillRect(2, 10, 12, 4, P.warmMid, 120);
  // Diagonal shine streaks
  for (let i = 0; i < 10; i += 1) {
    c.set(2 + i, 12 - i, P.glassLight);
    c.set(3 + i, 12 - i, P.glassShine);
  }
  c.hline(1, 14, 14, P.stoneMid);
  return c;
}

function makeTilePlazaCobble(alt = false) {
  const c = new PixelCanvas(16, 16);
  const mortar = '#a3998b';
  const tones = alt
    ? ['#d6ccbc', '#cfc3b2', '#ded5c6', '#c8bba9']
    : ['#d9cfc0', '#d1c6b5', '#e0d7c8', '#cabda9'];

  c.fillRect(0, 0, 16, 16, mortar);

  // Staggered warm stone pavers (european urban plaza style)
  const rows = [
    { y: 0, h: 5, offset: 0 },
    { y: 5, h: 5, offset: 4 },
    { y: 10, h: 6, offset: 2 },
  ];
  for (let ri = 0; ri < rows.length; ri += 1) {
    const { y, h, offset } = rows[ri];
    for (let x = -offset; x < 16; x += 8) {
      const hVal = hash2d(Math.floor((x + offset) / 8), ri, alt ? 913 : 907);
      const tone = tones[Math.floor(hVal * tones.length) % tones.length];
      for (let dy = 0; dy < h - 1; dy += 1) {
        const py = y + dy;
        if (py >= 16) continue;
        for (let dx = 0; dx < 7; dx += 1) {
          const px = x + dx;
          if (px < 0 || px >= 16) continue;
          if (dy === 0) c.set(px, py, '#e8e0d3');
          else if (dy === h - 2 && hVal < 0.4) c.set(px, py, '#c2b5a2');
          else c.set(px, py, tone);
        }
      }
    }
  }
  return c;
}

function makeTilePlazaBorder() {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, '#dfd9ce');
  // Subtle light stone grain
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, y, 929);
      if (n < 0.14) c.set(x, y, '#cdc5b8');
      else if (n > 0.88) c.set(x, y, '#ece6dc');
    }
  }
  // Crisp outer coping border
  c.hline(0, 0, 16, '#f5f1ea');
  c.hline(0, 1, 16, '#e8e2d8');
  c.hline(0, 14, 16, '#b8ae9f');
  c.hline(0, 15, 16, '#8f867a');
  // Subtle stone slab joint
  c.vline(7, 1, 14, '#c4bbb0');
  c.vline(8, 1, 14, '#f0ebe3');
  return c;
}

function makeTileVoiceZoneFloor() {
  // Plaza cobblestone with subtle teal accent outline to mark voice table zones
  const c = makeTilePlazaCobble(false);
  // Subtle teal translucent tint wash
  c.fillRect(0, 0, 16, 16, '#46a593', 28);
  // Corner/edge accent stitches (dashed soft teal inlay)
  for (const x of [1, 2, 5, 6, 9, 10, 13, 14]) {
    c.set(x, 0, '#46a593', 190);
    c.set(x, 15, '#46a593', 190);
  }
  for (const y of [1, 2, 5, 6, 9, 10, 13, 14]) {
    c.set(0, y, '#46a593', 190);
    c.set(15, y, '#46a593', 190);
  }
  c.hline(1, 1, 14, '#67c2b0', 75);
  return c;
}

function buildExtrudedTileset() {
  const tiles = [
    makeTileGrass(false, false), // 0: grass_base
    makeTileGrass(true, false), // 1: grass_flower
    makeTileSidewalk(), // 2: sidewalk_light
    makeTileCurbSouth(), // 3: sidewalk_curb_south
    makeTileCurbNorth(), // 4: sidewalk_curb_north
    makeTileAsphalt('base'), // 5: asphalt_base
    makeTileAsphalt('dash'), // 6: asphalt_dash_h
    makeTileAsphalt('crosswalk'), // 7: crosswalk_stripe
    makeTileBrick(false), // 8: brick_wall_main
    makeTileBrick(true), // 9: brick_wall_dark
    makeTileBrickWindow(), // 10: brick_window
    makeTileRoofSlate(), // 11: roof_slate
    makeTileRoofTrimTeal(), // 12: roof_trim_teal
    makeTileStorefrontGlass(), // 13: storefront_glass
    makeTileGrass(false, true), // 14: free_lot_grass
    makeTileAsphalt('parking'), // 15: parking_mark
    makeTilePlazaCobble(false), // 16: plaza_cobble
    makeTilePlazaCobble(true), // 17: plaza_cobble_alt
    makeTilePlazaBorder(), // 18: plaza_border
    makeTileVoiceZoneFloor(), // 19: voice_zone_floor
  ];

  const cols = 4;
  const rows = 5;
  const tileSize = 16;
  const margin = 1;
  const spacing = 2;
  const cell = tileSize + spacing; // 18
  const width = cols * cell; // 72
  const height = rows * cell; // 90

  const sheet = new PixelCanvas(width, height);

  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = margin + col * cell;
    const oy = margin + row * cell;

    // Copy core 16x16 pixels
    for (let y = 0; y < tileSize; y += 1) {
      for (let x = 0; x < tileSize; x += 1) {
        sheet.set(ox + x, oy + y, tile.getPixel(x, y));
      }
    }

    // Extrude 1px borders to prevent WebGL tile bleeding
    for (let x = 0; x < tileSize; x += 1) {
      sheet.set(ox + x, oy - 1, tile.getPixel(x, 0));
      sheet.set(ox + x, oy + tileSize, tile.getPixel(x, tileSize - 1));
    }
    for (let y = 0; y < tileSize; y += 1) {
      sheet.set(ox - 1, oy + y, tile.getPixel(0, y));
      sheet.set(ox + tileSize, oy + y, tile.getPixel(tileSize - 1, y));
    }

    // Extrude 4 corners
    sheet.set(ox - 1, oy - 1, tile.getPixel(0, 0));
    sheet.set(ox + tileSize, oy - 1, tile.getPixel(tileSize - 1, 0));
    sheet.set(ox - 1, oy + tileSize, tile.getPixel(0, tileSize - 1));
    sheet.set(ox + tileSize, oy + tileSize, tile.getPixel(tileSize - 1, tileSize - 1));
  }

  return sheet;
}

// ---------------------------------------------------------------------------
// 2. Props & Buildings
// ---------------------------------------------------------------------------

function buildBrickWallBuilding() {
  // 112x112 (7x7 tiles) 2-story urban brick storefront with slate roof + teal parapet
  const c = new PixelCanvas(112, 112);

  // Subtle drop shadow along bottom edge
  c.fillRect(2, 109, 108, 3, P.shadow, 95);

  // Outer silhouette box
  c.fillRect(1, 1, 110, 109, P.outline);

  // --- Rooftop (y = 2..38) ---
  // Teal parapet border around slate roof
  c.fillRect(2, 2, 108, 36, P.tealMain);
  c.hline(2, 2, 108, P.tealHighlight);
  c.hline(2, 3, 108, P.tealLight);
  c.vline(2, 2, 36, P.tealLight);
  c.vline(109, 2, 36, P.tealDark);
  c.hline(2, 37, 108, P.tealDark);

  // Recessed slate rooftop surface
  c.fillRect(6, 6, 100, 26, P.roofBase);
  c.strokeRect(6, 6, 100, 26, P.outline);
  c.hline(7, 7, 98, P.roofDark);
  c.vline(7, 7, 24, P.roofDark);
  for (let y = 8; y < 31; y += 1) {
    for (let x = 8; x < 105; x += 1) {
      const n = hash2d(x, y, 204);
      if (n < 0.12) c.set(x, y, P.roofDark);
      else if (n > 0.88) c.set(x, y, P.roofLight);
    }
  }
  // Subtle roof panel seams
  c.vline(38, 7, 24, P.roofLine, 120);
  c.vline(72, 7, 24, P.roofLine, 120);
  c.hline(7, 19, 98, P.roofLine, 100);

  // Rooftop AC unit (top right)
  c.fillRect(80, 9, 20, 14, P.outline);
  c.fillRect(81, 10, 18, 12, P.steelMid);
  c.fillRect(81, 10, 18, 4, P.steelLight);
  c.fillRect(83, 15, 7, 5, P.ironDark);
  for (let ly = 16; ly < 20; ly += 2) {
    c.hline(84, ly, 5, P.steelDark);
  }
  // AC fan circle
  c.fillEllipse(95, 17, 3, 3, P.ironDark);
  c.set(95, 17, P.steelLight);
  c.set(94, 16, P.steelMid);
  c.set(96, 18, P.steelMid);
  // AC shadow on roof
  c.fillRect(82, 23, 18, 2, P.shadow, 90);

  // Rooftop small vent box (top left)
  c.fillRect(11, 10, 14, 10, P.outline);
  c.fillRect(12, 11, 12, 8, P.tealDark);
  c.fillRect(12, 11, 12, 3, P.tealLight);
  c.hline(14, 15, 8, P.outline);
  c.hline(14, 17, 8, P.outline);
  c.fillRect(12, 20, 13, 2, P.shadow, 80);

  // Front parapet fascia ledge (y = 38..43)
  c.hline(2, 38, 108, P.outline);
  c.fillRect(2, 39, 108, 2, P.tealLight);
  c.hline(2, 41, 108, P.tealDark);
  c.hline(2, 42, 108, P.outline);
  c.hline(2, 43, 108, P.shadow, 110);

  // --- Upper Story Brick Facade (y = 43..76) ---
  fillBrickPattern(c, 2, 43, 108, 34, false, 303);
  // Subtle side column shading
  c.vline(2, 43, 34, P.brickWarm, 120);
  c.vline(109, 43, 34, P.brickDark, 160);
  // Shadow directly under parapet
  c.fillRect(2, 43, 108, 2, P.shadow, 85);

  // Three crisp upper windows
  drawUpperWindow(c, 12, 49, 18, 20);
  drawUpperWindow(c, 47, 49, 18, 20);
  drawUpperWindow(c, 82, 49, 18, 20);

  // --- Mid-story Concrete Cornice Band (y = 77..82) ---
  c.hline(2, 77, 108, P.outline);
  c.fillRect(2, 78, 108, 3, P.stoneMid);
  c.hline(2, 78, 108, P.stoneLight);
  c.hline(2, 80, 108, P.stoneDark);
  c.hline(2, 81, 108, P.outline);

  // --- Ground Floor Storefront (y = 82..109) ---
  fillBrickPattern(c, 2, 82, 108, 27, true, 404);
  // Left & right display windows (leaving center x=40..72 clear for glass_door overlay)
  const windows = [
    [7, 85, 31, 21],
    [74, 85, 31, 21],
  ];
  for (const [wx, wy, ww, wh] of windows) {
    c.fillRect(wx, wy, ww, wh, P.outline);
    c.fillRect(wx + 1, wy + 1, ww - 2, wh - 2, P.ironMid);
    c.fillRect(wx + 2, wy + 2, ww - 4, wh - 5, P.glassDeep);
    c.fillRect(wx + 3, wy + 3, ww - 6, wh - 7, P.glassMid);
    // Warm cozy SaaS office glow inside
    c.fillRect(wx + 3, wy + 11, ww - 6, 7, P.warmMid, 125);
    // Tiny monitor silhouettes inside the shop
    c.fillRect(wx + 6, wy + 9, 7, 5, '#2b3b54');
    c.fillRect(wx + 7, wy + 10, 5, 3, '#7ce0ff');
    c.fillRect(wx + 17, wy + 9, 7, 5, '#2b3b54');
    c.fillRect(wx + 18, wy + 10, 5, 3, '#a5f3fc');
    // Diagonal window reflection streaks
    for (let i = 0; i < 12; i += 1) {
      c.set(wx + 4 + i, wy + 15 - i, P.glassLight, 170);
      c.set(wx + 6 + i, wy + 15 - i, P.glassShine, 190);
    }
    // Stone sill
    c.fillRect(wx + 1, wy + wh - 3, ww - 2, 2, P.stoneMid);
    c.hline(wx + 1, wy + wh - 3, ww - 2, P.stoneLight);
  }

  // Center entrance framing (behind glass_door.png)
  c.fillRect(40, 84, 32, 25, P.outline);
  c.fillRect(41, 85, 30, 24, P.stoneDark);
  c.fillRect(43, 87, 26, 22, P.warmDeep);

  // Stone base kickplate along ground edge
  c.fillRect(2, 107, 108, 3, P.stoneMid);
  c.hline(2, 107, 108, P.stoneLight);
  c.hline(2, 109, 108, P.outline);

  return c;
}

function buildAwning() {
  // 96x16 neutral white/cool-gray striped awning so Phaser .setTint(accentColor) pops!
  const c = new PixelCanvas(96, 16);

  // Subtle shadow under awning fringe
  c.fillRect(3, 14, 90, 2, P.shadow, 90);

  // Top mounting bar
  c.hline(2, 0, 92, P.outline);
  c.hline(2, 1, 92, '#dfe5ee');

  // 15 symmetric stripes of 6px each (x = 3..92)
  const stripeW = 6;
  for (let x = 3; x < 93; x += 1) {
    const stripeIdx = Math.floor((x - 3) / stripeW);
    const isBright = stripeIdx % 2 === 0;
    const localX = (x - 3) % stripeW;
    // Slight scalloped dip at bottom of each stripe
    const scallopDrop = localX === 0 || localX === stripeW - 1 ? 0 : 1;

    for (let y = 2; y <= 12 + scallopDrop; y += 1) {
      let col;
      if (y <= 4) {
        col = isBright ? '#ffffff' : '#c7d0dc';
      } else if (y <= 9) {
        col = isBright ? '#f4f7fb' : '#aeb8c6';
      } else if (y <= 11) {
        col = isBright ? '#dce2ec' : '#8f99aa';
      } else {
        col = isBright ? '#c4ccd8' : '#737d8f';
      }
      c.set(x, y, col);
    }
    // Bottom crisp outline
    c.set(x, 13 + scallopDrop, P.outline);
  }

  // Left and right dark side borders
  c.vline(2, 1, 13, P.outline);
  c.vline(93, 1, 13, P.outline);

  return c;
}

function buildGlassDoor() {
  // 32x32 welcoming double storefront glass entrance with warm glow + doormat
  const c = new PixelCanvas(32, 32);

  // Stone doorstep + doormat at bottom
  c.fillRect(3, 27, 26, 5, P.stoneShade);
  c.hline(3, 27, 26, P.stoneLight);
  c.fillRect(7, 28, 18, 3, '#634d42');
  c.strokeRect(7, 28, 18, 3, '#3d2f28');

  // Outer metallic door frame
  c.fillRect(2, 1, 28, 27, P.outline);
  c.fillRect(3, 2, 26, 25, P.stoneMid);
  c.hline(3, 2, 26, P.stoneLight);
  c.fillRect(4, 3, 24, 24, P.ironDark);

  // Transom window on top
  c.fillRect(5, 4, 22, 4, P.warmGlow);
  c.hline(5, 4, 22, P.warmMid);
  c.hline(5, 8, 22, P.ironDark);

  // Left & right double doors
  const doors = [
    [5, 9, 10, 17],
    [17, 9, 10, 17],
  ];
  for (const [dx, dy, dw, dh] of doors) {
    c.fillRect(dx, dy, dw, dh, P.ironMid);
    // Warm glowing glass interior
    c.fillRect(dx + 1, dy + 1, dw - 2, dh - 4, P.warmGlow);
    c.fillRect(dx + 1, dy + 1, dw - 2, 4, P.warmMid);
    c.fillRect(dx + 1, dy + 10, dw - 2, 3, P.warmDeep, 140);
    // Diagonal glass reflection
    for (let i = 0; i < 6; i += 1) {
      c.set(dx + 2 + i, dy + 8 - i, '#ffffff', 180);
      c.set(dx + 3 + i, dy + 9 - i, P.glassShine, 160);
    }
    // Kickplate at bottom of door
    c.fillRect(dx + 1, dy + dh - 3, dw - 2, 2, P.steelMid);
  }

  // Center divider + brass handles
  c.vline(15, 9, 17, P.outline);
  c.vline(16, 9, 17, P.outline);
  c.fillRect(13, 16, 1, 4, '#f2c14e');
  c.fillRect(18, 16, 1, 4, '#f2c14e');

  return c;
}

function buildStreetlamp() {
  // 16x48 dark iron urban lamppost with dual curved lamp heads & warm glow
  const c = new PixelCanvas(16, 48);

  // Ground shadow
  c.fillEllipse(8, 45, 5, 2, P.shadow, 110);

  // Soft warm glow halos around both lamp heads
  c.fillEllipse(3, 11, 4, 4, '#ffe885', 55);
  c.fillEllipse(12, 11, 4, 4, '#ffe885', 55);

  // Pedestal base
  c.fillRect(4, 42, 8, 4, P.outline);
  c.fillRect(5, 43, 6, 2, P.ironMid);
  c.hline(5, 43, 5, P.ironLight);
  c.fillRect(5, 38, 6, 4, P.outline);
  c.fillRect(6, 39, 4, 3, P.ironMid);
  c.vline(6, 39, 3, P.ironLight);

  // Fluted iron pole
  c.fillRect(6, 6, 4, 33, P.outline);
  c.vline(7, 7, 32, P.ironLight);
  c.vline(8, 7, 32, P.ironMid);

  // Finial cap at top
  c.fillRect(7, 3, 2, 3, P.outline);
  c.set(7, 4, P.ironLight);

  // Dual curved arms
  c.hline(3, 7, 10, P.outline);
  c.hline(3, 8, 10, P.ironMid);
  c.set(4, 6, P.outline);
  c.set(11, 6, P.outline);

  // Left & right lantern hoods + warm glowing globes
  for (const lx of [2, 11]) {
    c.fillRect(lx, 8, 3, 2, P.outline);
    c.hline(lx, 8, 3, P.ironLight);
    c.fillRect(lx, 10, 3, 3, '#ffd966');
    c.set(lx + 1, 10, '#fff7cc');
    c.set(lx + 1, 11, '#ffffff');
    c.hline(lx, 13, 3, P.outline);
  }

  return c;
}

function buildBillboardStreet() {
  // 48x48 freestanding sidewalk outdoor on brushed steel pillar (like concept art!)
  const c = new PixelCanvas(48, 48);

  // Ground shadow
  c.fillEllipse(24, 45, 13, 3, P.shadow, 105);

  // Concrete base + thick brushed steel pillar
  c.fillRect(17, 41, 14, 5, P.outline);
  c.fillRect(18, 42, 12, 3, P.stoneMid);
  c.hline(18, 42, 12, P.stoneLight);

  c.fillRect(20, 29, 8, 13, P.outline);
  c.fillRect(21, 30, 6, 11, P.steelMid);
  c.vline(22, 30, 11, P.steelLight);
  c.vline(26, 30, 11, P.steelDark);

  // Top light canopy hood
  c.fillRect(3, 2, 42, 4, P.outline);
  c.fillRect(4, 3, 40, 2, P.stoneLight);
  c.hline(4, 4, 40, P.steelMid);

  // Main lightbox frame
  c.fillRect(2, 6, 44, 25, P.outline);
  c.fillRect(3, 7, 42, 23, P.steelMid);
  c.hline(3, 7, 42, P.steelLight);
  c.hline(3, 29, 42, P.steelDark);

  // Glowing dark-navy SaaS display screen
  c.fillRect(5, 9, 38, 19, '#19223a');
  c.fillRect(6, 10, 36, 17, '#1f2d4f');
  // Subtle top screen highlight
  c.hline(6, 10, 36, '#2d4170');

  // Left text lines + CTA pill
  c.fillRect(8, 12, 14, 2, '#f1f5f9');
  c.fillRect(8, 16, 11, 1, '#94a3b8');
  c.fillRect(8, 18, 13, 1, '#94a3b8');
  c.fillRect(8, 22, 11, 3, '#3b82f6');
  c.hline(9, 23, 9, '#93c5fd');

  // Right glowing chart card (bar chart + upward trend!)
  c.fillRect(25, 11, 15, 14, '#e8f0fe');
  c.strokeRect(25, 11, 15, 14, '#93c5fd');
  const bars = [
    [27, 4, '#60a5fa'],
    [30, 6, '#3b82f6'],
    [33, 8, '#2563eb'],
    [36, 10, '#10b981'],
  ];
  for (const [bx, bh, col] of bars) {
    c.fillRect(bx, 24 - bh, 2, bh, col);
  }
  // Tiny upward sparkline
  c.set(27, 17, '#1d4ed8');
  c.set(29, 16, '#1d4ed8');
  c.set(31, 15, '#1d4ed8');
  c.set(33, 14, '#1d4ed8');
  c.set(36, 12, '#059669');

  return c;
}

function buildBillboardRoof() {
  // 64x32 rooftop steel-mounted glowing SaaS billboard
  const c = new PixelCanvas(64, 32);

  // Steel support truss legs at bottom
  for (const lx of [10, 50]) {
    c.fillRect(lx, 24, 4, 7, P.outline);
    c.fillRect(lx + 1, 25, 2, 5, P.steelLight);
    // Base plate
    c.fillRect(lx - 1, 30, 6, 2, P.outline);
  }
  // Cross bracing bar
  c.hline(14, 27, 36, P.steelDark);
  c.hline(14, 28, 36, P.outline);

  // Outer billboard metallic casing
  c.fillRect(2, 2, 60, 23, P.outline);
  c.fillRect(3, 3, 58, 21, P.stoneLight);
  c.fillRect(4, 4, 56, 19, P.steelMid);

  // Inner glowing dark-indigo screen
  c.fillRect(5, 5, 54, 17, '#171f38');
  c.fillRect(6, 6, 52, 15, '#1e2c52');
  // Subtle gradient glow
  c.fillRect(6, 6, 52, 5, '#273a6b');

  // Decorative glowing spark icon (left)
  c.set(12, 10, '#67e8f9');
  c.set(12, 14, '#67e8f9');
  c.set(10, 12, '#67e8f9');
  c.set(14, 12, '#67e8f9');
  c.fillRect(11, 11, 3, 3, '#e0f2fe');
  c.set(16, 9, '#a78bfa');

  // Crisp SaaS headline + metric pills
  c.fillRect(20, 9, 20, 2, '#f8fafc');
  c.fillRect(20, 13, 14, 1, '#93c5fd');
  c.fillRect(20, 16, 10, 2, '#3b82f6');

  // Mini glowing KPI bars (right)
  c.fillRect(44, 15, 2, 4, '#38bdf8');
  c.fillRect(47, 13, 2, 6, '#818cf8');
  c.fillRect(50, 10, 2, 9, '#34d399');
  c.fillRect(53, 8, 2, 11, '#f472b6');

  return c;
}

function buildCarRed() {
  // 64x32 cute 3/4 red pixel parked car (horizontal, facing right)
  const c = new PixelCanvas(64, 32);

  // Soft ground shadow underneath car
  c.fillEllipse(32, 27, 27, 4, P.shadow, 125);

  // Main car lower body (sleek rounded sedan)
  c.fillRect(5, 13, 54, 13, P.carRedMid);
  c.fillRect(3, 15, 58, 9, P.carRedMid);
  // Roof cabin (upper 3/4 volume)
  c.fillRect(15, 4, 28, 10, P.carRedBright);
  c.fillRect(13, 6, 32, 8, P.carRedBright);

  // Top roof specular highlight
  c.fillRect(18, 5, 22, 3, P.carRedSpec);
  // Hood highlight & lower body shade
  c.fillRect(45, 14, 13, 3, P.carRedBright);
  c.hline(46, 14, 11, P.carRedSpec);
  c.fillRect(5, 21, 54, 4, P.carRedDark);
  // Door seam & handle
  c.vline(30, 14, 10, P.carRedDark);
  c.hline(32, 16, 3, P.stoneLight);
  c.hline(22, 16, 3, P.stoneLight);

  // Side windows + front windshield (glossy sky blue)
  c.fillRect(16, 7, 12, 6, P.glassDeep);
  c.fillRect(17, 8, 10, 5, P.glassMid);
  c.fillRect(29, 7, 13, 6, P.glassDeep);
  c.fillRect(30, 8, 11, 5, P.glassMid);
  // Diagonal glass shine
  for (let i = 0; i < 4; i += 1) {
    c.set(18 + i, 12 - i, P.glassShine);
    c.set(32 + i, 12 - i, P.glassShine);
    c.set(34 + i, 12 - i, P.glassLight);
  }
  // Windshield front slope
  c.fillRect(42, 8, 3, 5, P.glassLight);
  c.set(43, 9, P.glassShine);

  // Metallic front & rear bumpers
  c.fillRect(2, 20, 4, 3, P.stoneMid);
  c.hline(2, 20, 4, P.stoneLight);
  c.fillRect(58, 20, 4, 3, P.stoneMid);
  c.hline(58, 20, 4, P.stoneLight);

  // Headlight (front right) & taillight (rear left)
  c.fillRect(57, 16, 4, 3, '#fff3b0');
  c.set(59, 16, '#ffffff');
  c.fillRect(3, 16, 3, 3, '#ff6b6b');
  c.set(3, 16, '#ffadad');

  // Outline body cleanly BEFORE drawing tires
  c.addOutline(P.outline, 200);

  // Tires & alloy wheel hubs
  for (const wx of [16, 47]) {
    c.fillEllipse(wx, 25, 5, 4, P.outline);
    c.fillEllipse(wx, 25, 4, 3, '#2d323e');
    c.fillEllipse(wx, 25, 2, 2, P.stoneMid);
    c.set(wx, 24, P.stoneLight);
  }

  return c;
}

function buildBusStop() {
  // 64x48 urban bus stop shelter (brown wooden roof, glass panel, bench, red bus sign)
  const c = new PixelCanvas(64, 48);

  // Ground shadow
  c.fillRect(4, 42, 54, 4, P.shadow, 100);

  // Back iron frame posts
  c.fillRect(6, 15, 3, 28, P.outline);
  c.vline(7, 16, 26, P.ironLight);
  c.fillRect(45, 15, 3, 28, P.outline);
  c.vline(46, 16, 26, P.ironLight);
  c.fillRect(26, 15, 2, 26, P.ironMid);

  // Translucent bluish glass back panel
  c.fillRect(9, 16, 36, 20, P.glassMid, 165);
  c.strokeRect(9, 16, 36, 20, P.ironDark);
  // Diagonal glass reflection
  for (let i = 0; i < 12; i += 1) {
    c.set(12 + i, 33 - i, P.glassShine, 160);
    c.set(28 + i, 33 - i, P.glassShine, 150);
  }
  // Tiny route map/poster inside shelter glass
  c.fillRect(13, 20, 11, 8, '#f8fafc');
  c.strokeRect(13, 20, 11, 8, P.ironDark);
  c.fillRect(15, 22, 4, 2, '#ef4444');
  c.hline(15, 25, 7, '#64748b');

  // Wooden slatted bench inside shelter
  c.fillRect(11, 33, 32, 6, P.outline);
  c.fillRect(12, 34, 30, 2, P.woodHighlight);
  c.fillRect(12, 36, 30, 2, P.woodMid);
  // Bench legs
  c.fillRect(13, 39, 3, 5, P.outline);
  c.vline(14, 39, 4, P.ironLight);
  c.fillRect(38, 39, 3, 5, P.outline);
  c.vline(39, 39, 4, P.ironLight);

  // Overhanging wooden shelter roof (3/4 pitched canopy)
  c.fillRect(2, 4, 50, 13, P.outline);
  c.fillRect(3, 5, 48, 11, P.woodMid);
  // Horizontal wooden plank lines & highlights
  c.hline(3, 5, 48, P.woodHighlight);
  c.hline(3, 8, 48, P.woodDark);
  c.hline(3, 9, 48, P.woodLight);
  c.hline(3, 12, 48, P.woodDark);
  c.hline(3, 13, 48, P.woodHighlight);
  c.hline(3, 15, 48, P.woodDark);

  // Red bus stop sign pole on right side
  c.fillRect(55, 21, 3, 23, P.outline);
  c.vline(56, 22, 21, P.steelLight);
  c.fillRect(51, 14, 11, 10, P.outline);
  c.fillRect(52, 15, 9, 8, '#f8fafc');
  c.fillRect(53, 16, 7, 3, '#ef4444');
  c.fillRect(54, 20, 5, 2, '#334155');

  return c;
}

function buildTree() {
  // 32x48 lush multi-shade green rounded pixel tree with trunk & ground shadow
  const c = new PixelCanvas(32, 48);

  // Soft ground shadow
  c.fillEllipse(16, 44, 11, 3, P.shadow, 110);

  // Trunk & roots
  c.fillRect(12, 29, 8, 15, P.outline);
  c.fillRect(13, 30, 6, 13, P.woodMid);
  c.vline(14, 30, 13, P.woodLight);
  c.vline(18, 30, 13, P.woodDark);
  // Root flare
  c.fillRect(11, 42, 10, 2, P.outline);
  c.hline(12, 42, 8, P.woodDark);
  c.hline(13, 42, 4, P.woodLight);

  // Canopy painted onto separate layer so addOutline wraps canopy cleanly
  const canopy = new PixelCanvas(32, 48);
  // Base deep green clusters
  canopy.fillEllipse(16, 22, 13, 12, P.treeDeep);
  canopy.fillEllipse(10, 19, 8, 8, P.treeDeep);
  canopy.fillEllipse(22, 19, 8, 8, P.treeDeep);
  canopy.fillEllipse(16, 13, 10, 9, P.treeDeep);

  // Mid-shadow green layer
  canopy.fillEllipse(16, 20, 12, 10, P.treeDark);
  canopy.fillEllipse(10, 17, 7, 7, P.treeDark);
  canopy.fillEllipse(21, 18, 7, 7, P.treeDark);
  canopy.fillEllipse(16, 12, 9, 8, P.treeDark);

  // Lush mid-green clusters
  canopy.fillEllipse(15, 17, 10, 8, P.treeMid);
  canopy.fillEllipse(10, 15, 6, 6, P.treeMid);
  canopy.fillEllipse(21, 15, 6, 6, P.treeMid);
  canopy.fillEllipse(15, 11, 8, 6, P.treeMid);

  // Sunlit top-left highlights
  canopy.fillEllipse(13, 11, 6, 4, P.treeLight);
  canopy.fillEllipse(19, 13, 4, 3, P.treeLight);
  canopy.fillEllipse(9, 15, 4, 3, P.treeLight);

  // Leaf texture pixel clusters
  const flecks = [
    [10, 8, P.treeTip],
    [12, 7, P.treeTip],
    [15, 8, P.treeTip],
    [17, 10, P.treeTip],
    [8, 13, P.treeTip],
    [13, 13, P.treeTip],
    [20, 12, P.treeTip],
    [11, 22, P.treeDeep],
    [18, 24, P.treeDeep],
    [23, 21, P.treeDeep],
  ];
  for (const [fx, fy, col] of flecks) {
    canopy.set(fx, fy, col);
    canopy.set(fx + 1, fy, col);
  }

  canopy.addOutline(P.outline, 200);
  c.blit(canopy, 0, 0);

  return c;
}

function buildCafeTable() {
  // 32x32 round wooden outdoor bistro table with two chairs & two tiny coffee mugs
  const c = new PixelCanvas(32, 32);

  // Ground shadow
  c.fillEllipse(16, 27, 13, 4, P.shadow, 105);

  // Left chair
  c.fillRect(2, 14, 7, 12, P.outline);
  c.fillRect(3, 15, 5, 4, P.woodLight);
  c.fillRect(3, 20, 5, 3, P.woodHighlight);
  c.vline(3, 23, 4, P.outline);
  c.vline(7, 23, 4, P.outline);
  c.clearPixel(4, 24);
  c.clearPixel(5, 24);
  c.clearPixel(6, 24);
  c.clearPixel(4, 25);
  c.clearPixel(5, 25);
  c.clearPixel(6, 25);

  // Right chair
  c.fillRect(23, 14, 7, 12, P.outline);
  c.fillRect(24, 15, 5, 4, P.woodLight);
  c.fillRect(24, 20, 5, 3, P.woodHighlight);
  c.vline(24, 23, 4, P.outline);
  c.vline(28, 23, 4, P.outline);
  c.clearPixel(25, 24);
  c.clearPixel(26, 24);
  c.clearPixel(27, 24);
  c.clearPixel(25, 25);
  c.clearPixel(26, 25);
  c.clearPixel(27, 25);

  // Iron center pedestal leg
  c.fillRect(14, 19, 4, 9, P.outline);
  c.vline(15, 20, 7, P.ironLight);
  c.hline(12, 27, 8, P.outline);
  c.hline(13, 26, 6, P.ironMid);

  // Round wooden tabletop
  const top = new PixelCanvas(32, 32);
  top.fillEllipse(16, 16, 8, 5, P.woodDark);
  top.fillEllipse(16, 14, 8, 5, P.woodLight);
  top.fillEllipse(15, 13, 6, 3, P.woodHighlight);
  top.addOutline(P.outline, 200);
  c.blit(top, 0, 0);

  // Two tiny white ceramic coffee mugs with coffee & steam pixel
  c.fillRect(12, 12, 3, 3, '#f8fafc');
  c.set(13, 12, '#6f4e37');
  c.set(13, 10, '#ffffff', 160);

  c.fillRect(17, 13, 3, 3, '#f8fafc');
  c.set(18, 13, '#6f4e37');
  c.set(18, 11, '#ffffff', 160);

  return c;
}

function buildFreeLotSign() {
  // 48x32 charming wooden sign post + corner boundary stakes for "Lote Livre +"
  const c = new PixelCanvas(48, 32);

  // Soft shadows
  c.fillEllipse(24, 29, 10, 2, P.shadow, 100);
  c.fillEllipse(6, 29, 4, 2, P.shadow, 90);
  c.fillEllipse(42, 29, 4, 2, P.shadow, 90);

  // Left & right tiny wooden corner boundary stakes
  for (const sx of [4, 40]) {
    c.fillRect(sx, 20, 4, 9, P.outline);
    c.fillRect(sx + 1, 21, 2, 7, P.woodLight);
    c.hline(sx + 1, 21, 2, P.woodHighlight);
    // Tiny grass tuft around stake
    c.set(sx - 1, 28, P.grassDark);
    c.set(sx + 4, 28, P.grassLight);
  }

  // Center wooden post
  c.fillRect(22, 17, 4, 12, P.outline);
  c.vline(23, 18, 10, P.woodLight);
  c.vline(24, 18, 10, P.woodDark);

  // Wooden frame sign board
  c.fillRect(10, 3, 28, 17, P.outline);
  c.fillRect(11, 4, 26, 15, P.woodMid);
  c.hline(11, 4, 26, P.woodHighlight);
  c.fillRect(13, 6, 22, 11, '#f3e9d2');
  c.hline(13, 16, 22, '#d9c7a3');

  // Crisp green "+" emblem on left of board
  c.fillRect(15, 8, 7, 7, '#22c55e');
  c.strokeRect(15, 8, 7, 7, '#15803d');
  c.hline(17, 11, 3, '#ffffff');
  c.vline(18, 10, 3, '#ffffff');

  // Subtle pixel text lines on right of board
  c.fillRect(24, 9, 9, 2, '#475569');
  c.fillRect(24, 13, 7, 2, '#64748b');

  // Grass tufts at base of center post
  c.set(20, 28, P.grassLight);
  c.set(21, 27, P.grassBright);
  c.set(26, 28, P.grassDark);
  c.set(27, 27, P.grassLight);

  return c;
}

// ---------------------------------------------------------------------------
// 3. Interior Tileset (8 tiles in 4x2 grid, 16x16 each, 1px extrusion -> 72x36)
// ---------------------------------------------------------------------------

function makeTileInteriorWood(alt = false) {
  const c = new PixelCanvas(16, 16);
  const plankColors = ['#c9925e', '#be8653', '#d29c68', '#b77f4c'];
  const seam = '#8c5c34';
  const grainDark = '#a66e3f';
  const grainLight = '#deac7a';

  for (let row = 0; row < 4; row += 1) {
    const py = row * 4;
    const base = plankColors[(row + (alt ? 2 : 0)) % plankColors.length];
    c.fillRect(0, py, 16, 3, base);
    c.hline(0, py + 3, 16, seam);
    // Top subtle highlight per plank
    c.hline(0, py, 16, grainLight, 70);

    // Subtle wood grain streaks
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, row + (alt ? 11 : 0), 611);
      if (n < 0.14) c.set(x, py + 1, grainDark);
      else if (n > 0.88) c.set(x, py + 2, grainLight);
    }

    // Staggered vertical plank end joint
    const jointX = (row * 5 + (alt ? 9 : 3)) % 16;
    c.vline(jointX, py, 3, seam);
    if (jointX + 1 < 16) c.vline(jointX + 1, py, 3, grainLight, 90);
  }
  return c;
}

function makeTileInteriorCarpet(alt = false) {
  const c = new PixelCanvas(16, 16);
  const base = alt ? '#64758a' : '#6c7d92';
  const dark = '#56677b';
  const light = '#7c8da2';
  const weave = '#5d6e82';

  c.fillRect(0, 0, 16, 16, base);
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const checker = (x + y + (alt ? 1 : 0)) % 2 === 0;
      const n = hash2d(x, y, alt ? 709 : 701);
      if (checker && n < 0.35) c.set(x, y, weave);
      else if (n < 0.12) c.set(x, y, dark);
      else if (n > 0.88) c.set(x, y, light);
    }
  }
  // Subtle carpet tile border edge
  c.hline(0, 0, 16, light, 55);
  c.hline(0, 15, 16, dark, 70);
  return c;
}

function makeTileInteriorWall(withBaseboard = false) {
  const c = new PixelCanvas(16, 16);
  c.fillRect(0, 0, 16, 16, '#ebe2d0');

  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const n = hash2d(x, y, withBaseboard ? 739 : 733);
      if (n < 0.12) c.set(x, y, '#e0d5bf');
      else if (n > 0.9) c.set(x, y, '#f4ede0');
    }
  }

  if (!withBaseboard) {
    // Upper ceiling trim shadow line
    c.hline(0, 0, 16, '#484f5e');
    c.hline(0, 1, 16, '#c7baa2');
    c.hline(0, 2, 16, '#ded3bd');
  } else {
    // Warm wooden/cream baseboard along bottom of wall
    c.hline(0, 10, 16, '#d6c8b0');
    c.hline(0, 11, 16, '#8f7256');
    c.fillRect(0, 12, 16, 3, '#b89875');
    c.hline(0, 12, 16, '#cfb291');
    c.hline(0, 15, 16, '#594738');
  }
  return c;
}

function makeTileFrontGlassWindow() {
  const c = new PixelCanvas(16, 16);
  // Concrete/slate outer frame
  c.fillRect(0, 0, 16, 16, '#5c6575');
  c.hline(0, 0, 16, P.outline);
  c.hline(0, 1, 16, '#96a0b2');
  c.hline(0, 14, 16, '#7c8596');
  c.hline(0, 15, 16, P.outline);

  // Glass pane interior
  c.fillRect(1, 2, 14, 11, '#8eb1ca');
  c.hline(1, 2, 14, '#7095b0');
  c.fillRect(1, 8, 14, 5, '#a7c6dc');

  // Crisp diagonal white/sky glass reflections
  for (let i = 0; i < 9; i += 1) {
    c.set(2 + i, 11 - i, '#d8eefc');
    c.set(3 + i, 11 - i, '#ffffff', 190);
    if (8 + i < 15) {
      c.set(8 + i, 11 - i, '#cce7fa', 165);
    }
  }

  // Mullion post on left/right edges
  c.vline(0, 1, 14, '#475060');
  c.vline(15, 1, 14, '#8893a6');
  return c;
}

function makeTileExitMat() {
  const c = makeTileInteriorWood(false);
  // Cozy woven brown welcome/exit doormat
  c.fillRect(1, 2, 14, 12, '#4a301e');
  c.fillRect(2, 3, 12, 10, '#a36e42');
  c.strokeRect(2, 3, 12, 10, '#784c2a');
  c.hline(3, 4, 10, '#c28b5a');
  // Subtle woven fiber texture
  for (let y = 5; y <= 11; y += 2) {
    for (let x = 3; x <= 12; x += 2) {
      c.set(x, y, '#8a5933');
      c.set(x + 1, y, '#bd8556');
    }
  }
  return c;
}

function buildExtrudedInteriorTileset() {
  const tiles = [
    makeTileInteriorWood(false), // 0: interior_wood
    makeTileInteriorWood(true), // 1: interior_wood_alt
    makeTileInteriorCarpet(false), // 2: interior_carpet
    makeTileInteriorCarpet(true), // 3: interior_carpet_alt
    makeTileInteriorWall(false), // 4: interior_wall
    makeTileInteriorWall(true), // 5: interior_wall_base
    makeTileFrontGlassWindow(), // 6: front_glass_window
    makeTileExitMat(), // 7: exit_mat
  ];

  const cols = 4;
  const rows = 2;
  const tileSize = 16;
  const margin = 1;
  const spacing = 2;
  const cell = tileSize + spacing; // 18
  const sheet = new PixelCanvas(cols * cell, rows * cell); // 72x36

  for (let i = 0; i < tiles.length; i += 1) {
    const tile = tiles[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const ox = margin + col * cell;
    const oy = margin + row * cell;

    for (let y = 0; y < tileSize; y += 1) {
      for (let x = 0; x < tileSize; x += 1) {
        sheet.set(ox + x, oy + y, tile.getPixel(x, y));
      }
    }
    for (let x = 0; x < tileSize; x += 1) {
      sheet.set(ox + x, oy - 1, tile.getPixel(x, 0));
      sheet.set(ox + x, oy + tileSize, tile.getPixel(x, tileSize - 1));
    }
    for (let y = 0; y < tileSize; y += 1) {
      sheet.set(ox - 1, oy + y, tile.getPixel(0, y));
      sheet.set(ox + tileSize, oy + y, tile.getPixel(tileSize - 1, y));
    }
    sheet.set(ox - 1, oy - 1, tile.getPixel(0, 0));
    sheet.set(ox + tileSize, oy - 1, tile.getPixel(tileSize - 1, 0));
    sheet.set(ox - 1, oy + tileSize, tile.getPixel(0, tileSize - 1));
    sheet.set(ox + tileSize, oy + tileSize, tile.getPixel(tileSize - 1, tileSize - 1));
  }

  return sheet;
}

// ---------------------------------------------------------------------------
// 4. Interior Props (FlowCRM Showroom & Office — faithful to concept art)
// ---------------------------------------------------------------------------

function buildGlassPartition() {
  // 32x32 repeatable modern glass office divider with steel-blue frame & diagonal reflections
  const c = new PixelCanvas(32, 32);

  // Subtle floor shadow under base rail
  c.fillRect(0, 29, 32, 3, P.shadow, 85);

  // Outer steel frame (top transom rail, bottom kickplate, side & center mullions)
  c.fillRect(0, 2, 32, 28, P.outline);
  c.fillRect(0, 3, 32, 26, '#5c697d');
  c.hline(0, 3, 32, '#99a7bd');
  c.hline(0, 27, 32, '#444f61');
  c.hline(0, 28, 32, '#7d8ba1');

  // Two clear glass bays
  const bays = [
    [2, 5, 13, 21],
    [17, 5, 13, 21],
  ];
  for (const [bx, by, bw, bh] of bays) {
    // Translucent glass fill
    for (let y = by; y < by + bh; y += 1) {
      for (let x = bx; x < bx + bw; x += 1) {
        c.clearPixel(x, y);
        const shade = y < by + 5 ? '#7ea2bf' : '#96bad4';
        c.set(x, y, shade, 165);
      }
    }
    // Crisp inner glass frame bevel
    c.hline(bx, by, bw, '#5e7e99', 210);
    c.hline(bx, by + bh - 1, bw, '#c2dff2', 200);
    // Diagonal reflection bands
    for (let i = 0; i < 11; i += 1) {
      if (bx + 1 + i < bx + bw && by + bh - 3 - i >= by) {
        c.set(bx + 1 + i, by + bh - 3 - i, '#dff2ff', 210);
      }
      if (bx + 2 + i < bx + bw && by + bh - 3 - i >= by) {
        c.set(bx + 2 + i, by + bh - 3 - i, '#ffffff', 180);
      }
      if (bx + 5 + i < bx + bw && by + bh - 6 - i >= by) {
        c.set(bx + 5 + i, by + bh - 6 - i, '#d2ecfc', 150);
      }
    }
  }

  // Center steel mullion highlight
  c.vline(15, 4, 24, '#8c9ab0');
  c.vline(16, 4, 24, '#434d5e');

  return c;
}

function buildDemoKiosk() {
  // 32x32 oak table with modern widescreen SaaS demo monitor ("E · Ver Demo")
  const c = new PixelCanvas(32, 32);

  // Soft floor shadow
  c.fillEllipse(16, 29, 13, 2.5, P.shadow, 100);

  // Wooden desk legs (back & front)
  c.fillRect(3, 22, 3, 8, P.outline);
  c.vline(4, 23, 6, P.woodMid);
  c.fillRect(26, 22, 3, 8, P.outline);
  c.vline(27, 23, 6, P.woodMid);

  // Wooden tabletop + front apron
  c.fillRect(2, 13, 28, 12, P.outline);
  c.fillRect(3, 14, 26, 7, '#d19964');
  c.hline(3, 14, 26, '#e5b380');
  c.hline(3, 20, 26, '#b07847');
  c.fillRect(3, 21, 26, 3, '#9c683c');
  c.hline(3, 21, 26, '#7d502b');

  // Tiny keyboard & mouse on tabletop
  c.fillRect(10, 18, 9, 2, '#3d4554');
  c.hline(11, 18, 7, '#647085');
  c.fillRect(21, 18, 2, 2, '#4c5566');
  c.set(21, 18, '#9aa5b8');

  // Monitor stand
  c.fillRect(14, 13, 4, 4, P.outline);
  c.fillRect(15, 13, 2, 3, P.steelMid);
  c.fillRect(12, 15, 8, 2, P.outline);
  c.hline(13, 15, 6, P.steelLight);

  // Sleek widescreen monitor casing
  c.fillRect(6, 2, 20, 13, P.outline);
  c.fillRect(7, 3, 18, 11, '#31394a');
  c.hline(7, 3, 18, '#4e5970');

  // Glowing SaaS dashboard UI inside screen
  c.fillRect(8, 4, 16, 9, '#f8fafc');
  // Blue top bar & left sidebar
  c.fillRect(8, 4, 16, 2, '#3b82f6');
  c.fillRect(8, 6, 4, 7, '#e2e8f0');
  c.hline(9, 7, 2, '#64748b');
  c.hline(9, 9, 2, '#64748b');
  c.hline(9, 11, 2, '#64748b');
  // Colorful mini analytics chart bars
  c.fillRect(14, 10, 2, 2, '#60a5fa');
  c.fillRect(17, 9, 2, 3, '#10b981');
  c.fillRect(20, 7, 2, 5, '#f59e0b');
  // Mini pie accent
  c.set(14, 7, '#6366f1');
  c.set(15, 7, '#38bdf8');

  return c;
}

function buildFeatureBoard() {
  // 80x32 framed corkboard ("O que agrega") with post-its & mini KPI chart
  const c = new PixelCanvas(80, 32);

  // Wall drop shadow
  c.fillRect(4, 29, 73, 3, P.shadow, 85);

  // Outer warm wooden frame
  c.fillRect(2, 2, 76, 28, P.outline);
  c.fillRect(3, 3, 74, 26, P.woodMid);
  c.hline(3, 3, 74, P.woodHighlight);
  c.vline(3, 3, 26, P.woodLight);
  c.hline(3, 28, 74, P.woodDark);
  c.vline(76, 3, 26, P.woodDark);

  // Textured corkboard interior
  c.fillRect(6, 6, 68, 20, '#d6b081');
  c.strokeRect(6, 6, 68, 20, '#9c754b');
  for (let y = 7; y < 25; y += 1) {
    for (let x = 7; x < 73; x += 1) {
      const n = hash2d(x, y, 811);
      if (n < 0.14) c.set(x, y, '#c49d6e');
      else if (n > 0.88) c.set(x, y, '#e3c398');
    }
  }

  // Header strip across top left ("O que agrega")
  c.fillRect(9, 8, 28, 2, '#5c3f28');

  // Pinned colorful post-it notes
  const notes = [
    [9, 13, 10, 9, '#fef08a', '#eab308', '#ef4444'],
    [22, 15, 10, 9, '#bae6fd', '#38bdf8', '#2563eb'],
    [35, 11, 9, 8, '#bbf7d0', '#22c55e', '#16a34a'],
    [36, 20, 9, 5, '#fecaca', '#f87171', '#dc2626'],
  ];
  for (const [nx, ny, nw, nh, bg, edge, pin] of notes) {
    c.fillRect(nx + 1, ny + 1, nw, nh, P.shadow, 65);
    c.fillRect(nx, ny, nw, nh, bg);
    c.hline(nx, ny + nh - 1, nw, edge);
    c.set(nx + Math.floor(nw / 2), ny + 1, pin);
    c.hline(nx + 2, ny + 3, nw - 4, '#64748b');
    if (nh >= 8) {
      c.hline(nx + 2, ny + 5, nw - 5, '#94a3b8');
    }
  }

  // White KPI growth chart card pinned on right side
  c.fillRect(50, 9, 21, 15, P.shadow, 70);
  c.fillRect(49, 8, 21, 15, '#f8fafc');
  c.strokeRect(49, 8, 21, 15, '#94a3b8');
  c.set(59, 9, '#3b82f6');
  // Chart bars
  c.fillRect(52, 17, 3, 4, '#60a5fa');
  c.fillRect(56, 15, 3, 6, '#3b82f6');
  c.fillRect(60, 13, 3, 8, '#10b981');
  c.fillRect(64, 11, 3, 10, '#f59e0b');

  return c;
}

function buildReceptionDesk() {
  // 80x32 modern wooden reception desk with monitor, brochure stand & potted plant
  const c = new PixelCanvas(80, 32);

  // Soft floor shadow
  c.fillRect(3, 28, 74, 4, P.shadow, 95);

  // Main wooden counter body
  c.fillRect(4, 12, 72, 18, P.outline);
  // Countertop surface (light warm oak)
  c.fillRect(5, 13, 70, 5, '#dfad7a');
  c.hline(5, 13, 70, '#f0c89c');
  c.hline(5, 17, 70, '#b57e4d');
  // Front paneled oak fascia
  c.fillRect(5, 18, 70, 9, '#b87d4b');
  c.hline(5, 18, 70, '#8f5d34');
  // Recessed vertical trim panels on front
  for (const px of [18, 38, 58]) {
    c.vline(px, 19, 8, '#8f5d34');
    c.vline(px + 1, 19, 8, '#cf9460');
  }
  // Dark slate kickplate base
  c.fillRect(6, 27, 68, 2, '#3d4554');
  c.hline(6, 27, 68, '#586275');

  // Side return ledge on left (L-desk feel like concept art)
  c.fillRect(2, 6, 13, 22, P.outline);
  c.fillRect(3, 7, 11, 14, '#dfad7a');
  c.hline(3, 7, 11, '#f0c89c');
  c.fillRect(3, 21, 11, 6, '#a86f40');

  // Cute leafy potted plant on left return
  c.fillRect(5, 10, 7, 6, P.outline);
  c.fillRect(6, 11, 5, 4, '#c26c48');
  c.hline(6, 11, 5, '#db8560');
  c.fillEllipse(8, 7, 4, 3, P.treeDark);
  c.fillEllipse(8, 6, 3, 2, P.treeMid);
  c.set(7, 5, P.treeTip);
  c.set(10, 6, P.treeLight);

  // Receptionist monitor (back-facing sleek slate display)
  c.fillRect(26, 3, 18, 12, P.outline);
  c.fillRect(27, 4, 16, 10, '#475063');
  c.hline(27, 4, 16, '#6d7891');
  c.fillRect(34, 8, 2, 2, '#93c5fd'); // subtle glowing brand dot on monitor back
  c.fillRect(33, 14, 4, 3, P.outline);
  c.fillRect(34, 14, 2, 2, P.steelLight);

  // Brochure holder / mini tablet stand on right
  c.fillRect(58, 7, 10, 8, P.outline);
  c.fillRect(59, 8, 8, 6, '#f8fafc');
  c.fillRect(60, 9, 6, 2, '#3b82f6');
  c.hline(60, 12, 5, '#94a3b8');

  return c;
}

function buildLoungeSofa() {
  // 48x64 cozy showroom lounge nook (rug + beige sofa + armchair + coffee table)
  const c = new PixelCanvas(48, 64);

  // Soft woven beige area rug
  c.fillRect(4, 4, 42, 56, '#c7bca8');
  c.fillRect(5, 5, 40, 54, '#e3d9c8');
  c.strokeRect(7, 7, 36, 50, '#cfc3ae');

  // Cozy armchair at top-right (facing down)
  c.fillRect(24, 3, 20, 18, P.outline);
  c.fillRect(25, 4, 18, 5, '#cfc0ac'); // backrest
  c.hline(25, 4, 18, '#e8dccb');
  c.fillRect(25, 9, 4, 11, '#c4b39c'); // left arm
  c.fillRect(39, 9, 4, 11, '#c4b39c'); // right arm
  c.fillRect(29, 9, 10, 10, '#dfd2c0'); // cushion
  c.hline(29, 18, 10, '#a8967f');
  // Small shadow below armchair
  c.fillRect(25, 21, 18, 2, P.shadow, 75);

  // Long cozy beige sofa on left (facing right)
  c.fillRect(2, 16, 18, 42, P.outline);
  c.fillRect(3, 17, 5, 40, '#c7b7a1'); // backrest
  c.vline(3, 17, 40, '#e6dac8');
  c.fillRect(3, 17, 16, 4, '#bfb09a'); // top armrest
  c.fillRect(3, 53, 16, 4, '#bfb09a'); // bottom armrest
  // Three plush seat cushions
  for (const cy of [21, 32, 43]) {
    c.fillRect(8, cy, 11, 10, '#e3d7c5');
    c.hline(8, cy, 11, '#f2e9db');
    c.hline(8, cy + 9, 11, '#b5a48e');
    c.vline(18, cy, 10, '#a8967f');
  }
  // Warm terracotta throw pillow accent!
  c.fillRect(8, 23, 5, 6, '#b85c42');
  c.fillRect(9, 24, 3, 4, '#db785a');
  c.fillRect(20, 18, 2, 39, P.shadow, 70);

  // Small wooden coffee table in center-right
  c.fillRect(25, 31, 18, 20, P.shadow, 75);
  c.fillRect(24, 29, 18, 19, P.outline);
  c.fillRect(25, 30, 16, 14, '#c9915d');
  c.hline(25, 30, 16, '#e0ac79');
  c.fillRect(25, 44, 16, 3, '#9c683c');
  // Tiny coffee mug + miniature succulent on coffee table
  c.fillRect(28, 34, 3, 3, '#f8fafc');
  c.set(29, 34, '#6f4e37');
  c.fillRect(35, 37, 4, 4, '#a86544');
  c.fillRect(35, 35, 4, 3, P.treeMid);
  c.set(36, 35, P.treeTip);

  return c;
}

function buildOfficeTable() {
  // 96x48 warm wooden meeting table surrounded by dark ergonomic chairs & laptop
  const c = new PixelCanvas(96, 48);

  // Helper for compact dark ergonomic office chair
  const drawChair = (cx, cy) => {
    c.fillRect(cx, cy, 12, 10, P.outline);
    c.fillRect(cx + 1, cy + 1, 10, 8, '#3f4759');
    c.hline(cx + 1, cy + 1, 10, '#5e6880');
    c.hline(cx + 1, cy + 8, 10, '#2c3240');
  };

  // Top row of 3 chairs (behind table)
  drawChair(22, 3);
  drawChair(42, 3);
  drawChair(62, 3);

  // Left & right end chairs
  drawChair(2, 19);
  drawChair(82, 19);

  // Floor shadow beneath table
  c.fillRect(14, 36, 68, 6, P.shadow, 95);

  // Table legs
  c.fillRect(17, 32, 4, 9, P.outline);
  c.vline(18, 33, 7, P.ironLight);
  c.fillRect(75, 32, 4, 9, P.outline);
  c.vline(76, 33, 7, P.ironLight);

  // Main oak conference tabletop
  c.fillRect(13, 10, 70, 26, P.outline);
  c.fillRect(14, 11, 68, 20, '#c9915d');
  c.hline(14, 11, 68, '#e3b07d');
  c.hline(14, 12, 68, '#d9a26e');
  // Subtle wood plank seams on tabletop
  c.hline(14, 18, 68, '#b57c4a', 130);
  c.hline(14, 24, 68, '#b57c4a', 130);
  // Front beveled edge
  c.fillRect(14, 31, 68, 4, '#9c683c');
  c.hline(14, 31, 68, '#80522c');

  // Open silver laptop in center
  c.fillRect(42, 14, 12, 9, P.outline);
  c.fillRect(43, 15, 10, 4, '#cbd5e1');
  c.hline(44, 16, 8, '#38bdf8');
  c.fillRect(43, 19, 10, 3, '#94a3b8');

  // Open notebook / roadmap on left
  c.fillRect(23, 17, 11, 8, P.outline);
  c.fillRect(24, 18, 4, 6, '#f8fafc');
  c.fillRect(29, 18, 4, 6, '#f1f5f9');
  c.hline(25, 20, 2, '#64748b');
  c.hline(30, 20, 2, '#3b82f6');
  c.hline(30, 22, 2, '#10b981');

  // Coffee mug & pen cup on right
  c.fillRect(63, 18, 4, 4, P.outline);
  c.fillRect(64, 19, 2, 2, '#f8fafc');
  c.fillRect(69, 17, 4, 5, P.outline);
  c.fillRect(70, 18, 2, 3, '#475569');
  c.set(70, 17, '#ef4444');
  c.set(71, 17, '#3b82f6');

  // Bottom row of 3 chairs (in front of table)
  drawChair(22, 35);
  drawChair(42, 35);
  drawChair(62, 35);

  return c;
}

function buildOfficeDesk() {
  // 80x32 founder workstation with dual monitors, chair & filing cabinet/plant
  const c = new PixelCanvas(80, 32);

  // Soft floor shadow
  c.fillRect(3, 27, 74, 4, P.shadow, 95);

  // Compact gray office filing cabinet on right (x = 63..77)
  c.fillRect(63, 10, 14, 19, P.outline);
  c.fillRect(64, 11, 12, 17, P.steelMid);
  c.hline(64, 11, 12, P.steelLight);
  c.hline(64, 17, 12, P.outline);
  c.hline(64, 23, 12, P.outline);
  // Drawer handles
  c.hline(68, 14, 4, P.stoneLight);
  c.hline(68, 20, 4, P.stoneLight);
  c.hline(68, 25, 4, P.stoneLight);
  // Small leafy potted plant on top of cabinet
  c.fillRect(67, 6, 6, 5, P.outline);
  c.fillRect(68, 7, 4, 3, '#c26c48');
  c.fillEllipse(70, 4, 4, 2.5, P.treeDark);
  c.fillEllipse(70, 3, 3, 2, P.treeMid);
  c.set(69, 2, P.treeTip);

  // Main oak desk body (x = 4..60)
  c.fillRect(4, 10, 56, 18, P.outline);
  c.fillRect(5, 11, 54, 10, '#c9915d');
  c.hline(5, 11, 54, '#e3b07d');
  c.fillRect(5, 21, 54, 6, '#9c683c');
  // Under-desk drawer stack on right side of desk
  c.fillRect(44, 21, 15, 6, '#875730');
  c.hline(45, 23, 13, '#6b4222');
  c.hline(50, 22, 3, P.stoneLight);
  c.hline(50, 25, 3, P.stoneLight);
  // Leg cutout under left side of desk
  c.fillRect(9, 23, 33, 5, P.shadow, 110);

  // Dual wide monitors side-by-side
  const monitors = [
    [13, 1, 17, 12, '#1e293b', '#38bdf8', '#a78bfa'],
    [32, 1, 17, 12, '#0f172a', '#34d399', '#60a5fa'],
  ];
  for (const [mx, my, mw, mh, bg, acc1, acc2] of monitors) {
    c.fillRect(mx, my, mw, mh, P.outline);
    c.fillRect(mx + 1, my + 1, mw - 2, mh - 2, '#333b4d');
    c.fillRect(mx + 2, my + 2, mw - 4, mh - 4, bg);
    // Code / chart lines
    c.hline(mx + 3, my + 4, 6, acc1);
    c.hline(mx + 3, my + 6, 9, acc2);
    c.hline(mx + 3, my + 8, 5, '#e2e8f0');
    // Monitor stand
    c.fillRect(mx + 7, my + mh, 3, 2, P.outline);
  }

  // Keyboard & mouse on desk
  c.fillRect(21, 16, 14, 3, '#3b4254');
  c.hline(22, 17, 12, '#647085');
  c.fillRect(38, 16, 3, 3, '#4c5566');
  c.set(39, 16, '#9aa5b8');

  // Dark ergonomic rolling chair tucked in front
  c.fillRect(22, 21, 14, 10, P.outline);
  c.fillRect(23, 22, 12, 8, '#3f4759');
  c.hline(23, 22, 12, '#636e87');
  c.hline(23, 29, 12, '#2a303d');

  return c;
}

// ---------------------------------------------------------------------------
// 5. Phase 3 Central Plaza Props (64x48 fountain, benches, voice table, boards)
// ---------------------------------------------------------------------------

function buildFountain() {
  // 64x48 stone central plaza fountain with sparkling blue water & multi-tier spout
  const c = new PixelCanvas(64, 48);

  // Soft ground shadow beneath stone basin
  c.fillEllipse(32, 42, 29, 5, P.shadow, 110);

  // Outer carved stone basin
  const basin = new PixelCanvas(64, 48);
  basin.fillEllipse(32, 33, 27, 11, '#8c929e');
  basin.fillEllipse(32, 30, 27, 11, '#c6cbd4');
  basin.fillEllipse(32, 29, 25, 9, '#dfe4ec');
  basin.addOutline(P.outline, 200);
  c.blit(basin, 0, 0);

  // Subtle carved rim bevel & stone joints
  c.hline(12, 39, 40, '#787e8a', 130);
  c.vline(32, 38, 4, '#787e8a', 120);
  c.vline(19, 36, 4, '#787e8a', 110);
  c.vline(45, 36, 4, '#787e8a', 110);

  // Sparkling blue pool water inside basin
  c.fillEllipse(32, 29, 21, 7, '#2d7fb8');
  c.fillEllipse(32, 29, 19, 6, '#3b9cd6');
  c.fillEllipse(32, 28, 16, 4.5, '#59b8ed');
  // Subtle concentric ripple rings
  c.hline(18, 30, 7, '#8ad7fa');
  c.hline(39, 30, 7, '#8ad7fa');
  c.hline(23, 33, 18, '#a6e3fc', 170);
  c.set(17, 28, '#e0f5ff');
  c.set(46, 28, '#e0f5ff');
  c.set(22, 31, '#ffffff', 210);
  c.set(41, 31, '#ffffff', 210);

  // Central stone pedestal pillar
  c.fillRect(28, 15, 8, 16, P.outline);
  c.fillRect(29, 16, 6, 14, '#c6cbd4');
  c.vline(29, 16, 14, '#e3e8ef');
  c.vline(34, 16, 14, '#8c929e');

  // Upper tiered stone bowl
  const bowl = new PixelCanvas(64, 48);
  bowl.fillEllipse(32, 18, 11, 4, '#9298a6');
  bowl.fillEllipse(32, 16, 11, 4, '#d9dfe8');
  bowl.addOutline(P.outline, 200);
  c.blit(bowl, 0, 0);
  // Water inside upper bowl
  c.fillEllipse(32, 16, 8, 2.5, '#59b8ed');
  c.hline(27, 16, 10, '#a6e3fc');

  // Top spout nozzle & sparkling vertical water jet + arcs
  c.fillRect(30, 11, 4, 5, P.outline);
  c.vline(31, 12, 3, '#e3e8ef');
  c.vline(32, 12, 3, '#a4aab8');

  // Center jet plume
  c.vline(31, 4, 8, '#c7eeff');
  c.vline(32, 3, 9, '#ffffff');
  c.set(30, 5, '#e0f5ff');
  c.set(33, 5, '#e0f5ff');
  c.set(31, 2, '#9ee0fc');

  // Graceful symmetrical falling water arcs into upper bowl & main pool
  const droplets = [
    [28, 6, '#e0f5ff'],
    [35, 6, '#e0f5ff'],
    [26, 8, '#9ee0fc'],
    [37, 8, '#9ee0fc'],
    [24, 11, '#c7eeff'],
    [39, 11, '#c7eeff'],
    [23, 14, '#e0f5ff'],
    [40, 14, '#e0f5ff'],
    // Lower arcs cascading from bowl to basin
    [21, 19, '#c7eeff'],
    [42, 19, '#c7eeff'],
    [19, 22, '#e0f5ff'],
    [44, 22, '#e0f5ff'],
    [18, 25, '#ffffff'],
    [45, 25, '#ffffff'],
    [19, 27, '#a6e3fc'],
    [44, 27, '#a6e3fc'],
  ];
  for (const [dx, dy, col] of droplets) {
    c.set(dx, dy, col);
    c.set(dx, dy + 1, col, 180);
  }

  return c;
}

function buildParkBench() {
  // 48x32 warm wooden park bench with dark iron armrests & legs
  const c = new PixelCanvas(48, 32);

  // Soft ground shadow
  c.fillRect(4, 26, 40, 4, P.shadow, 100);

  // Dark iron side legs (back & front)
  for (const lx of [6, 38]) {
    c.fillRect(lx, 12, 4, 16, P.outline);
    c.vline(lx + 1, 13, 14, P.ironLight);
    c.vline(lx + 2, 13, 14, P.ironMid);
  }

  // Wooden slatted backrest
  c.fillRect(8, 8, 32, 9, P.outline);
  c.fillRect(9, 9, 30, 3, P.woodLight);
  c.hline(9, 9, 30, P.woodHighlight);
  c.hline(9, 12, 30, P.woodDark);
  c.fillRect(9, 13, 30, 3, P.woodMid);
  c.hline(9, 13, 30, P.woodLight);

  // Wooden seat bench slats
  c.fillRect(6, 18, 36, 7, P.outline);
  c.fillRect(7, 19, 34, 2, P.woodHighlight);
  c.fillRect(7, 21, 34, 2, P.woodLight);
  c.hline(7, 23, 34, P.woodDark);
  c.hline(7, 24, 34, P.woodMid);

  // Front iron support legs + armrests curving over bench ends
  for (const ax of [5, 39]) {
    c.fillRect(ax, 15, 4, 12, P.outline);
    c.vline(ax + 1, 16, 10, P.ironLight);
    c.hline(ax, 15, 4, P.ironLight);
    // Curved armrest cap
    c.set(ax + 1, 14, P.outline);
    c.set(ax + 2, 14, P.outline);
  }

  return c;
}

function buildVoiceTable() {
  // 48x32 cozy round plaza voice table with 2 chairs, coffee mugs & teal mic emblem
  const c = new PixelCanvas(48, 32);

  // Subtle teal aura ring on ground under voice table
  c.fillEllipse(24, 26, 21, 5, P.tealLight, 70);
  c.fillEllipse(24, 27, 16, 3.5, P.shadow, 105);

  // Left wooden chair
  c.fillRect(5, 13, 9, 14, P.outline);
  c.fillRect(6, 14, 7, 4, P.woodLight);
  c.hline(6, 14, 7, P.woodHighlight);
  c.fillRect(6, 19, 7, 3, P.woodMid);
  c.clearPixel(7, 23);
  c.clearPixel(8, 23);
  c.clearPixel(9, 23);
  c.clearPixel(10, 23);
  c.clearPixel(11, 23);
  c.clearPixel(7, 24);
  c.clearPixel(8, 24);
  c.clearPixel(9, 24);
  c.clearPixel(10, 24);
  c.clearPixel(11, 24);
  c.clearPixel(7, 25);
  c.clearPixel(8, 25);
  c.clearPixel(9, 25);
  c.clearPixel(10, 25);
  c.clearPixel(11, 25);
  c.clearPixel(7, 26);
  c.clearPixel(8, 26);
  c.clearPixel(9, 26);
  c.clearPixel(10, 26);
  c.clearPixel(11, 26);

  // Right wooden chair
  c.fillRect(34, 13, 9, 14, P.outline);
  c.fillRect(35, 14, 7, 4, P.woodLight);
  c.hline(35, 14, 7, P.woodHighlight);
  c.fillRect(35, 19, 7, 3, P.woodMid);
  c.clearPixel(36, 23);
  c.clearPixel(37, 23);
  c.clearPixel(38, 23);
  c.clearPixel(39, 23);
  c.clearPixel(40, 23);
  c.clearPixel(36, 24);
  c.clearPixel(37, 24);
  c.clearPixel(38, 24);
  c.clearPixel(39, 24);
  c.clearPixel(40, 24);
  c.clearPixel(36, 25);
  c.clearPixel(37, 25);
  c.clearPixel(38, 25);
  c.clearPixel(39, 25);
  c.clearPixel(40, 25);
  c.clearPixel(36, 26);
  c.clearPixel(37, 26);
  c.clearPixel(38, 26);
  c.clearPixel(39, 26);
  c.clearPixel(40, 26);

  // Iron pedestal table leg
  c.fillRect(22, 19, 4, 9, P.outline);
  c.vline(23, 20, 7, P.ironLight);
  c.hline(19, 27, 10, P.outline);
  c.hline(20, 26, 8, P.ironMid);

  // Round warm wooden tabletop
  const top = new PixelCanvas(48, 32);
  top.fillEllipse(24, 16, 11, 6, P.woodDark);
  top.fillEllipse(24, 14, 11, 6, P.woodLight);
  top.fillEllipse(23, 13, 8, 4, P.woodHighlight);
  top.addOutline(P.outline, 200);
  c.blit(top, 0, 0);

  // Tiny coffee mugs on left & right of tabletop
  c.fillRect(16, 12, 3, 3, '#f8fafc');
  c.set(17, 12, '#6f4e37');
  c.fillRect(29, 13, 3, 3, '#f8fafc');
  c.set(30, 13, '#6f4e37');

  // Discrete teal microphone badge floating above table center
  c.fillRect(19, 0, 10, 11, P.outline);
  c.fillRect(20, 1, 8, 9, P.tealMain);
  c.hline(20, 1, 8, P.tealHighlight);
  // Crisp white pixel mic capsule (y=2..5) + cradle bar (y=7) + stand (y=8)
  c.fillRect(23, 2, 2, 4, '#ffffff');
  c.set(21, 5, '#e0f2fe');
  c.set(26, 5, '#e0f2fe');
  c.set(22, 6, '#e0f2fe');
  c.set(25, 6, '#e0f2fe');
  c.hline(22, 7, 4, '#ffffff');
  c.fillRect(23, 8, 2, 1, '#ffffff');

  return c;
}

function buildRequestBoard() {
  // 48x48 wooden community bulletin board with pitched roof & colorful post-its
  const c = new PixelCanvas(48, 48);

  // Soft ground shadow
  c.fillEllipse(24, 45, 19, 3, P.shadow, 105);

  // Sturdy wooden legs
  for (const lx of [8, 36]) {
    c.fillRect(lx, 32, 4, 13, P.outline);
    c.vline(lx + 1, 33, 11, P.woodLight);
    c.vline(lx + 2, 33, 11, P.woodDark);
  }

  // Corkboard wooden frame body
  c.fillRect(4, 11, 40, 24, P.outline);
  c.fillRect(5, 12, 38, 22, P.woodMid);
  c.hline(5, 12, 38, P.woodHighlight);
  // Cork interior
  c.fillRect(8, 15, 32, 16, '#d6b081');
  c.strokeRect(8, 15, 32, 16, '#9c754b');
  for (let y = 16; y < 30; y += 1) {
    for (let x = 9; x < 39; x += 1) {
      const n = hash2d(x, y, 941);
      if (n < 0.14) c.set(x, y, '#c49d6e');
      else if (n > 0.88) c.set(x, y, '#e3c398');
    }
  }

  // Colorful pinned community request post-its ("Estou procurando...")
  const notes = [
    [10, 17, 7, 6, '#fef08a', '#eab308', '#ef4444'],
    [19, 16, 8, 6, '#bae6fd', '#38bdf8', '#2563eb'],
    [29, 18, 8, 6, '#bbf7d0', '#22c55e', '#16a34a'],
    [12, 24, 9, 5, '#fecaca', '#f87171', '#dc2626'],
    [24, 24, 10, 5, '#fde68a', '#f59e0b', '#9333ea'],
  ];
  for (const [nx, ny, nw, nh, bg, edge, pin] of notes) {
    c.fillRect(nx + 1, ny + 1, nw, nh, P.shadow, 55);
    c.fillRect(nx, ny, nw, nh, bg);
    c.hline(nx, ny + nh - 1, nw, edge);
    c.set(nx + Math.floor(nw / 2), ny + 1, pin);
    c.hline(nx + 1, ny + 3, nw - 2, '#64748b');
  }

  // Charming pitched teal-shingle canopy roof on top
  c.fillRect(2, 4, 44, 9, P.outline);
  c.fillRect(3, 5, 42, 7, P.tealMain);
  c.hline(3, 5, 42, P.tealHighlight);
  c.fillRect(3, 7, 42, 2, P.tealLight);
  c.hline(3, 10, 42, P.tealDark);
  // Roof peak ridge
  c.fillRect(6, 2, 36, 3, P.outline);
  c.hline(7, 3, 34, P.tealHighlight);
  c.hline(7, 4, 34, P.tealLight);

  return c;
}

function buildEventsBoard() {
  // 48x48 wooden events board with pitched roof, calendar poster, star & clock
  const c = new PixelCanvas(48, 48);

  // Soft ground shadow
  c.fillEllipse(24, 45, 19, 3, P.shadow, 105);

  // Wooden support legs
  for (const lx of [8, 36]) {
    c.fillRect(lx, 32, 4, 13, P.outline);
    c.vline(lx + 1, 33, 11, P.woodLight);
    c.vline(lx + 2, 33, 11, P.woodDark);
  }

  // Wooden frame body
  c.fillRect(4, 11, 40, 24, P.outline);
  c.fillRect(5, 12, 38, 22, P.woodMid);
  c.hline(5, 12, 38, P.woodHighlight);
  // Deep slate noticeboard backing
  c.fillRect(8, 15, 32, 16, '#2b3347');
  c.strokeRect(8, 15, 32, 16, '#1e2433');

  // Crisp calendar poster on left
  c.fillRect(10, 17, 16, 12, '#f8fafc');
  c.fillRect(10, 17, 16, 4, '#ef4444');
  // Calendar rings
  c.set(13, 16, '#e2e8f0');
  c.set(22, 16, '#e2e8f0');
  // Calendar day grid dots
  for (const gy of [23, 26]) {
    for (const gx of [12, 15, 18, 21]) {
      c.fillRect(gx, gy, 2, 2, '#94a3b8');
    }
  }
  // Highlighted event day (amber star)
  c.fillRect(18, 23, 2, 2, '#f59e0b');

  // Mini analog clock emblem on top right
  c.fillEllipse(33, 20, 4, 4, '#e2e8f0');
  c.fillEllipse(33, 20, 3, 3, '#ffffff');
  c.set(33, 20, '#1e293b');
  c.set(33, 18, '#ef4444');
  c.set(35, 20, '#1e293b');

  // Gold event star badge bottom right
  c.set(33, 26, '#facc15');
  c.fillRect(32, 27, 3, 2, '#facc15');
  c.set(33, 29, '#eab308');
  c.set(31, 27, '#fef08a');
  c.set(35, 27, '#fef08a');

  // Pitched warm terracotta canopy roof (visually distinct from request_board!)
  c.fillRect(2, 4, 44, 9, P.outline);
  c.fillRect(3, 5, 42, 7, P.brickBase);
  c.hline(3, 5, 42, P.brickWarm);
  c.fillRect(3, 7, 42, 2, P.brickLight);
  c.hline(3, 10, 42, P.brickDark);
  // Roof peak ridge
  c.fillRect(6, 2, 36, 3, P.outline);
  c.hline(7, 3, 34, P.brickWarm);
  c.hline(7, 4, 34, P.brickLight);

  return c;
}

// ---------------------------------------------------------------------------
// 6. Phase 4 Corporate Metropolis Props
// ---------------------------------------------------------------------------

function drawCurtainGlassPanel(canvas, x, y, w, h, darkMode = false) {
  const deep = darkMode ? '#1e354d' : '#2d4a6e';
  const mid = darkMode ? '#2f5375' : '#4d7aa8';
  const light = darkMode ? '#528cb8' : '#8ec5f0';
  const shine = darkMode ? '#a8dcf7' : '#d8f0ff';

  canvas.fillRect(x, y, w, h, P.outline);
  canvas.fillRect(x + 1, y + 1, w - 2, h - 2, mid);
  // Subtle sky reflection gradient (darker at top overhang, lighter lower middle)
  canvas.fillRect(x + 1, y + 1, w - 2, Math.max(2, Math.floor(h * 0.28)), deep);
  canvas.hline(x + 1, y + h - 2, w - 2, deep);

  // Diagonal mirrored sky sheen streaks
  for (let i = 0; i < w + h; i += 1) {
    const sx = x + 1 + i;
    const sy = y + h - 2 - i;
    if (sx < x + w - 1 && sy >= y + 1) {
      canvas.set(sx, sy, light);
      if (sx + 1 < x + w - 1) canvas.set(sx + 1, sy, shine);
    }
    const sx2 = x + 5 + i;
    if (sx2 < x + w - 1 && sy >= y + 1 && i < h - 3) {
      canvas.set(sx2, sy, light, 180);
    }
  }

  // Thin vertical steel mullions every ~10px
  for (let mx = x + 10; mx < x + w - 2; mx += 10) {
    canvas.vline(mx, y + 1, h - 2, darkMode ? '#182838' : '#2a3d57');
    canvas.vline(mx + 1, y + 1, h - 2, light, 90);
  }
}

function buildCorporateTower() {
  // 112x128 (7x8 tiles) modern 3-story mirrored glass SaaS building for lot facades
  const c = new PixelCanvas(112, 128);

  // Ground drop shadow
  c.fillRect(2, 125, 108, 3, P.shadow, 100);

  // Outer silhouette
  c.fillRect(1, 1, 110, 125, P.outline);

  // --- Modern Metallic Rooftop (y = 2..32) ---
  c.fillRect(2, 2, 108, 30, '#8f99aa');
  c.hline(2, 2, 108, '#cbd5e1');
  c.hline(2, 3, 108, '#b0bac9');
  c.vline(2, 2, 30, '#b0bac9');
  c.vline(109, 2, 30, '#647082');

  // Recessed slate roof deck
  c.fillRect(6, 6, 100, 21, '#5d6778');
  c.strokeRect(6, 6, 100, 21, P.outline);
  for (let y = 7; y < 26; y += 1) {
    for (let x = 7; x < 105; x += 1) {
      const n = hash2d(x, y, 1103);
      if (n < 0.12) c.set(x, y, '#4e5666');
      else if (n > 0.88) c.set(x, y, '#707b8f');
    }
  }
  c.vline(39, 7, 19, '#495160', 120);
  c.vline(73, 7, 19, '#495160', 120);

  // Roof access hatch (left)
  c.fillRect(11, 9, 18, 13, P.outline);
  c.fillRect(12, 10, 16, 11, '#94a3b8');
  c.fillRect(12, 10, 16, 3, '#cbd5e1');
  c.fillRect(14, 15, 5, 4, '#334155');
  c.fillRect(12, 22, 16, 2, P.shadow, 80);

  // Dual rooftop HVAC units (right)
  for (const hx of [76, 91]) {
    c.fillRect(hx, 9, 12, 11, P.outline);
    c.fillRect(hx + 1, 10, 10, 9, '#a9b4c4');
    c.fillRect(hx + 1, 10, 10, 3, '#dce3ed');
    c.fillEllipse(hx + 6, 15, 2.5, 2.5, '#2b3342');
    c.set(hx + 6, 15, '#cbd5e1');
    c.fillRect(hx + 1, 20, 11, 2, P.shadow, 85);
  }

  // Sleek front metallic fascia & subtle cyan-blue architectural strip
  c.hline(2, 32, 108, P.outline);
  c.fillRect(2, 33, 108, 3, '#cbd5e1');
  c.fillRect(2, 36, 108, 2, '#38bdf8');
  c.hline(2, 36, 108, '#7dd3fc');
  c.fillRect(2, 38, 108, 2, '#475569');
  c.hline(2, 40, 108, P.outline);

  // --- 3 Corporate Curtain-Wall Stories (y = 41..97) ---
  // Light architectural concrete body & piers
  c.fillRect(2, 41, 108, 84, '#cbd5e1');
  c.vline(2, 41, 84, '#e2e8f0');
  c.vline(3, 41, 84, '#f1f5f9');
  c.vline(108, 41, 84, '#94a3b8');
  c.vline(109, 41, 84, '#64748b');

  // Story floor bands (y = 43..59, 63..79, 83..97)
  const floorYs = [43, 62, 81];
  for (let f = 0; f < floorYs.length; f += 1) {
    const fy = floorYs[f];
    const fh = 15;
    // Left, center, and right wide mirrored glass bays
    drawCurtainGlassPanel(c, 7, fy, 29, fh, false);
    drawCurtainGlassPanel(c, 41, fy, 30, fh, false);
    drawCurtainGlassPanel(c, 76, fy, 29, fh, false);

    // Subtle interior office desk glow on middle story
    if (f === 1) {
      c.fillRect(10, fy + 10, 6, 3, '#fde68a', 110);
      c.fillRect(52, fy + 10, 8, 3, '#bae6fd', 120);
      c.fillRect(88, fy + 10, 6, 3, '#fde68a', 110);
    }

    // Concrete horizontal spandrel shadow line below each floor
    c.hline(5, fy + fh, 102, '#e2e8f0');
    c.hline(5, fy + fh + 1, 102, '#94a3b8');
  }

  // Sleek lobby overhang canopy (y = 97..101)
  c.hline(2, 97, 108, P.outline);
  c.fillRect(2, 98, 108, 2, '#64748b');
  c.hline(2, 98, 108, '#94a3b8');
  c.hline(2, 100, 108, P.outline);
  c.hline(2, 101, 108, P.shadow, 105);

  // --- Ground Floor Modern Lobby (y = 101..125) ---
  c.fillRect(2, 101, 108, 24, '#e2e8f0');
  c.fillRect(2, 101, 108, 2, '#94a3b8');
  c.vline(108, 101, 24, '#94a3b8');

  // Left & right floor-to-ceiling glowing lobby glass windows
  for (const [wx, ww] of [
    [7, 30],
    [75, 30],
  ]) {
    c.fillRect(wx, 104, ww, 19, P.outline);
    c.fillRect(wx + 1, 105, ww - 2, 17, '#3b5878');
    // Warm modern lobby glow
    c.fillRect(wx + 2, 109, ww - 4, 12, '#6895bd');
    c.fillRect(wx + 2, 115, ww - 4, 6, '#fde68a', 120);
    // Tiny lobby plant & monitor silhouettes
    c.fillRect(wx + 4, 115, 4, 5, '#2b4a36');
    c.fillRect(wx + 14, 112, 8, 5, '#1e293b');
    c.fillRect(wx + 15, 113, 6, 3, '#7dd3fc');
    // Diagonal lobby glass shine
    for (let i = 0; i < 12; i += 1) {
      c.set(wx + 5 + i, 118 - i, '#d8f0ff', 175);
      c.set(wx + 7 + i, 118 - i, '#ffffff', 165);
    }
  }

  // Center entrance recess (aligns with glass_door.png at x=40..72)
  c.fillRect(40, 103, 32, 22, P.outline);
  c.fillRect(41, 104, 30, 21, '#64748b');
  c.fillRect(43, 106, 26, 19, '#d49548');

  // Dark granite ground kickplate
  c.fillRect(2, 123, 108, 3, '#475569');
  c.hline(2, 123, 108, '#94a3b8');
  c.hline(2, 125, 108, P.outline);

  return c;
}

function buildCorporateTowerTall() {
  // 128x160 (8x10 tiles) imposing boulevard corporate skyscraper landmark
  const c = new PixelCanvas(128, 160);

  // Wide soft ground shadow at base
  c.fillEllipse(64, 155, 58, 4.5, P.shadow, 115);

  // --- Telecom Antennas & Aviation Beacons (y = 2..18) ---
  c.fillRect(28, 4, 3, 16, P.outline);
  c.vline(29, 5, 14, '#cbd5e1');
  c.fillRect(27, 2, 5, 3, P.outline);
  c.fillRect(28, 3, 3, 1, '#ef4444'); // red beacon light

  c.fillRect(97, 8, 2, 12, P.outline);
  c.set(97, 7, '#ef4444');
  c.set(98, 7, '#fca5a5');

  // Satellite dish on right crown
  c.fillRect(79, 14, 10, 6, P.outline);
  c.fillRect(80, 15, 8, 4, '#cbd5e1');
  c.hline(80, 15, 8, '#f1f5f9');

  // --- Stepped Architectural Crown & Helipad Roof (y = 18..42) ---
  c.fillRect(10, 18, 108, 22, P.outline);
  c.fillRect(11, 19, 106, 20, '#3e4c61');
  c.hline(11, 19, 106, '#8496ad');
  c.fillRect(14, 21, 100, 13, '#4f5e73');
  // Subtle helipad marking circle + H
  c.fillEllipse(56, 27, 13, 5, '#3b4759');
  c.fillEllipse(56, 27, 11, 4, '#4f5e73');
  c.vline(53, 25, 5, '#facc15');
  c.vline(59, 25, 5, '#facc15');
  c.hline(53, 27, 7, '#facc15');

  // Cyan/teal signature crown accent stripe
  c.fillRect(8, 38, 112, 6, P.outline);
  c.fillRect(9, 39, 110, 2, '#64748b');
  c.fillRect(9, 41, 110, 2, '#0ea5e9');
  c.hline(9, 41, 110, '#7dd3fc');

  // --- Main Skyscraper Shaft (y = 44..128, 5 glass curtain stories) ---
  c.fillRect(8, 44, 112, 111, P.outline);
  c.fillRect(9, 45, 110, 109, '#2b394f');
  // Chamfered sleek light steel corner pillars
  c.fillRect(9, 45, 5, 109, '#64748b');
  c.vline(9, 45, 109, '#cbd5e1');
  c.vline(10, 45, 109, '#94a3b8');
  c.fillRect(114, 45, 5, 109, '#475569');
  c.vline(118, 45, 109, '#1e293b');

  // Vertical glowing cyan architectural rib in center
  c.fillRect(62, 45, 4, 79, '#334155');
  c.vline(63, 45, 79, '#38bdf8');
  c.vline(64, 45, 79, '#7dd3fc');

  // 5 mirrored dark-cyan curtain wall stories
  const stories = [47, 63, 79, 95, 111];
  for (let s = 0; s < stories.length; s += 1) {
    const sy = stories[s];
    drawCurtainGlassPanel(c, 16, sy, 44, 13, true);
    drawCurtainGlassPanel(c, 68, sy, 44, 13, true);

    // Subtle lit interior executive windows
    if (s % 2 === 0) {
      c.fillRect(22, sy + 7, 7, 3, '#fde68a', 140);
      c.fillRect(82, sy + 7, 9, 3, '#a5f3fc', 135);
    } else {
      c.fillRect(42, sy + 7, 8, 3, '#bae6fd', 135);
      c.fillRect(98, sy + 7, 7, 3, '#fde68a', 120);
    }

    // Horizontal aluminum spandrel band
    c.hline(14, sy + 13, 100, '#64748b');
    c.hline(14, sy + 14, 100, '#1e293b');
  }

  // --- Grand Illuminated Ground-Floor Lobby (y = 126..155) ---
  c.fillRect(6, 125, 116, 4, P.outline);
  c.fillRect(7, 126, 114, 2, '#94a3b8');
  c.hline(7, 126, 114, '#e2e8f0');
  c.hline(7, 129, 114, P.shadow, 110);

  // Warm marble base & tall lobby glass bays
  c.fillRect(9, 129, 110, 25, '#475569');
  // Left & right grand glowing lobby panes
  for (const [lx, lw] of [
    [14, 31],
    [83, 31],
  ]) {
    c.fillRect(lx, 131, lw, 21, P.outline);
    c.fillRect(lx + 1, 132, lw - 2, 19, '#2e4a69');
    c.fillRect(lx + 2, 138, lw - 4, 12, '#fde68a', 135);
    c.fillRect(lx + 2, 145, lw - 4, 5, '#fef3c7', 165);
    for (let i = 0; i < 12; i += 1) {
      c.set(lx + 4 + i, 148 - i, '#d8f0ff', 170);
    }
  }

  // Center grand double glass revolving entrance
  c.fillRect(48, 130, 32, 24, P.outline);
  c.fillRect(49, 131, 30, 23, '#94a3b8');
  c.fillRect(51, 133, 26, 20, '#fef08a');
  c.fillRect(51, 133, 26, 6, '#f59e0b', 110);
  c.vline(63, 133, 20, P.outline);
  c.vline(64, 133, 20, P.outline);
  // Subtle brass vertical handles
  c.vline(61, 141, 5, '#92400e');
  c.vline(66, 141, 5, '#92400e');

  // Tiny manicured corporate planters flanking entrance
  for (const px of [41, 80]) {
    c.fillRect(px, 148, 7, 6, P.outline);
    c.fillRect(px + 1, 149, 5, 4, '#64748b');
    c.fillEllipse(px + 3, 146, 3.5, 2.5, P.treeDark);
    c.fillEllipse(px + 3, 145, 2.5, 2, P.treeLight);
    c.set(px + 2, 144, P.treeTip);
  }

  // Granite ground plinth
  c.fillRect(8, 153, 112, 3, P.outline);
  c.hline(9, 154, 110, '#94a3b8');

  return c;
}

function buildExpansionBarrier() {
  // 48x32 striped orange/white construction sawhorse + 2 flanking traffic cones
  const c = new PixelCanvas(48, 32);

  // Soft ground shadows
  c.fillEllipse(24, 28, 16, 2.5, P.shadow, 100);
  c.fillEllipse(6, 29, 4.5, 1.8, P.shadow, 100);
  c.fillEllipse(42, 29, 4.5, 1.8, P.shadow, 100);

  // Dark steel A-frame legs
  for (const lx of [12, 32]) {
    c.fillRect(lx, 12, 4, 17, P.outline);
    c.vline(lx + 1, 13, 15, '#64748b');
    c.vline(lx + 2, 13, 15, '#334155');
  }
  // Cross brace bar
  c.fillRect(15, 24, 18, 2, '#334155');

  // Helper to draw striped orange/white hazard plank
  const drawHazardRail = (rx, ry, rw, rh) => {
    c.fillRect(rx, ry, rw, rh, P.outline);
    for (let y = ry + 1; y < ry + rh - 1; y += 1) {
      for (let x = rx + 1; x < rx + rw - 1; x += 1) {
        const stripe = Math.floor((x - rx + (y - ry)) / 5) % 2 === 0;
        if (stripe) {
          c.set(x, y, y === ry + 1 ? '#fb923c' : '#f97316');
        } else {
          c.set(x, y, y === ry + 1 ? '#ffffff' : '#e2e8f0');
        }
      }
    }
  };

  drawHazardRail(8, 6, 32, 8);
  drawHazardRail(10, 17, 28, 6);

  // Tiny glowing amber warning beacons on top of barricade
  for (const bx of [11, 34]) {
    c.fillRect(bx, 3, 4, 4, P.outline);
    c.fillRect(bx + 1, 4, 2, 2, '#facc15');
    c.set(bx + 1, 4, '#fef9c3');
  }

  // Flanking pixel traffic cones (solid connected pyramid silhouette)
  for (const cx of [2, 39]) {
    // Dark rubber base
    c.fillRect(cx, 27, 7, 3, P.outline);
    c.hline(cx + 1, 28, 5, '#475569');
    // Lower cone outline + orange fill
    c.fillRect(cx + 1, 22, 5, 5, P.outline);
    c.fillRect(cx + 2, 23, 3, 4, '#f97316');
    c.hline(cx + 2, 24, 3, '#ffffff');
    // Upper cone taper connected cleanly to lower body
    c.fillRect(cx + 2, 18, 3, 5, P.outline);
    c.vline(cx + 3, 19, 4, '#f97316');
    c.set(cx + 3, 21, '#f8fafc');
    // Blend inner white stripe seam into cone body
    c.set(cx + 2, 22, '#f97316');
    c.set(cx + 4, 22, '#f97316');
    c.set(cx + 3, 22, '#f8fafc');
    c.set(cx + 3, 23, '#fb923c');
    c.set(cx + 3, 25, '#fb923c');
  }

  return c;
}

function buildBillboardTower() {
  // 80x48 large corporate rooftop/boulevard billboard with dual steel truss & floodlights
  const c = new PixelCanvas(80, 48);

  // Dual heavy steel truss support legs (y = 33..46)
  for (const lx of [14, 60]) {
    c.fillRect(lx, 33, 6, 13, P.outline);
    c.fillRect(lx + 1, 34, 4, 11, '#64748b');
    c.vline(lx + 1, 34, 11, '#94a3b8');
    c.vline(lx + 4, 34, 11, '#334155');
    // Anchored steel base plate
    c.fillRect(lx - 2, 44, 10, 3, P.outline);
    c.hline(lx - 1, 45, 8, '#cbd5e1');
  }
  // Horizontal steel truss crossbars
  c.fillRect(20, 37, 40, 2, P.outline);
  c.hline(20, 38, 40, '#64748b');
  c.fillRect(20, 41, 40, 2, P.outline);
  // Subtle truss diagonal struts
  for (let i = 0; i < 6; i += 1) {
    c.set(22 + i, 37 + Math.floor(i / 2), '#475569');
    c.set(57 - i, 37 + Math.floor(i / 2), '#475569');
  }

  // Top floodlight bar with 3 warm downward lamps (y = 1..6)
  c.hline(12, 2, 56, P.outline);
  c.hline(12, 3, 56, '#94a3b8');
  for (const fx of [18, 38, 58]) {
    c.fillRect(fx - 1, 1, 5, 4, P.outline);
    c.fillRect(fx, 2, 3, 2, '#fef08a');
    c.set(fx + 1, 3, '#ffffff');
    // Soft light cone hitting upper frame edge
    c.fillRect(fx - 2, 5, 7, 2, '#fef08a', 55);
  }

  // Outer sleek dark corporate bezel (y = 5..35)
  c.fillRect(2, 5, 76, 30, P.outline);
  c.fillRect(3, 6, 74, 28, '#475569');
  c.hline(3, 6, 74, '#94a3b8');
  c.hline(3, 33, 74, '#1e293b');

  // Luminous dark-navy SaaS display canvas
  c.fillRect(6, 9, 68, 22, '#0f172a');
  c.fillRect(7, 10, 66, 20, '#172554');
  // Subtle top glow wash from spotlights
  c.fillRect(7, 10, 66, 5, '#1e3a8a', 140);
  c.hline(7, 10, 66, '#3b82f6', 100);

  // Left glowing geometric SaaS diamond emblem
  c.fillRect(11, 14, 9, 9, '#0ea5e9');
  c.strokeRect(11, 14, 9, 9, '#7dd3fc');
  c.fillRect(13, 16, 5, 5, '#e0f2fe');
  c.set(15, 18, '#0284c7');

  // Crisp corporate headline, subline & glowing CTA pill
  c.fillRect(24, 13, 24, 3, '#f8fafc');
  c.fillRect(24, 18, 18, 2, '#93c5fd');
  c.fillRect(24, 23, 15, 4, '#2563eb');
  c.hline(25, 24, 13, '#60a5fa');

  // Right luminous analytics card with rising bars + sparkline
  c.fillRect(52, 12, 18, 16, '#0f172a');
  c.strokeRect(52, 12, 18, 16, '#38bdf8');
  const bars = [
    [54, 4, '#38bdf8'],
    [58, 7, '#60a5fa'],
    [62, 10, '#34d399'],
    [66, 12, '#f472b6'],
  ];
  for (const [bx, bh, col] of bars) {
    c.fillRect(bx, 26 - bh, 2, bh, col);
  }
  c.set(55, 20, '#e0f2fe');
  c.set(59, 17, '#e0f2fe');
  c.set(63, 14, '#bbf7d0');
  c.set(67, 13, '#fbcfe8');

  return c;
}

// ---------------------------------------------------------------------------
// 7. Avatar Spritesheets (64x128: 4 cols x 4 rows of 16x32 frames, 6 skins)
// Row 0 = down, Row 1 = up, Row 2 = left, Row 3 = right
// Cols: 0 = idle, 1 = walkA, 2 = idle, 3 = walkB
// ---------------------------------------------------------------------------

const AVATAR_SKIN_PALETTES = {
  indigo: {
    hairDark: P.hairDark,
    hairMid: P.hairMid,
    hairLight: P.hairLight,
    hoodieDark: P.hoodieDark,
    hoodieMid: P.hoodieMid,
    hoodieLight: P.hoodieLight,
    cord: '#e0e7ff',
  },
  emerald: {
    hairDark: '#17151c',
    hairMid: '#292630',
    hairLight: '#423e4d',
    hoodieDark: '#047857',
    hoodieMid: '#10b981',
    hoodieLight: '#34d399',
    cord: '#d1fae5',
  },
  coral: {
    hairDark: '#6e4326',
    hairMid: '#9a633e',
    hairLight: '#bd8056',
    hoodieDark: '#c2410c',
    hoodieMid: '#f97316',
    hoodieLight: '#fb923c',
    cord: '#ffedd5',
  },
  amber: {
    hairDark: '#14161c',
    hairMid: '#232732',
    hairLight: '#3c4252',
    hoodieDark: '#a16207',
    hoodieMid: '#eab308',
    hoodieLight: '#facc15',
    cord: '#fef9c3',
  },
  sky: {
    hairDark: '#7d3017',
    hairMid: '#b84b27',
    hairLight: '#d9683b',
    hoodieDark: '#0369a1',
    hoodieMid: '#0ea5e9',
    hoodieLight: '#38bdf8',
    cord: '#e0f2fe',
  },
  plum: {
    hairDark: '#a67e2a',
    hairMid: '#d9ad48',
    hairLight: '#f2cd6d',
    hoodieDark: '#6b21a8',
    hoodieMid: '#9333ea',
    hoodieLight: '#a855f7',
    cord: '#f3e8ff',
  },
};

function drawAvatarFrame(direction, col, skin = AVATAR_SKIN_PALETTES.indigo) {
  const f = new PixelCanvas(16, 32);

  // Walk cycle bob & leg offset
  const isStepA = col === 1;
  const isStepB = col === 3;
  const bob = isStepA || isStepB ? -1 : 0;

  // Ground shadow right at bottom edge (origin 0.5, 1)
  f.fillEllipse(8, 30, 5, 1.8, P.shadow, 115);

  const sprite = new PixelCanvas(16, 32);

  // --- Feet & Legs (y = 24..29) ---
  const leftLegY = 25 + (isStepA ? -1 : isStepB ? 1 : 0);
  const rightLegY = 25 + (isStepB ? -1 : isStepA ? 1 : 0);

  if (direction === 'down' || direction === 'up') {
    // Left leg
    sprite.fillRect(5, 23, 3, Math.max(2, leftLegY - 21), P.pantsMid);
    sprite.fillRect(5, Math.min(28, leftLegY + 2), 3, 2, '#dde3ec');
    sprite.hline(5, Math.min(29, leftLegY + 3), 3, '#3b4254');

    // Right leg
    sprite.fillRect(8, 23, 3, Math.max(2, rightLegY - 21), P.pantsDark);
    sprite.fillRect(8, Math.min(28, rightLegY + 2), 3, 2, '#cfd6e2');
    sprite.hline(8, Math.min(29, rightLegY + 3), 3, '#3b4254');
  } else {
    // Side stride (left / right)
    const swing = isStepA ? -1 : isStepB ? 1 : 0;
    const backX = 6 - swing;
    const frontX = 7 + swing;
    const backDrop = isStepA ? 0 : isStepB ? 1 : 0;
    const frontDrop = isStepA ? 1 : isStepB ? 0 : 0;
    sprite.fillRect(backX, 23, 3, 4 + backDrop, P.pantsDark);
    sprite.fillRect(backX, 26 + backDrop, 3, 2, '#c5cdd9');
    sprite.fillRect(frontX, 23, 3, 4 + frontDrop, P.pantsMid);
    sprite.fillRect(frontX, 27 + frontDrop, 3, 2, '#e2e8f0');
  }

  // --- Hoodie Torso (y = 16..23 + bob) ---
  const ty = 16 + bob;
  if (direction === 'down' || direction === 'up') {
    sprite.fillRect(4, ty, 8, 8, skin.hoodieMid);
    sprite.hline(5, ty, 6, skin.hoodieLight);
    sprite.vline(11, ty + 1, 6, skin.hoodieDark);
    sprite.hline(4, ty + 7, 8, skin.hoodieDark);
    // Arms with gentle swing
    const lArmY = ty + 1 + (isStepB ? -1 : isStepA ? 1 : 0);
    const rArmY = ty + 1 + (isStepA ? -1 : isStepB ? 1 : 0);
    sprite.fillRect(3, lArmY, 2, 5, skin.hoodieLight);
    sprite.set(3, lArmY + 5, P.skinLight);
    sprite.fillRect(11, rArmY, 2, 5, skin.hoodieDark);
    sprite.set(12, rArmY + 5, P.skinMid);

    if (direction === 'down') {
      // Hoodie drawstrings & front pocket
      sprite.vline(7, ty + 1, 3, skin.cord);
      sprite.vline(9, ty + 1, 3, skin.cord);
      sprite.hline(6, ty + 5, 4, skin.hoodieDark);
    } else {
      // Hood resting on back
      sprite.fillRect(5, ty, 6, 3, skin.hoodieDark);
      sprite.hline(6, ty + 1, 4, skin.hoodieMid);
    }
  } else {
    // Side torso
    sprite.fillRect(5, ty, 6, 8, skin.hoodieMid);
    sprite.vline(direction === 'left' ? 5 : 10, ty, 7, skin.hoodieLight);
    sprite.vline(direction === 'left' ? 10 : 5, ty, 7, skin.hoodieDark);
    // Swinging side arm
    const armOffset = isStepA ? 1 : isStepB ? -1 : 0;
    const armX = 7 + armOffset;
    sprite.fillRect(armX, ty + 2, 2, 5, skin.hoodieLight);
    sprite.set(armX, ty + 7, P.skinLight);
  }

  // --- Chibi Head (y = 5..15 + bob) ---
  const hy = 5 + bob;
  // Base head silhouette
  sprite.fillRect(4, hy, 8, 11, P.skinLight);
  sprite.fillRect(3, hy + 2, 10, 8, P.skinLight);
  // Warm chin/jaw shading
  sprite.hline(4, hy + 10, 8, P.skinMid);

  if (direction === 'down') {
    // Hair crown + side bangs
    sprite.fillRect(4, hy, 8, 4, skin.hairMid);
    sprite.fillRect(3, hy + 1, 10, 4, skin.hairMid);
    sprite.hline(5, hy + 1, 6, skin.hairLight);
    sprite.set(3, hy + 5, skin.hairDark);
    sprite.set(12, hy + 5, skin.hairDark);
    sprite.set(5, hy + 4, skin.hairDark);
    sprite.set(10, hy + 4, skin.hairDark);
    // Cute expressive chibi eyes
    sprite.fillRect(5, hy + 6, 2, 2, '#1e2230');
    sprite.set(5, hy + 6, '#ffffff');
    sprite.fillRect(9, hy + 6, 2, 2, '#1e2230');
    sprite.set(9, hy + 6, '#ffffff');
    // Rosy cheek pixels
    sprite.set(4, hy + 8, '#f2a799');
    sprite.set(11, hy + 8, '#f2a799');
  } else if (direction === 'up') {
    // Full back of hair with highlight arc
    sprite.fillRect(4, hy, 8, 10, skin.hairMid);
    sprite.fillRect(3, hy + 2, 10, 8, skin.hairMid);
    sprite.hline(5, hy + 1, 6, skin.hairLight);
    sprite.hline(4, hy + 2, 3, skin.hairLight);
    sprite.hline(4, hy + 9, 8, skin.hairDark);
    sprite.hline(5, hy + 10, 6, P.skinShade);
  } else if (direction === 'left') {
    // Side hair (back on right, bangs on left)
    sprite.fillRect(4, hy, 8, 4, skin.hairMid);
    sprite.fillRect(7, hy + 2, 6, 7, skin.hairMid);
    sprite.fillRect(9, hy + 4, 4, 6, skin.hairDark);
    sprite.hline(5, hy + 1, 5, skin.hairLight);
    sprite.set(4, hy + 4, skin.hairMid);
    // Side eye facing left
    sprite.fillRect(5, hy + 6, 2, 2, '#1e2230');
    sprite.set(5, hy + 6, '#ffffff');
    sprite.set(4, hy + 8, '#f2a799');
  } else {
    // Side hair facing right (mirrored)
    sprite.fillRect(4, hy, 8, 4, skin.hairMid);
    sprite.fillRect(3, hy + 2, 6, 7, skin.hairMid);
    sprite.fillRect(3, hy + 4, 4, 6, skin.hairDark);
    sprite.hline(6, hy + 1, 5, skin.hairLight);
    sprite.set(11, hy + 4, skin.hairMid);
    // Side eye facing right
    sprite.fillRect(9, hy + 6, 2, 2, '#1e2230');
    sprite.set(10, hy + 6, '#ffffff');
    sprite.set(11, hy + 8, '#f2a799');
  }

  sprite.addOutline(P.outline, 200);
  f.blit(sprite, 0, 0);
  return f;
}

function buildAvatarSpritesheet(skin = AVATAR_SKIN_PALETTES.indigo) {
  // 64x128 (4 cols x 4 rows of 16x32)
  const sheet = new PixelCanvas(64, 128);
  const directions = ['down', 'up', 'left', 'right'];
  for (let row = 0; row < directions.length; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const frame = drawAvatarFrame(directions[row], col, skin);
      sheet.blit(frame, col * 16, row * 32);
    }
  }
  return sheet;
}

// ---------------------------------------------------------------------------
// Write All Generated PNG Assets
// ---------------------------------------------------------------------------

function saveCanvas(filePath, canvas) {
  mkdirSync(dirname(filePath), { recursive: true });
  const png = canvas.toPngBuffer();
  writeFileSync(filePath, png);
  return { filePath, width: canvas.width, height: canvas.height, bytes: png.length };
}

function main() {
  const indigoSheet = buildAvatarSpritesheet(AVATAR_SKIN_PALETTES.indigo);
  const outputs = [
    // Phase 0 urban street assets
    saveCanvas(resolve(ASSETS_DIR, 'tileset-urban-16.png'), buildExtrudedTileset()),
    saveCanvas(resolve(PROPS_DIR, 'brick_wall.png'), buildBrickWallBuilding()),
    saveCanvas(resolve(PROPS_DIR, 'awning.png'), buildAwning()),
    saveCanvas(resolve(PROPS_DIR, 'glass_door.png'), buildGlassDoor()),
    saveCanvas(resolve(PROPS_DIR, 'streetlamp.png'), buildStreetlamp()),
    saveCanvas(resolve(PROPS_DIR, 'billboard_street.png'), buildBillboardStreet()),
    saveCanvas(resolve(PROPS_DIR, 'billboard_roof.png'), buildBillboardRoof()),
    saveCanvas(resolve(PROPS_DIR, 'car_red.png'), buildCarRed()),
    saveCanvas(resolve(PROPS_DIR, 'bus_stop.png'), buildBusStop()),
    saveCanvas(resolve(PROPS_DIR, 'tree.png'), buildTree()),
    saveCanvas(resolve(PROPS_DIR, 'cafe_table.png'), buildCafeTable()),
    saveCanvas(resolve(PROPS_DIR, 'free_lot_sign.png'), buildFreeLotSign()),
    saveCanvas(resolve(SPRITES_DIR, 'avatar_base.png'), indigoSheet),

    // Phase 1 store interior tileset & props
    saveCanvas(resolve(ASSETS_DIR, 'tileset-interior-16.png'), buildExtrudedInteriorTileset()),
    saveCanvas(resolve(PROPS_DIR, 'glass_partition.png'), buildGlassPartition()),
    saveCanvas(resolve(PROPS_DIR, 'demo_kiosk.png'), buildDemoKiosk()),
    saveCanvas(resolve(PROPS_DIR, 'feature_board.png'), buildFeatureBoard()),
    saveCanvas(resolve(PROPS_DIR, 'reception_desk.png'), buildReceptionDesk()),
    saveCanvas(resolve(PROPS_DIR, 'lounge_sofa.png'), buildLoungeSofa()),
    saveCanvas(resolve(PROPS_DIR, 'office_table.png'), buildOfficeTable()),
    saveCanvas(resolve(PROPS_DIR, 'office_desk.png'), buildOfficeDesk()),

    // Phase 1 avatar skins (6 chibi variations)
    saveCanvas(resolve(SPRITES_DIR, 'avatar_indigo.png'), indigoSheet),
    saveCanvas(
      resolve(SPRITES_DIR, 'avatar_emerald.png'),
      buildAvatarSpritesheet(AVATAR_SKIN_PALETTES.emerald),
    ),
    saveCanvas(
      resolve(SPRITES_DIR, 'avatar_coral.png'),
      buildAvatarSpritesheet(AVATAR_SKIN_PALETTES.coral),
    ),
    saveCanvas(
      resolve(SPRITES_DIR, 'avatar_amber.png'),
      buildAvatarSpritesheet(AVATAR_SKIN_PALETTES.amber),
    ),
    saveCanvas(
      resolve(SPRITES_DIR, 'avatar_sky.png'),
      buildAvatarSpritesheet(AVATAR_SKIN_PALETTES.sky),
    ),
    saveCanvas(
      resolve(SPRITES_DIR, 'avatar_plum.png'),
      buildAvatarSpritesheet(AVATAR_SKIN_PALETTES.plum),
    ),

    // Phase 3 Central Plaza props
    saveCanvas(resolve(PROPS_DIR, 'fountain.png'), buildFountain()),
    saveCanvas(resolve(PROPS_DIR, 'park_bench.png'), buildParkBench()),
    saveCanvas(resolve(PROPS_DIR, 'voice_table.png'), buildVoiceTable()),
    saveCanvas(resolve(PROPS_DIR, 'request_board.png'), buildRequestBoard()),
    saveCanvas(resolve(PROPS_DIR, 'events_board.png'), buildEventsBoard()),

    // Phase 4 Corporate Metropolis props
    saveCanvas(resolve(PROPS_DIR, 'corporate_tower.png'), buildCorporateTower()),
    saveCanvas(resolve(PROPS_DIR, 'corporate_tower_tall.png'), buildCorporateTowerTall()),
    saveCanvas(resolve(PROPS_DIR, 'expansion_barrier.png'), buildExpansionBarrier()),
    saveCanvas(resolve(PROPS_DIR, 'billboard_tower.png'), buildBillboardTower()),
  ];

  for (const out of outputs) {
    const rel = out.filePath.replace(`${ASSETS_DIR}/`, '');
    console.log(
      `[generate-assets] ${rel.padEnd(28)} ${String(out.width).padStart(3)}x${String(out.height).padEnd(3)} (${out.bytes} bytes)`,
    );
  }
}

main();
