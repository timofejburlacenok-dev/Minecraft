import * as THREE from 'three';
import { BLOCKS, BlockId } from './blocks';
import { NoiseField, hashCoords } from './noise';
import { getTileUVs } from './textures';

export const CHUNK_SIZE = 16;
export const CHUNK_HEIGHT = 48;
export const SEA_LEVEL = 18;

export interface RaycastHit {
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  blockId: BlockId;
  distance: number;
}

interface FaceDef {
  dir: [number, number, number];
  corners: [number, number, number][];
  shade: number;
  faceKey: 'top' | 'bottom' | 'side';
  // AO neighbor offsets along the two tangent axes in the face plane
  uAxis: [number, number, number];
  vAxis: [number, number, number];
}

// CCW outward-facing quads
const FACES: FaceDef[] = [
  // +Y (top)
  {
    dir: [0, 1, 0],
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
    shade: 1.0,
    faceKey: 'top',
    uAxis: [1, 0, 0],
    vAxis: [0, 0, 1],
  },
  // -Y (bottom)
  {
    dir: [0, -1, 0],
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
    shade: 0.56,
    faceKey: 'bottom',
    uAxis: [1, 0, 0],
    vAxis: [0, 0, 1],
  },
  // +X (east)
  {
    dir: [1, 0, 0],
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
    shade: 0.82,
    faceKey: 'side',
    uAxis: [0, 0, 1],
    vAxis: [0, 1, 0],
  },
  // -X (west)
  {
    dir: [-1, 0, 0],
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
    shade: 0.82,
    faceKey: 'side',
    uAxis: [0, 0, 1],
    vAxis: [0, 1, 0],
  },
  // +Z (south)
  {
    dir: [0, 0, 1],
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
    shade: 0.9,
    faceKey: 'side',
    uAxis: [1, 0, 0],
    vAxis: [0, 1, 0],
  },
  // -Z (north)
  {
    dir: [0, 0, -1],
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
    shade: 0.9,
    faceKey: 'side',
    uAxis: [1, 0, 0],
    vAxis: [0, 1, 0],
  },
];

const AO_CURVE = [0.5, 0.7, 0.86, 1.0];

export interface ChunkMeshes {
  opaque: THREE.Mesh | null;
  water: THREE.Mesh | null;
}

export class VoxelWorld {
  public readonly seed: number;
  private noise: NoiseField;
  private chunks = new Map<string, Uint8Array>();
  private chunkMeshes = new Map<string, ChunkMeshes>();
  private edits = new Map<string, BlockId>();
  private dirtyChunks = new Set<string>();

  public readonly group = new THREE.Group();
  private opaqueMaterial: THREE.MeshStandardMaterial;
  private waterMaterial: THREE.MeshStandardMaterial;

  constructor(
    seed: number,
    opaqueMaterial: THREE.MeshStandardMaterial,
    waterMaterial: THREE.MeshStandardMaterial,
  ) {
    this.seed = seed;
    this.noise = new NoiseField(seed);
    this.opaqueMaterial = opaqueMaterial;
    this.waterMaterial = waterMaterial;
    this.loadEdits();
  }

  private chunkKey(cx: number, cz: number): string {
    return `${cx},${cz}`;
  }

  private editKey(x: number, y: number, z: number): string {
    return `${x},${y},${z}`;
  }

  private loadEdits() {
    try {
      const raw = localStorage.getItem(`minecraft3d_edits_${this.seed}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, number>;
      for (const [k, v] of Object.entries(parsed)) {
        this.edits.set(k, v as BlockId);
      }
    } catch {
      // Ignore storage failures
    }
  }

  public saveEdits() {
    try {
      const obj: Record<string, number> = {};
      this.edits.forEach((v, k) => {
        obj[k] = v;
      });
      localStorage.setItem(`minecraft3d_edits_${this.seed}`, JSON.stringify(obj));
    } catch {
      // Ignore storage failures
    }
  }

  public getTerrainHeight(wx: number, wz: number): number {
    const continent = this.noise.fbm2D(wx * 0.008, wz * 0.008, 3);
    const detail = this.noise.fbm2D(wx * 0.032 + 100, wz * 0.032 - 50, 4);
    const ridge = Math.abs(this.noise.noise2D(wx * 0.015 - 200, wz * 0.015 + 200));
    const mountainFactor = Math.max(0, continent - 0.08) * 2.2;
    const h = 20 + continent * 12 + detail * 5 + mountainFactor * (1 - ridge) * 14;
    return Math.max(4, Math.min(CHUNK_HEIGHT - 8, Math.floor(h)));
  }

  private generateChunkData(cx: number, cz: number): Uint8Array {
    const data = new Uint8Array(CHUNK_SIZE * CHUNK_HEIGHT * CHUNK_SIZE);
    const setLocal = (lx: number, y: number, lz: number, id: BlockId) => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return;
      data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] = id;
    };
    const getLocal = (lx: number, y: number, lz: number): BlockId => {
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 0 || y >= CHUNK_HEIGHT) return BlockId.Air;
      return data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] as BlockId;
    };

    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        const surfaceY = this.getTerrainHeight(wx, wz);

        setLocal(lx, 0, lz, BlockId.Bedrock);

        for (let y = 1; y <= surfaceY; y++) {
          // Simple 3D cave pockets underground
          if (y > 2 && y < surfaceY - 2) {
            const cave = this.noise.noise3D(wx * 0.075, y * 0.09, wz * 0.075);
            if (cave > 0.34) {
              continue;
            }
          }

          if (y === surfaceY) {
            if (surfaceY <= SEA_LEVEL + 1) {
              setLocal(lx, y, lz, BlockId.Sand);
            } else if (surfaceY >= 31) {
              setLocal(lx, y, lz, BlockId.SnowGrass);
            } else {
              setLocal(lx, y, lz, BlockId.Grass);
            }
          } else if (y >= surfaceY - 3) {
            setLocal(lx, y, lz, surfaceY <= SEA_LEVEL + 1 ? BlockId.Sand : BlockId.Dirt);
          } else {
            // Ores in stone
            const oreRoll = hashCoords(wx, y, wz, this.seed + 77);
            if (y <= 11 && oreRoll > 0.985) {
              setLocal(lx, y, lz, BlockId.DiamondOre);
            } else if (y <= 18 && oreRoll > 0.965) {
              setLocal(lx, y, lz, BlockId.IronOre);
            } else if (oreRoll > 0.945) {
              setLocal(lx, y, lz, BlockId.CoalOre);
            } else {
              setLocal(lx, y, lz, BlockId.Stone);
            }
          }
        }

        // Fill water up to SEA_LEVEL
        if (surfaceY < SEA_LEVEL) {
          for (let y = surfaceY + 1; y <= SEA_LEVEL; y++) {
            setLocal(lx, y, lz, BlockId.Water);
          }
        }
      }
    }

    // Deterministic cross-chunk-safe trees
    for (let tz = baseZ - 2; tz <= baseZ + CHUNK_SIZE + 2; tz++) {
      for (let tx = baseX - 2; tx <= baseX + CHUNK_SIZE + 2; tx++) {
        // Keep spawn clear around (0,0)
        if (Math.abs(tx) <= 3 && Math.abs(tz) <= 3) continue;
        if (((tx % 3) + 3) % 3 !== 0 || ((tz % 3) + 3) % 3 !== 0) continue;

        const r = hashCoords(tx, 1, tz, this.seed + 313);
        if (r < 0.89) continue;

        const sy = this.getTerrainHeight(tx, tz);
        if (sy <= SEA_LEVEL + 1 || sy >= 29) continue;

        const isBirch = hashCoords(tx, 2, tz, this.seed + 999) > 0.65;
        const logId = isBirch ? BlockId.BirchLog : BlockId.OakLog;
        const leavesId = isBirch ? BlockId.BirchLeaves : BlockId.OakLeaves;
        const trunkH = 4 + Math.floor(hashCoords(tx, 3, tz, this.seed) * 2);

        // Trunk
        for (let dy = 1; dy <= trunkH; dy++) {
          setLocal(tx - baseX, sy + dy, tz - baseZ, logId);
        }

        // Canopy
        const topY = sy + trunkH;
        for (let dy = -1; dy <= 2; dy++) {
          const radius = dy === 2 ? 1 : 2;
          for (let dz = -radius; dz <= radius; dz++) {
            for (let dx = -radius; dx <= radius; dx++) {
              if (dy === 2 && Math.abs(dx) === 1 && Math.abs(dz) === 1) continue;
              if (dy < 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2 && hashCoords(tx + dx, topY + dy, tz + dz, this.seed) > 0.4) continue;
              const lx = tx + dx - baseX;
              const lz = tz + dz - baseZ;
              const ly = topY + dy;
              if (getLocal(lx, ly, lz) === BlockId.Air) {
                setLocal(lx, ly, lz, leavesId);
              }
            }
          }
        }
      }
    }

    // Apply player edits that belong to this chunk
    this.edits.forEach((blockId, key) => {
      const [ex, ey, ez] = key.split(',').map(Number);
      const ecx = Math.floor(ex / CHUNK_SIZE);
      const ecz = Math.floor(ez / CHUNK_SIZE);
      if (ecx === cx && ecz === cz) {
        const lx = ((ex % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        const lz = ((ez % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
        setLocal(lx, ey, lz, blockId);
      }
    });

    return data;
  }

  public ensureChunk(cx: number, cz: number): Uint8Array {
    const key = this.chunkKey(cx, cz);
    let data = this.chunks.get(key);
    if (!data) {
      data = this.generateChunkData(cx, cz);
      this.chunks.set(key, data);
      this.dirtyChunks.add(key);
    }
    return data;
  }

  public getBlock(wx: number, wy: number, wz: number): BlockId {
    const y = Math.floor(wy);
    if (y < 0 || y >= CHUNK_HEIGHT) return BlockId.Air;
    const x = Math.floor(wx);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const key = this.chunkKey(cx, cz);
    const chunk = this.chunks.get(key);
    if (!chunk) {
      const edited = this.edits.get(this.editKey(x, y, z));
      if (edited !== undefined) return edited;
      return BlockId.Air;
    }
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    return chunk[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] as BlockId;
  }

  public setBlock(wx: number, wy: number, wz: number, id: BlockId): boolean {
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    if (y <= 0 || y >= CHUNK_HEIGHT) return false;

    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.ensureChunk(cx, cz);
    const lx = ((x % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;
    const lz = ((z % CHUNK_SIZE) + CHUNK_SIZE) % CHUNK_SIZE;

    chunk[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] = id;
    this.edits.set(this.editKey(x, y, z), id);
    this.saveEdits();

    this.dirtyChunks.add(this.chunkKey(cx, cz));
    if (lx === 0) this.dirtyChunks.add(this.chunkKey(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1) this.dirtyChunks.add(this.chunkKey(cx + 1, cz));
    if (lz === 0) this.dirtyChunks.add(this.chunkKey(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1) this.dirtyChunks.add(this.chunkKey(cx, cz + 1));

    return true;
  }

  public isSolidAt(wx: number, wy: number, wz: number): boolean {
    const id = this.getBlock(wx, wy, wz);
    return BLOCKS[id]?.solid ?? false;
  }

  private isOpaqueForAO(wx: number, wy: number, wz: number): boolean {
    const id = this.getBlock(wx, wy, wz);
    const def = BLOCKS[id];
    return !!def && def.solid && !def.transparent;
  }

  private computeVertexAO(
    wx: number,
    wy: number,
    wz: number,
    nx: number,
    ny: number,
    nz: number,
    corner: [number, number, number],
    uAxis: [number, number, number],
    vAxis: [number, number, number],
  ): number {
    const sx = uAxis[0] !== 0 ? (corner[0] === 0 ? -1 : 1) : 0;
    const sy = uAxis[1] !== 0 ? (corner[1] === 0 ? -1 : 1) : vAxis[1] !== 0 ? (corner[1] === 0 ? -1 : 1) : 0;
    const sz = uAxis[2] !== 0 ? (corner[2] === 0 ? -1 : 1) : vAxis[2] !== 0 ? (corner[2] === 0 ? -1 : 1) : 0;

    // Step 1 block out along normal, then check side1, side2, and diagonal corner
    const fx = wx + nx;
    const fy = wy + ny;
    const fz = wz + nz;

    const uDirX = uAxis[0] * (uAxis[0] !== 0 ? (corner[0] === 0 ? -1 : 1) : 0);
    const uDirY = uAxis[1] * (uAxis[1] !== 0 ? (corner[1] === 0 ? -1 : 1) : 0);
    const uDirZ = uAxis[2] * (uAxis[2] !== 0 ? (corner[2] === 0 ? -1 : 1) : 0);

    const vDirX = vAxis[0] * (vAxis[0] !== 0 ? (corner[0] === 0 ? -1 : 1) : 0);
    const vDirY = vAxis[1] * (vAxis[1] !== 0 ? (corner[1] === 0 ? -1 : 1) : 0);
    const vDirZ = vAxis[2] * (vAxis[2] !== 0 ? (corner[2] === 0 ? -1 : 1) : 0);

    void sx;
    void sy;
    void sz;

    const side1 = this.isOpaqueForAO(fx + uDirX, fy + uDirY, fz + uDirZ) ? 1 : 0;
    const side2 = this.isOpaqueForAO(fx + vDirX, fy + vDirY, fz + vDirZ) ? 1 : 0;
    const diag = this.isOpaqueForAO(fx + uDirX + vDirX, fy + uDirY + vDirY, fz + uDirZ + vDirZ) ? 1 : 0;

    const occ = side1 && side2 ? 0 : 3 - (side1 + side2 + diag);
    return AO_CURVE[occ];
  }

  public rebuildChunkMesh(cx: number, cz: number) {
    const key = this.chunkKey(cx, cz);
    const data = this.chunks.get(key);
    if (!data) return;

    const existing = this.chunkMeshes.get(key);
    if (existing) {
      if (existing.opaque) {
        this.group.remove(existing.opaque);
        existing.opaque.geometry.dispose();
      }
      if (existing.water) {
        this.group.remove(existing.water);
        existing.water.geometry.dispose();
      }
    }

    const opPos: number[] = [];
    const opNorm: number[] = [];
    const opUv: number[] = [];
    const opCol: number[] = [];
    const opIdx: number[] = [];

    const waPos: number[] = [];
    const waNorm: number[] = [];
    const waUv: number[] = [];
    const waCol: number[] = [];
    const waIdx: number[] = [];

    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;

    for (let y = 0; y < CHUNK_HEIGHT; y++) {
      for (let lz = 0; lz < CHUNK_SIZE; lz++) {
        for (let lx = 0; lx < CHUNK_SIZE; lx++) {
          const id = data[(y * CHUNK_SIZE + lz) * CHUNK_SIZE + lx] as BlockId;
          if (id === BlockId.Air) continue;
          const def = BLOCKS[id];
          if (!def) continue;

          const wx = baseX + lx;
          const wz = baseZ + lz;
          const isWater = id === BlockId.Water;
          const isGlass = id === BlockId.Glass;
          const isLeaves = id === BlockId.OakLeaves || id === BlockId.BirchLeaves;

          for (let f = 0; f < 6; f++) {
            const face = FACES[f];
            const [nx, ny, nz] = face.dir;
            const nId = this.getBlock(wx + nx, y + ny, wz + nz);
            const nDef = BLOCKS[nId];

            if (isWater) {
              if (nId === BlockId.Water || (nDef && nDef.solid && !nDef.transparent)) continue;
            } else if (isGlass) {
              if (nId === BlockId.Glass || (nDef && nDef.solid && !nDef.transparent)) continue;
            } else if (isLeaves) {
              // Render leaf faces unless neighbor is solid opaque
              if (nDef && nDef.solid && !nDef.transparent) continue;
            } else {
              // Solid opaque block: cull only if neighbor is solid & opaque
              if (nDef && nDef.solid && !nDef.transparent) continue;
            }

            const tileIdx =
              face.faceKey === 'top'
                ? def.tiles.top
                : face.faceKey === 'bottom'
                  ? def.tiles.bottom
                  : def.tiles.side;
            const [u0, v0, u1, v1] = getTileUVs(tileIdx);

            const targetPos = isWater || isGlass ? waPos : opPos;
            const targetNorm = isWater || isGlass ? waNorm : opNorm;
            const targetUv = isWater || isGlass ? waUv : opUv;
            const targetCol = isWater || isGlass ? waCol : opCol;
            const targetIdx = isWater || isGlass ? waIdx : opIdx;

            const vStart = targetPos.length / 3;
            const aoVals: [number, number, number, number] = [1, 1, 1, 1];

            for (let c = 0; c < 4; c++) {
              const corner = face.corners[c];
              let cy = y + corner[1];
              if (isWater && corner[1] === 1 && this.getBlock(wx, y + 1, wz) === BlockId.Air) {
                cy -= 0.14;
              }
              targetPos.push(wx + corner[0], cy, wz + corner[2]);
              targetNorm.push(nx, ny, nz);

              const ao =
                isWater || def.emissive
                  ? 1.0
                  : this.computeVertexAO(wx, y, wz, nx, ny, nz, corner, face.uAxis, face.vAxis);
              aoVals[c] = ao;

              const light = def.emissive ? 1.0 : face.shade * ao;
              targetCol.push(light, light, light);
            }

            // UVs matching corner order
            targetUv.push(u0, v0, u1, v0, u1, v1, u0, v1);

            // Flip quad diagonal when needed for smooth AO interpolation
            if (aoVals[0] + aoVals[2] > aoVals[1] + aoVals[3]) {
              targetIdx.push(vStart, vStart + 1, vStart + 2, vStart, vStart + 2, vStart + 3);
            } else {
              targetIdx.push(vStart + 1, vStart + 2, vStart + 3, vStart + 1, vStart + 3, vStart);
            }
          }
        }
      }
    }

    let opaqueMesh: THREE.Mesh | null = null;
    if (opPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(opPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(opNorm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(opUv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(opCol, 3));
      geo.setIndex(opIdx);
      geo.computeBoundingSphere();

      opaqueMesh = new THREE.Mesh(geo, this.opaqueMaterial);
      opaqueMesh.castShadow = true;
      opaqueMesh.receiveShadow = true;
      this.group.add(opaqueMesh);
    }

    let waterMesh: THREE.Mesh | null = null;
    if (waPos.length > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(waPos, 3));
      geo.setAttribute('normal', new THREE.Float32BufferAttribute(waNorm, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(waUv, 2));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(waCol, 3));
      geo.setIndex(waIdx);
      geo.computeBoundingSphere();

      waterMesh = new THREE.Mesh(geo, this.waterMaterial);
      waterMesh.receiveShadow = true;
      waterMesh.renderOrder = 2;
      this.group.add(waterMesh);
    }

    this.chunkMeshes.set(key, { opaque: opaqueMesh, water: waterMesh });
    this.dirtyChunks.delete(key);
  }

  public updateAround(centerX: number, centerZ: number, radiusChunks: number, maxBuildsPerFrame = 3) {
    const pcx = Math.floor(centerX / CHUNK_SIZE);
    const pcz = Math.floor(centerZ / CHUNK_SIZE);

    // Ensure data exists for all chunks in radius
    for (let dz = -radiusChunks; dz <= radiusChunks; dz++) {
      for (let dx = -radiusChunks; dx <= radiusChunks; dx++) {
        if (dx * dx + dz * dz <= radiusChunks * radiusChunks + 2) {
          this.ensureChunk(pcx + dx, pcz + dz);
        }
      }
    }

    // Unload far chunks
    const maxDistSq = (radiusChunks + 2) * (radiusChunks + 2);
    for (const [key, meshes] of this.chunkMeshes.entries()) {
      const [cx, cz] = key.split(',').map(Number);
      const d2 = (cx - pcx) * (cx - pcx) + (cz - pcz) * (cz - pcz);
      if (d2 > maxDistSq) {
        if (meshes.opaque) {
          this.group.remove(meshes.opaque);
          meshes.opaque.geometry.dispose();
        }
        if (meshes.water) {
          this.group.remove(meshes.water);
          meshes.water.geometry.dispose();
        }
        this.chunkMeshes.delete(key);
        this.chunks.delete(key);
        this.dirtyChunks.delete(key);
      }
    }

    // Build dirty chunks prioritized by proximity
    if (this.dirtyChunks.size > 0) {
      const sorted = Array.from(this.dirtyChunks).sort((a, b) => {
        const [ax, az] = a.split(',').map(Number);
        const [bx, bz] = b.split(',').map(Number);
        const da = (ax - pcx) * (ax - pcx) + (az - pcz) * (az - pcz);
        const db = (bx - pcx) * (bx - pcx) + (bz - pcz) * (bz - pcz);
        return da - db;
      });
      const limit = Math.min(maxBuildsPerFrame, sorted.length);
      for (let i = 0; i < limit; i++) {
        const [cx, cz] = sorted[i].split(',').map(Number);
        this.rebuildChunkMesh(cx, cz);
      }
    }
  }

  public buildAllDirty() {
    for (const key of Array.from(this.dirtyChunks)) {
      const [cx, cz] = key.split(',').map(Number);
      this.rebuildChunkMesh(cx, cz);
    }
  }

  // Exact Amanatides-Woo 3D DDA voxel raycast
  public raycast(origin: THREE.Vector3, dir: THREE.Vector3, maxDist = 6.0): RaycastHit | null {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);

    const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
    const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
    const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

    const tDeltaX = stepX !== 0 ? Math.abs(1 / dir.x) : 1e30;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / dir.y) : 1e30;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / dir.z) : 1e30;

    let tMaxX =
      stepX > 0
        ? (x + 1 - origin.x) * tDeltaX
        : stepX < 0
          ? (origin.x - x) * tDeltaX
          : 1e30;
    let tMaxY =
      stepY > 0
        ? (y + 1 - origin.y) * tDeltaY
        : stepY < 0
          ? (origin.y - y) * tDeltaY
          : 1e30;
    let tMaxZ =
      stepZ > 0
        ? (z + 1 - origin.z) * tDeltaZ
        : stepZ < 0
          ? (origin.z - z) * tDeltaZ
          : 1e30;

    let nx = 0;
    let ny = 0;
    let nz = 0;
    let dist = 0;

    for (let i = 0; i < 64; i++) {
      if (dist > maxDist) break;
      const id = this.getBlock(x, y, z);
      const def = BLOCKS[id];
      if (def && def.solid) {
        return { x, y, z, nx, ny, nz, blockId: id, distance: dist };
      }

      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          dist = tMaxX;
          x += stepX;
          tMaxX += tDeltaX;
          nx = -stepX;
          ny = 0;
          nz = 0;
        } else {
          dist = tMaxZ;
          z += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      } else {
        if (tMaxY < tMaxZ) {
          dist = tMaxY;
          y += stepY;
          tMaxY += tDeltaY;
          nx = 0;
          ny = -stepY;
          nz = 0;
        } else {
          dist = tMaxZ;
          z += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0;
          ny = 0;
          nz = -stepZ;
        }
      }
    }

    return null;
  }

  public dispose() {
    for (const meshes of this.chunkMeshes.values()) {
      if (meshes.opaque) {
        this.group.remove(meshes.opaque);
        meshes.opaque.geometry.dispose();
      }
      if (meshes.water) {
        this.group.remove(meshes.water);
        meshes.water.geometry.dispose();
      }
    }
    this.chunkMeshes.clear();
    this.chunks.clear();
    this.dirtyChunks.clear();
  }
}
