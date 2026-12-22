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
  ];

  const cols = 4;
  const rows = 4;
  const tileSize = 16;
  const margin = 1;
  const spacing = 2;
  const cell = tileSize + spacing; // 18
  const width = cols * cell; // 72
  const height = rows * cell; // 72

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
// 3. Avatar Spritesheet (64x128: 4 cols x 4 rows of 16x32 frames)
// Row 0 = down, Row 1 = up, Row 2 = left, Row 3 = right
// Cols: 0 = idle, 1 = walkA, 2 = idle, 3 = walkB
// ---------------------------------------------------------------------------

function drawAvatarFrame(direction, col) {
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
    sprite.fillRect(4, ty, 8, 8, P.hoodieMid);
    sprite.hline(5, ty, 6, P.hoodieLight);
    sprite.vline(11, ty + 1, 6, P.hoodieDark);
    sprite.hline(4, ty + 7, 8, P.hoodieDark);
    // Arms with gentle swing
    const lArmY = ty + 1 + (isStepB ? -1 : isStepA ? 1 : 0);
    const rArmY = ty + 1 + (isStepA ? -1 : isStepB ? 1 : 0);
    sprite.fillRect(3, lArmY, 2, 5, P.hoodieLight);
    sprite.set(3, lArmY + 5, P.skinLight);
    sprite.fillRect(11, rArmY, 2, 5, P.hoodieDark);
    sprite.set(12, rArmY + 5, P.skinMid);

    if (direction === 'down') {
      // Hoodie drawstrings & front pocket
      sprite.vline(7, ty + 1, 3, '#e0e7ff');
      sprite.vline(9, ty + 1, 3, '#e0e7ff');
      sprite.hline(6, ty + 5, 4, P.hoodieDark);
    } else {
      // Hood resting on back
      sprite.fillRect(5, ty, 6, 3, P.hoodieDark);
      sprite.hline(6, ty + 1, 4, P.hoodieMid);
    }
  } else {
    // Side torso
    sprite.fillRect(5, ty, 6, 8, P.hoodieMid);
    sprite.vline(direction === 'left' ? 5 : 10, ty, 7, P.hoodieLight);
    sprite.vline(direction === 'left' ? 10 : 5, ty, 7, P.hoodieDark);
    // Swinging side arm
    const armOffset = isStepA ? 1 : isStepB ? -1 : 0;
    const armX = 7 + armOffset;
    sprite.fillRect(armX, ty + 2, 2, 5, P.hoodieLight);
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
    // Full chestnut hair crown + side bangs
    sprite.fillRect(4, hy, 8, 4, P.hairMid);
    sprite.fillRect(3, hy + 1, 10, 4, P.hairMid);
    sprite.hline(5, hy + 1, 6, P.hairLight);
    sprite.set(3, hy + 5, P.hairDark);
    sprite.set(12, hy + 5, P.hairDark);
    sprite.set(5, hy + 4, P.hairDark);
    sprite.set(10, hy + 4, P.hairDark);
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
    sprite.fillRect(4, hy, 8, 10, P.hairMid);
    sprite.fillRect(3, hy + 2, 10, 8, P.hairMid);
    sprite.hline(5, hy + 1, 6, P.hairLight);
    sprite.hline(4, hy + 2, 3, P.hairLight);
    sprite.hline(4, hy + 9, 8, P.hairDark);
    sprite.hline(5, hy + 10, 6, P.skinShade);
  } else if (direction === 'left') {
    // Side hair (back on right, bangs on left)
    sprite.fillRect(4, hy, 8, 4, P.hairMid);
    sprite.fillRect(7, hy + 2, 6, 7, P.hairMid);
    sprite.fillRect(9, hy + 4, 4, 6, P.hairDark);
    sprite.hline(5, hy + 1, 5, P.hairLight);
    sprite.set(4, hy + 4, P.hairMid);
    // Side eye facing left
    sprite.fillRect(5, hy + 6, 2, 2, '#1e2230');
    sprite.set(5, hy + 6, '#ffffff');
    sprite.set(4, hy + 8, '#f2a799');
  } else {
    // Side hair facing right (mirrored)
    sprite.fillRect(4, hy, 8, 4, P.hairMid);
    sprite.fillRect(3, hy + 2, 6, 7, P.hairMid);
    sprite.fillRect(3, hy + 4, 4, 6, P.hairDark);
    sprite.hline(6, hy + 1, 5, P.hairLight);
    sprite.set(11, hy + 4, P.hairMid);
    // Side eye facing right
    sprite.fillRect(9, hy + 6, 2, 2, '#1e2230');
    sprite.set(10, hy + 6, '#ffffff');
    sprite.set(11, hy + 8, '#f2a799');
  }

  sprite.addOutline(P.outline, 200);
  f.blit(sprite, 0, 0);
  return f;
}

function buildAvatarSpritesheet() {
  // 64x128 (4 cols x 4 rows of 16x32)
  const sheet = new PixelCanvas(64, 128);
  const directions = ['down', 'up', 'left', 'right'];
  for (let row = 0; row < directions.length; row += 1) {
    for (let col = 0; col < 4; col += 1) {
      const frame = drawAvatarFrame(directions[row], col);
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
  const outputs = [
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
    saveCanvas(resolve(SPRITES_DIR, 'avatar_base.png'), buildAvatarSpritesheet()),
  ];

  for (const out of outputs) {
    const rel = out.filePath.replace(`${ASSETS_DIR}/`, '');
    console.log(
      `[generate-assets] ${rel.padEnd(28)} ${String(out.width).padStart(3)}x${String(out.height).padEnd(3)} (${out.bytes} bytes)`,
    );
  }
}

main();
