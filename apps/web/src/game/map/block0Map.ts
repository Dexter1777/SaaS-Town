import { ALL_LOTS, BLOCK0_LAYOUT, type Rect, TILE_SIZE } from '@saas-town/shared';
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
 * Constrói a matriz 2D (84 linhas x 108 colunas = 1728x1344 px) da Metrópole Corporativa,
 * derivada diretamente de `BLOCK0_LAYOUT` para alinhamento 1:1 com colisões.
 */
export function buildBlock0TileData(): number[][] {
  const { widthTiles, heightTiles } = BLOCK0_LAYOUT;

  const grid: number[][] = Array.from({ length: heightTiles }, (_, row) =>
    Array.from({ length: widthTiles }, (_, col) => {
      const isFlower = (row * 17 + col * 31) % 23 === 0;
      return isFlower ? TILE_INDICES.grass_flower : TILE_INDICES.grass_base;
    }),
  );

  // 1. Calçadas de todos os 4 distritos + Boulevard Corporativo
  for (const band of BLOCK0_LAYOUT.sidewalkBands) {
    fillRectTiles(grid, band, TILE_INDICES.sidewalk_light);
  }

  // Passagens centrais entre lotes nos 4 distritos
  const alleyXs = [368, 1328];
  const alleyYs = [64, 784];
  for (const ax of alleyXs) {
    for (const ay of alleyYs) {
      fillRectTiles(grid, { x: ax, y: ay, width: 32, height: 112 }, TILE_INDICES.sidewalk_light);
    }
  }

  // 2. Piso base dos 40 lotes (iniciais + blocos de expansão)
  for (const lot of ALL_LOTS) {
    fillRectTiles(
      grid,
      lot.bounds,
      lot.status === 'free' ? TILE_INDICES.free_lot_grass : TILE_INDICES.sidewalk_light,
    );
  }

  // 3. Avenidas horizontais e Boulevard Corporativo vertical
  for (const road of BLOCK0_LAYOUT.roadBands) {
    fillRectTiles(grid, road, TILE_INDICES.asphalt_base);

    const isHorizontal = road.width >= road.height;
    const startCol = Math.floor(road.x / TILE_SIZE);
    const endCol = Math.ceil((road.x + road.width) / TILE_SIZE);
    const startRow = Math.floor(road.y / TILE_SIZE);
    const endRow = Math.ceil((road.y + road.height) / TILE_SIZE);

    if (isHorizontal) {
      const centerRow = startRow + Math.floor((endRow - startRow) / 2);
      for (let col = startCol; col < endCol; col += 1) {
        if (col % 3 !== 0) {
          setTile(grid, col, centerRow, TILE_INDICES.asphalt_dash_h);
        }
      }
      // Meio-fio nas calçadas adjacentes acima e abaixo
      if (startRow - 1 >= 0) {
        for (let col = startCol; col < endCol; col += 1) {
          setTile(grid, col, startRow - 1, TILE_INDICES.sidewalk_curb_south);
        }
      }
      if (endRow < heightTiles) {
        for (let col = startCol; col < endCol; col += 1) {
          setTile(grid, col, endRow, TILE_INDICES.sidewalk_curb_north);
        }
      }
    }
  }

  // Marcação única e centralizada ("P") nas vagas estacionadas da Rua 1
  const northRoadRow = Math.floor(BLOCK0_LAYOUT.roadBand.y / TILE_SIZE);
  const northRoadRows = Math.floor(BLOCK0_LAYOUT.roadBand.height / TILE_SIZE);
  setTile(grid, 8, northRoadRow + 1, TILE_INDICES.parking_mark);
  setTile(grid, 37, northRoadRow + northRoadRows - 2, TILE_INDICES.parking_mark);
  setTile(grid, 68, northRoadRow + 1, TILE_INDICES.parking_mark);
  setTile(grid, 97, northRoadRow + northRoadRows - 2, TILE_INDICES.parking_mark);

  // 4. Todas as faixas de pedestres
  for (const crosswalk of BLOCK0_LAYOUT.crosswalkRects) {
    fillRectTiles(grid, crosswalk, TILE_INDICES.crosswalk_stripe);
  }

  // 5. Praça Central (coordenadas preservadas das Fases anteriores)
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

  // Acesso central entre calçada sul da Rua 1 e Praça Central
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
