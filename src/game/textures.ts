import * as THREE from 'three';
import { BLOCKS, BlockId, TILE } from './blocks';
import { mulberry32 } from './noise';

export const TILE_PX = 16;
export const ATLAS_GRID = 8; // 8x8 tiles = 64 tile slots (128x128 px)
export const ATLAS_PX = TILE_PX * ATLAS_GRID;

export interface AtlasBundle {
  colorTexture: THREE.CanvasTexture;
  emissiveTexture: THREE.CanvasTexture;
  crackTextures: THREE.CanvasTexture[];
  atlasCanvas: HTMLCanvasElement;
}

function setPixel(
  ctx: CanvasRenderingContext2D,
  ox: number,
  oy: number,
  x: number,
  y: number,
  color: string,
) {
  ctx.fillStyle = color;
  ctx.fillRect(ox + x, oy + y, 1, 1);
}

function drawTileNoise(
  ctx: CanvasRenderingContext2D,
  tileIndex: number,
  palette: string[],
  rng: () => number,
) {
  const col = tileIndex % ATLAS_GRID;
  const row = Math.floor(tileIndex / ATLAS_GRID);
  const ox = col * TILE_PX;
  const oy = row * TILE_PX;
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const idx = Math.floor(rng() * palette.length);
      setPixel(ctx, ox, oy, x, y, palette[idx]);
    }
  }
}

function tileOrigin(tileIndex: number): [number, number] {
  return [(tileIndex % ATLAS_GRID) * TILE_PX, Math.floor(tileIndex / ATLAS_GRID) * TILE_PX];
}

export function createVoxelAtlas(): AtlasBundle {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PX;
  canvas.height = ATLAS_PX;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, ATLAS_PX, ATLAS_PX);

  const emissiveCanvas = document.createElement('canvas');
  emissiveCanvas.width = ATLAS_PX;
  emissiveCanvas.height = ATLAS_PX;
  const ectx = emissiveCanvas.getContext('2d')!;
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, ATLAS_PX, ATLAS_PX);

  const rng = mulberry32(421337);

  // 0: Grass top
  drawTileNoise(ctx, TILE.GRASS_TOP, ['#59a336', '#65b33e', '#4f9430', '#70bf46', '#569c34'], rng);

  // 1: Grass side (dirt base + grass overhang)
  drawTileNoise(ctx, TILE.GRASS_SIDE, ['#7d583a', '#8c6443', '#6e4c32', '#946b49'], rng);
  {
    const [ox, oy] = tileOrigin(TILE.GRASS_SIDE);
    const greens = ['#59a336', '#65b33e', '#4f9430', '#70bf46'];
    for (let x = 0; x < TILE_PX; x++) {
      const drop = 2 + Math.floor(rng() * 3);
      for (let y = 0; y < drop; y++) {
        setPixel(ctx, ox, oy, x, y, greens[Math.floor(rng() * greens.length)]);
      }
      setPixel(ctx, ox, oy, x, drop, '#437e28');
    }
  }

  // 2: Dirt
  drawTileNoise(ctx, TILE.DIRT, ['#7d583a', '#8c6443', '#6e4c32', '#946b49', '#61432c'], rng);

  // 3: Stone
  drawTileNoise(ctx, TILE.STONE, ['#7d8185', '#888c91', '#71757a', '#919599', '#686c70'], rng);
  {
    const [ox, oy] = tileOrigin(TILE.STONE);
    for (let i = 0; i < 10; i++) {
      const sx = Math.floor(rng() * 13);
      const sy = Math.floor(rng() * 15);
      ctx.fillStyle = rng() > 0.5 ? '#616569' : '#9ca0a4';
      ctx.fillRect(ox + sx, oy + sy, 3, 1);
    }
  }

  // 4: Cobblestone
  drawTileNoise(ctx, TILE.COBBLESTONE, ['#6f7276', '#81858a', '#5b5e62'], rng);
  {
    const [ox, oy] = tileOrigin(TILE.COBBLESTONE);
    ctx.fillStyle = '#474a4e';
    for (let y = 0; y < 16; y += 4) {
      ctx.fillRect(ox, oy + y, 16, 1);
      const offset = (y / 4) % 2 === 0 ? 3 : 8;
      ctx.fillRect(ox + offset, oy + y, 1, 4);
      ctx.fillRect(ox + ((offset + 8) % 16), oy + y, 1, 4);
    }
    ctx.fillStyle = '#9aa0a6';
    for (let i = 0; i < 12; i++) {
      setPixel(ctx, ox, oy, Math.floor(rng() * 16), Math.floor(rng() * 16), '#9aa0a6');
    }
  }

  // 5: Oak Log Top (rings)
  {
    const [ox, oy] = tileOrigin(TILE.OAK_LOG_TOP);
    ctx.fillStyle = '#5c4128';
    ctx.fillRect(ox, oy, 16, 16);
    ctx.fillStyle = '#b48c5a';
    ctx.fillRect(ox + 1, oy + 1, 14, 14);
    ctx.fillStyle = '#997345';
    ctx.fillRect(ox + 3, oy + 3, 10, 10);
    ctx.fillStyle = '#c49c68';
    ctx.fillRect(ox + 5, oy + 5, 6, 6);
    ctx.fillStyle = '#856239';
    ctx.fillRect(ox + 7, oy + 7, 2, 2);
  }

  // 6: Oak Log Side (bark streaks)
  drawTileNoise(ctx, TILE.OAK_LOG_SIDE, ['#5d4329', '#6b4d30', '#4f3821', '#755637'], rng);
  {
    const [ox, oy] = tileOrigin(TILE.OAK_LOG_SIDE);
    for (let x = 0; x < 16; x += 3) {
      for (let y = 0; y < 16; y++) {
        if (rng() > 0.25) setPixel(ctx, ox, oy, x, y, '#402c18');
      }
    }
  }

  // 7: Oak Leaves (cutout alpha)
  {
    const [ox, oy] = tileOrigin(TILE.OAK_LEAVES);
    const greens = ['#3f7a29', '#4f9134', '#336620', '#5ca63e'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (rng() > 0.16) {
          setPixel(ctx, ox, oy, x, y, greens[Math.floor(rng() * greens.length)]);
        }
      }
    }
  }

  // 8: Oak Planks
  {
    const [ox, oy] = tileOrigin(TILE.OAK_PLANKS);
    const wood = ['#b88f59', '#c29961', '#a8804c', '#ae8651'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (y % 4 === 0) {
          setPixel(ctx, ox, oy, x, y, '#7d5a32');
        } else if ((y < 4 && x === 6) || (y >= 4 && y < 8 && x === 12) || (y >= 8 && y < 12 && x === 3) || (y >= 12 && x === 10)) {
          setPixel(ctx, ox, oy, x, y, '#856036');
        } else {
          setPixel(ctx, ox, oy, x, y, wood[Math.floor(rng() * wood.length)]);
        }
      }
    }
  }

  // 9: Sand
  drawTileNoise(ctx, TILE.SAND, ['#dfd29f', '#d5c792', '#e7dcad', '#cbbd87'], rng);

  // 10: Water
  {
    const [ox, oy] = tileOrigin(TILE.WATER);
    const blues = ['rgba(42, 118, 224, 0.82)', 'rgba(54, 134, 240, 0.82)', 'rgba(34, 102, 206, 0.82)'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        setPixel(ctx, ox, oy, x, y, blues[Math.floor(rng() * blues.length)]);
      }
    }
    ctx.fillStyle = 'rgba(165, 216, 255, 0.55)';
    ctx.fillRect(ox + 2, oy + 3, 4, 1);
    ctx.fillRect(ox + 9, oy + 10, 5, 1);
  }

  // 11: Glass (translucent pane with crisp white/cyan frame)
  {
    const [ox, oy] = tileOrigin(TILE.GLASS);
    ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.fillRect(ox, oy, 16, 16);
    ctx.fillStyle = 'rgba(224, 242, 254, 0.9)';
    ctx.fillRect(ox, oy, 16, 1);
    ctx.fillRect(ox, oy + 15, 16, 1);
    ctx.fillRect(ox, oy, 1, 16);
    ctx.fillRect(ox + 15, oy, 1, 16);
    // Diagonal reflection glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
    setPixel(ctx, ox, oy, 3, 3, '#ffffff');
    setPixel(ctx, ox, oy, 4, 2, '#ffffff');
    setPixel(ctx, ox, oy, 2, 4, '#ffffff');
    setPixel(ctx, ox, oy, 11, 12, '#e0f2fe');
    setPixel(ctx, ox, oy, 12, 11, '#e0f2fe');
  }

  // 12, 13, 14: Ores (Coal, Iron, Diamond)
  const oreSpecs: { tile: number; colors: string[] }[] = [
    { tile: TILE.COAL_ORE, colors: ['#1e2024', '#2c3036', '#151618'] },
    { tile: TILE.IRON_ORE, colors: ['#d8b89a', '#c49d7d', '#e4cbb1'] },
    { tile: TILE.DIAMOND_ORE, colors: ['#38e4e8', '#7cf4f7', '#1cb8c4'] },
  ];
  for (const ore of oreSpecs) {
    drawTileNoise(ctx, ore.tile, ['#7d8185', '#888c91', '#71757a', '#686c70'], rng);
    const [ox, oy] = tileOrigin(ore.tile);
    const spots = [
      [3, 3], [4, 3], [3, 4],
      [10, 4], [11, 4], [11, 5],
      [6, 9], [7, 9], [7, 10],
      [11, 11], [12, 11], [3, 12],
    ];
    for (const [sx, sy] of spots) {
      setPixel(ctx, ox, oy, sx, sy, ore.colors[Math.floor(rng() * ore.colors.length)]);
    }
  }

  // 15: Brick
  {
    const [ox, oy] = tileOrigin(TILE.BRICK);
    ctx.fillStyle = '#c5bfb6'; // mortar
    ctx.fillRect(ox, oy, 16, 16);
    const reds = ['#a84f3f', '#9a4536', '#b85a48', '#8f3f31'];
    for (let row = 0; row < 4; row++) {
      const y0 = row * 4;
      const shift = (row % 2) * 4;
      for (let b = -1; b < 3; b++) {
        const bx = b * 8 + shift;
        for (let y = y0; y < y0 + 3; y++) {
          for (let x = Math.max(0, bx); x < Math.min(16, bx + 7); x++) {
            setPixel(ctx, ox, oy, x, y, reds[Math.floor(rng() * reds.length)]);
          }
        }
      }
    }
  }

  // 16: Glowstone
  {
    drawTileNoise(ctx, TILE.GLOWSTONE, ['#fde047', '#facc15', '#eab308', '#fef08a', '#b45309'], rng);
    const [ox, oy] = tileOrigin(TILE.GLOWSTONE);
    ctx.fillStyle = '#92400e';
    ctx.fillRect(ox, oy, 16, 1);
    ctx.fillRect(ox, oy + 15, 16, 1);
    ctx.fillRect(ox, oy, 1, 16);
    ctx.fillRect(ox + 15, oy, 1, 16);
    // Bright emissive map for glowstone
    ectx.fillStyle = '#eab308';
    ectx.fillRect(ox + 1, oy + 1, 14, 14);
    ectx.fillStyle = '#fef08a';
    ectx.fillRect(ox + 3, oy + 3, 10, 10);
  }

  // 17: Crafting Table Top (grid)
  {
    const [ox, oy] = tileOrigin(TILE.CRAFTING_TOP);
    ctx.fillStyle = '#9e6d3e';
    ctx.fillRect(ox, oy, 16, 16);
    ctx.fillStyle = '#6d4724';
    ctx.fillRect(ox, oy, 16, 2);
    ctx.fillRect(ox, oy + 14, 16, 2);
    ctx.fillRect(ox, oy, 2, 16);
    ctx.fillRect(ox + 14, oy, 2, 16);
    // 3x3 crafting grid lines
    ctx.fillStyle = '#4e3116';
    ctx.fillRect(ox + 5, oy + 2, 1, 12);
    ctx.fillRect(ox + 10, oy + 2, 1, 12);
    ctx.fillRect(ox + 2, oy + 5, 12, 1);
    ctx.fillRect(ox + 2, oy + 10, 12, 1);
  }

  // 18: Crafting Table Side (tools + planks)
  {
    const [ox, oy] = tileOrigin(TILE.CRAFTING_SIDE);
    ctx.fillStyle = '#b48a54';
    ctx.fillRect(ox, oy, 16, 16);
    ctx.fillStyle = '#6d4724';
    ctx.fillRect(ox, oy, 16, 3);
    ctx.fillRect(ox, oy, 2, 16);
    ctx.fillRect(ox + 14, oy, 2, 16);
    // Hammer/Saw silhouette
    ctx.fillStyle = '#52525b';
    ctx.fillRect(ox + 4, oy + 5, 3, 2);
    ctx.fillRect(ox + 10, oy + 5, 2, 5);
    ctx.fillStyle = '#78350f';
    ctx.fillRect(ox + 5, oy + 7, 1, 5);
  }

  // 19: Bedrock
  drawTileNoise(ctx, TILE.BEDROCK, ['#27272a', '#3f3f46', '#18181b', '#52525b', '#09090b'], rng);

  // 20: Snow Top
  drawTileNoise(ctx, TILE.SNOW_TOP, ['#f1f5f9', '#ffffff', '#e2e8f0', '#f8fafc'], rng);

  // 21: Snow Side
  drawTileNoise(ctx, TILE.SNOW_SIDE, ['#7d583a', '#8c6443', '#6e4c32'], rng);
  {
    const [ox, oy] = tileOrigin(TILE.SNOW_SIDE);
    const whites = ['#f8fafc', '#ffffff', '#e2e8f0'];
    for (let x = 0; x < 16; x++) {
      const drop = 3 + Math.floor(rng() * 3);
      for (let y = 0; y < drop; y++) {
        setPixel(ctx, ox, oy, x, y, whites[Math.floor(rng() * whites.length)]);
      }
    }
  }

  // 22: Birch Log Top
  {
    const [ox, oy] = tileOrigin(TILE.BIRCH_LOG_TOP);
    ctx.fillStyle = '#d6d3d1';
    ctx.fillRect(ox, oy, 16, 16);
    ctx.fillStyle = '#d6c8a2';
    ctx.fillRect(ox + 1, oy + 1, 14, 14);
    ctx.fillStyle = '#b7a67d';
    ctx.fillRect(ox + 4, oy + 4, 8, 8);
    ctx.fillStyle = '#8b7a55';
    ctx.fillRect(ox + 7, oy + 7, 2, 2);
  }

  // 23: Birch Log Side
  drawTileNoise(ctx, TILE.BIRCH_LOG_SIDE, ['#e7e5e4', '#f5f5f4', '#d6d3d1'], rng);
  {
    const [ox, oy] = tileOrigin(TILE.BIRCH_LOG_SIDE);
    ctx.fillStyle = '#27272a';
    ctx.fillRect(ox + 2, oy + 2, 4, 1);
    ctx.fillRect(ox + 9, oy + 5, 5, 2);
    ctx.fillRect(ox + 1, oy + 10, 3, 2);
    ctx.fillRect(ox + 7, oy + 13, 6, 1);
  }

  // 24: Birch Leaves
  {
    const [ox, oy] = tileOrigin(TILE.BIRCH_LEAVES);
    const greens = ['#63a844', '#74bd52', '#528e37', '#82cc5f'];
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        if (rng() > 0.16) {
          setPixel(ctx, ox, oy, x, y, greens[Math.floor(rng() * greens.length)]);
        }
      }
    }
  }

  const colorTexture = new THREE.CanvasTexture(canvas);
  colorTexture.colorSpace = THREE.SRGBColorSpace;
  colorTexture.magFilter = THREE.NearestFilter;
  colorTexture.minFilter = THREE.NearestFilter;
  colorTexture.generateMipmaps = false;
  colorTexture.wrapS = THREE.ClampToEdgeWrapping;
  colorTexture.wrapT = THREE.ClampToEdgeWrapping;
  colorTexture.needsUpdate = true;

  const emissiveTexture = new THREE.CanvasTexture(emissiveCanvas);
  emissiveTexture.colorSpace = THREE.SRGBColorSpace;
  emissiveTexture.magFilter = THREE.NearestFilter;
  emissiveTexture.minFilter = THREE.NearestFilter;
  emissiveTexture.generateMipmaps = false;
  emissiveTexture.needsUpdate = true;

  // Generate 10 break-crack stage textures
  const crackTextures: THREE.CanvasTexture[] = [];
  for (let stage = 0; stage < 10; stage++) {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    const cctx = c.getContext('2d')!;
    cctx.clearRect(0, 0, 16, 16);
    const crng = mulberry32(9001);
    const lines = 2 + stage * 2;
    cctx.fillStyle = 'rgba(10, 10, 12, 0.72)';
    for (let i = 0; i < lines; i++) {
      let cx = 7 + Math.floor((crng() - 0.5) * 4);
      let cy = 7 + Math.floor((crng() - 0.5) * 4);
      const len = 3 + Math.floor(stage * 0.8);
      for (let step = 0; step < len; step++) {
        if (cx >= 0 && cx < 16 && cy >= 0 && cy < 16) {
          cctx.fillRect(cx, cy, 1, 1);
        }
        cx += Math.floor(crng() * 3) - 1;
        cy += Math.floor(crng() * 3) - 1;
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    crackTextures.push(tex);
  }

  return {
    colorTexture,
    emissiveTexture,
    crackTextures,
    atlasCanvas: canvas,
  };
}

export function getTileUVs(tileIndex: number): [number, number, number, number] {
  const col = tileIndex % ATLAS_GRID;
  const row = Math.floor(tileIndex / ATLAS_GRID);
  // CanvasTexture flipY = true by default, so row 0 is at v near 1.0
  const eps = 0.25 / ATLAS_PX;
  const u0 = col / ATLAS_GRID + eps;
  const u1 = (col + 1) / ATLAS_GRID - eps;
  const v1 = 1 - row / ATLAS_GRID - eps;
  const v0 = 1 - (row + 1) / ATLAS_GRID + eps;
  return [u0, v0, u1, v1];
}

const iconCache = new Map<BlockId, string>();

export function getBlockIconUrl(blockId: BlockId, atlasCanvas?: HTMLCanvasElement): string {
  if (iconCache.has(blockId)) return iconCache.get(blockId)!;
  const def = BLOCKS[blockId];
  if (!def || blockId === BlockId.Air) return '';

  const size = 48;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;

  // Draw crisp isometric voxel cube using actual atlas tiles when available
  const cx = size / 2;
  const cy = size / 2 + 2;
  const rx = 16;
  const ry = 9;
  const h = 18;

  const drawTexturedFace = (
    tileIdx: number,
    a: number,
    b: number,
    cMat: number,
    d: number,
    e: number,
    f: number,
    shade: string,
    fallbackColor: string,
  ) => {
    if (atlasCanvas) {
      const [ox, oy] = tileOrigin(tileIdx);
      ctx.save();
      ctx.setTransform(a, b, cMat, d, e, f);
      ctx.drawImage(atlasCanvas, ox, oy, TILE_PX, TILE_PX, 0, 0, 1, 1);
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, 1, 1);
      ctx.restore();
    } else {
      ctx.fillStyle = fallbackColor;
      ctx.save();
      ctx.setTransform(a, b, cMat, d, e, f);
      ctx.fillRect(0, 0, 1, 1);
      ctx.restore();
    }
  };

  // Top face: origin (cx, cy - h), u -> (+rx, +ry), v -> (-rx, +ry)
  drawTexturedFace(
    def.tiles.top,
    rx,
    ry,
    -rx,
    ry,
    cx,
    cy - h,
    'rgba(255,255,255,0.06)',
    def.previewTopColor,
  );

  // Left face: origin (cx - rx, cy - h + ry), u -> (+rx, +ry), v -> (0, +h)
  drawTexturedFace(
    def.tiles.side,
    rx,
    ry,
    0,
    h,
    cx - rx,
    cy - h + ry,
    'rgba(0,0,0,0.16)',
    def.previewLeftColor,
  );

  // Right face: origin (cx, cy - h + 2*ry), u -> (+rx, -ry), v -> (0, +h)
  drawTexturedFace(
    def.tiles.side,
    rx,
    -ry,
    0,
    h,
    cx,
    cy - h + ry * 2,
    'rgba(0,0,0,0.34)',
    def.previewRightColor,
  );

  const url = c.toDataURL();
  if (atlasCanvas) {
    iconCache.set(blockId, url);
  }
  return url;
}
