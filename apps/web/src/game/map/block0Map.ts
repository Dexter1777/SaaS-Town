import { BLOCK0_LAYOUT, type Rect, TILE_SIZE } from '@saas-town/shared';
import { TILE_INDICES } from '../assets/assetManifest.js';

function setTile(grid: number[][], col: number, row: number, tileIndex: number): void {
  const line = grid[row];
  if (!line || col < 0 || col >= line.length) {
    return;
  }
  line[col] = tileIndex;
}

function fillRectTiles(grid: number[][], rect: Rect, tileIndex: number): void {
  const startCol = Math.floor(rect.x / TILE_SIZE);
  const endCol = Math.ceil((rect.x + rect.width) / TILE_SIZE);
  const startRow = Math.floor(rect.y / TILE_SIZE);
  const endRow = Math.ceil((rect.y + rect.height) / TILE_SIZE);

  for (let row = startRow; row < endRow; row += 1) {
    for (let col = startCol; col < endCol; col += 1) {
      setTile(grid, col, row, tileIndex);
    }
  }
}

/**
 * Constrói a matriz 2D (30 linhas x 48 colunas) de índices de tiles 16x16
 * derivada diretamente de `BLOCK0_LAYOUT` para garantir alinhamento 1:1 com colisões.
 */
export function buildBlock0TileData(): number[][] {
  const { widthTiles, heightTiles } = BLOCK0_LAYOUT;

  const grid: number[][] = Array.from({ length: heightTiles }, (_, row) =>
    Array.from({ length: widthTiles }, (_, col) => {
      const isFlower = (row * 17 + col * 31) % 19 === 0;
      return isFlower ? TILE_INDICES.grass_flower : TILE_INDICES.grass_base;
    }),
  );

  // Calçada comercial norte (com meio-fio na borda sul voltada para a pista)
  fillRectTiles(grid, BLOCK0_LAYOUT.northSidewalkBand, TILE_INDICES.sidewalk_light);
  const northCurbRow =
    Math.floor(
      (BLOCK0_LAYOUT.northSidewalkBand.y + BLOCK0_LAYOUT.northSidewalkBand.height) / TILE_SIZE,
    ) - 1;
  const northStartCol = Math.floor(BLOCK0_LAYOUT.northSidewalkBand.x / TILE_SIZE);
  const northEndCol = Math.ceil(
    (BLOCK0_LAYOUT.northSidewalkBand.x + BLOCK0_LAYOUT.northSidewalkBand.width) / TILE_SIZE,
  );
  for (let col = northStartCol; col < northEndCol; col += 1) {
    setTile(grid, col, northCurbRow, TILE_INDICES.sidewalk_curb_south);
  }

  // Passagem central de pedestres entre os lotes 2 e 3 (alinhada à faixa)
  fillRectTiles(grid, { x: 368, y: 64, width: 32, height: 112 }, TILE_INDICES.sidewalk_light);

  // Lotes da Rua 1: lotes livres em grama de lote disponível, lotes demo com base de calçada/soleira
  for (const lot of BLOCK0_LAYOUT.lots) {
    if (lot.status === 'free') {
      fillRectTiles(grid, lot.bounds, TILE_INDICES.free_lot_grass);
    } else {
      fillRectTiles(grid, lot.bounds, TILE_INDICES.sidewalk_light);
    }
  }

  // Pista de asfalto
  fillRectTiles(grid, BLOCK0_LAYOUT.roadBand, TILE_INDICES.asphalt_base);

  // Faixa tracejada central no asfalto (evitando sobrepor a faixa de pedestres)
  const roadStartRow = Math.floor(BLOCK0_LAYOUT.roadBand.y / TILE_SIZE);
  const roadRows = Math.floor(BLOCK0_LAYOUT.roadBand.height / TILE_SIZE);
  const centerDashRow = roadStartRow + Math.floor(roadRows / 2);
  const roadStartCol = Math.floor(BLOCK0_LAYOUT.roadBand.x / TILE_SIZE);
  const roadEndCol = Math.ceil(
    (BLOCK0_LAYOUT.roadBand.x + BLOCK0_LAYOUT.roadBand.width) / TILE_SIZE,
  );

  for (let col = roadStartCol; col < roadEndCol; col += 1) {
    if (col % 3 !== 0) {
      setTile(grid, col, centerDashRow, TILE_INDICES.asphalt_dash_h);
    }
  }

  // Marcação única e centralizada ("P") em cada vaga de estacionamento
  setTile(grid, 8, roadStartRow + 1, TILE_INDICES.parking_mark);
  setTile(grid, 37, roadStartRow + roadRows - 2, TILE_INDICES.parking_mark);

  // Faixa de pedestres em `BLOCK0_LAYOUT.crosswalkRect`
  fillRectTiles(grid, BLOCK0_LAYOUT.crosswalkRect, TILE_INDICES.crosswalk_stripe);

  // Calçada sul (com meio-fio na borda norte voltada para a pista)
  fillRectTiles(grid, BLOCK0_LAYOUT.southSidewalkBand, TILE_INDICES.sidewalk_light);
  const southCurbRow = Math.floor(BLOCK0_LAYOUT.southSidewalkBand.y / TILE_SIZE);
  const southStartCol = Math.floor(BLOCK0_LAYOUT.southSidewalkBand.x / TILE_SIZE);
  const southEndCol = Math.ceil(
    (BLOCK0_LAYOUT.southSidewalkBand.x + BLOCK0_LAYOUT.southSidewalkBand.width) / TILE_SIZE,
  );
  for (let col = southStartCol; col < southEndCol; col += 1) {
    setTile(grid, col, southCurbRow, TILE_INDICES.sidewalk_curb_north);
  }

  // Praça Central (ao sul da calçada sul)
  const plaza = BLOCK0_LAYOUT.plazaRect;
  const plazaStartCol = Math.floor(plaza.x / TILE_SIZE);
  const plazaEndCol = Math.ceil((plaza.x + plaza.width) / TILE_SIZE);
  const plazaStartRow = Math.floor(plaza.y / TILE_SIZE);
  const plazaEndRow = Math.ceil((plaza.y + plaza.height) / TILE_SIZE);

  for (let row = plazaStartRow; row < plazaEndRow; row += 1) {
    for (let col = plazaStartCol; col < plazaEndCol; col += 1) {
      const isBorder =
        row === plazaStartRow ||
        row === plazaEndRow - 1 ||
        col === plazaStartCol ||
        col === plazaEndCol - 1;
      if (isBorder) {
        setTile(grid, col, row, TILE_INDICES.plaza_border);
      } else {
        const isAlt = (row + col) % 2 === 0;
        setTile(grid, col, row, isAlt ? TILE_INDICES.plaza_cobble_alt : TILE_INDICES.plaza_cobble);
      }
    }
  }

  // Abertura de acesso central entre a calçada sul e a Praça Central
  for (let col = 22; col <= 25; col += 1) {
    setTile(grid, col, plazaStartRow, TILE_INDICES.plaza_cobble);
  }

  // Destaque sutil no piso sob as 2 mesas de voz
  for (const hotspot of BLOCK0_LAYOUT.plazaHotspots) {
    if (hotspot.kind === 'voice_table') {
      fillRectTiles(grid, hotspot.rect, TILE_INDICES.voice_zone_floor);
    }
  }

  return grid;
}
