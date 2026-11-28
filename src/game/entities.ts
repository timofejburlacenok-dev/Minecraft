import * as THREE from 'three';
import { BLOCKS, BlockId } from './blocks';
import { mulberry32 } from './noise';
import { VoxelWorld } from './world';

// Pre-allocated math helpers outside render loop
const _mat4 = new THREE.Matrix4();
const _quat = new THREE.Quaternion();
const _pos = new THREE.Vector3();
const _scale = new THREE.Vector3();
const _color = new THREE.Color();

export type MobKind = 'sheep' | 'pig';

export interface VoxelMob {
  kind: MobKind;
  root: THREE.Group;
  head: THREE.Group;
  legs: THREE.Mesh[];
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  yaw: number;
  targetYaw: number;
  walkPhase: number;
  thinkTimer: number;
  isMoving: boolean;
  onGround: boolean;
}

// Composite 8-10 part procedural voxel animal (bottom-center pivot grounded at y=0)
export function createMobModel(kind: MobKind): Omit<VoxelMob, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'yaw' | 'targetYaw' | 'walkPhase' | 'thinkTimer' | 'isMoving' | 'onGround'> {
  const root = new THREE.Group();
  const legs: THREE.Mesh[] = [];

  const woolMat = new THREE.MeshStandardMaterial({
    color: kind === 'sheep' ? 0xf4f4f0 : 0xf4a9b8,
    roughness: kind === 'sheep' ? 0.92 : 0.65,
    metalness: 0.0,
  });
  const skinMat = new THREE.MeshStandardMaterial({
    color: kind === 'sheep' ? 0xe7cbb3 : 0xf7b9c6,
    roughness: 0.65,
    metalness: 0.0,
  });
  const darkMat = new THREE.MeshStandardMaterial({
    color: 0x1f2428,
    roughness: 0.35,
    metalness: 0.1,
  });
  const snoutMat = new THREE.MeshStandardMaterial({
    color: kind === 'sheep' ? 0xd9b398 : 0xe27a90,
    roughness: 0.55,
    metalness: 0.0,
  });

  // 1. Primary torso (bottom-center grounded above 0.42 leg height)
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.98), woolMat);
  torso.position.set(0, 0.7, 0);
  torso.castShadow = true;
  torso.receiveShadow = true;
  root.add(torso);

  // 2. Secondary back/saddle tuft or belly core
  const belly = new THREE.Mesh(
    new THREE.BoxGeometry(0.56, 0.14, 0.84),
    kind === 'sheep' ? skinMat : snoutMat,
  );
  belly.position.set(0, 0.44, 0);
  root.add(belly);

  // 3–6. Four articulated legs (pivoted at hip y = 0.44)
  const legGeo = new THREE.BoxGeometry(0.18, 0.44, 0.18);
  legGeo.translate(0, -0.22, 0);
  const legOffsets: [number, number][] = [
    [-0.2, 0.32],
    [0.2, 0.32],
    [-0.2, -0.32],
    [0.2, -0.32],
  ];
  for (const [lx, lz] of legOffsets) {
    const leg = new THREE.Mesh(legGeo, kind === 'sheep' ? skinMat : woolMat);
    leg.position.set(lx, 0.44, lz);
    leg.castShadow = true;
    root.add(leg);
    legs.push(leg);
  }

  // 7. Tail accent
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.14), woolMat);
  tail.position.set(0, 0.78, -0.54);
  root.add(tail);

  // 8–11. Composite Head Group (head + ears + snout + eyes)
  const head = new THREE.Group();
  head.position.set(0, 0.88, 0.52);

  const skull = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.42), skinMat);
  skull.position.set(0, 0, 0.14);
  skull.castShadow = true;
  head.add(skull);

  const snout = new THREE.Mesh(
    new THREE.BoxGeometry(kind === 'sheep' ? 0.24 : 0.22, 0.16, 0.12),
    snoutMat,
  );
  snout.position.set(0, -0.06, 0.38);
  head.add(snout);

  const earGeo = new THREE.BoxGeometry(0.12, 0.12, 0.08);
  const leftEar = new THREE.Mesh(earGeo, snoutMat);
  leftEar.position.set(-0.24, 0.08, 0.14);
  const rightEar = new THREE.Mesh(earGeo, snoutMat);
  rightEar.position.set(0.24, 0.08, 0.14);
  head.add(leftEar, rightEar);

  const eyeGeo = new THREE.BoxGeometry(0.07, 0.07, 0.04);
  const leftEye = new THREE.Mesh(eyeGeo, darkMat);
  leftEye.position.set(-0.12, 0.05, 0.35);
  const rightEye = new THREE.Mesh(eyeGeo, darkMat);
  rightEye.position.set(0.12, 0.05, 0.35);
  head.add(leftEye, rightEye);

  root.add(head);

  return { kind, root, head, legs };
}

export function spawnMobs(world: VoxelWorld, seed: number, count = 8): VoxelMob[] {
  const rng = mulberry32(seed + 505);
  const mobs: VoxelMob[] = [];

  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + rng() * 0.4;
    const dist = 7 + rng() * 14;
    const x = Math.round(Math.cos(angle) * dist) + 0.5;
    const z = Math.round(Math.sin(angle) * dist) + 0.5;
    const sy = world.getTerrainHeight(Math.floor(x), Math.floor(z));
    if (sy <= 18) continue;

    const kind: MobKind = i % 2 === 0 ? 'sheep' : 'pig';
    const model = createMobModel(kind);
    const y = sy + 1;
    model.root.position.set(x, y, z);

    mobs.push({
      ...model,
      x,
      y,
      z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: rng() * Math.PI * 2,
      targetYaw: rng() * Math.PI * 2,
      walkPhase: rng() * 10,
      thinkTimer: 1 + rng() * 3,
      isMoving: rng() > 0.35,
      onGround: true,
    });
  }
  return mobs;
}

export function updateMobs(mobs: VoxelMob[], world: VoxelWorld, dt: number) {
  for (const mob of mobs) {
    mob.thinkTimer -= dt;
    if (mob.thinkTimer <= 0) {
      mob.thinkTimer = 1.8 + Math.random() * 3.0;
      mob.isMoving = Math.random() > 0.35;
      mob.targetYaw = mob.yaw + (Math.random() - 0.5) * Math.PI * 1.4;
    }

    // Smooth yaw turn
    let diff = mob.targetYaw - mob.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    mob.yaw += diff * Math.min(1, dt * 4.5);

    const speed = mob.isMoving ? 1.55 : 0;
    const fx = Math.sin(mob.yaw);
    const fz = Math.cos(mob.yaw);

    const nextX = mob.x + fx * speed * dt;
    const nextZ = mob.z + fz * speed * dt;

    // Check horizontal block collision & auto-hop 1-block ledges
    const footY = Math.floor(mob.y + 0.05);
    const blockedAtFeet = world.isSolidAt(nextX, footY, nextZ);
    const blockedAbove = world.isSolidAt(nextX, footY + 1, nextZ);
    const waterAhead = world.getBlock(nextX, footY - 1, nextZ) === BlockId.Water;

    if (waterAhead) {
      mob.targetYaw += Math.PI * 0.75;
    } else if (blockedAtFeet && !blockedAbove && mob.onGround) {
      mob.vy = 5.4;
      mob.onGround = false;
    } else if (!blockedAtFeet && !blockedAbove) {
      mob.x = nextX;
      mob.z = nextZ;
    } else if (blockedAtFeet && blockedAbove) {
      mob.targetYaw += Math.PI * 0.65;
    }

    // Gravity
    mob.vy -= 18 * dt;
    const nextY = mob.y + mob.vy * dt;
    if (mob.vy <= 0 && world.isSolidAt(mob.x, Math.floor(nextY), mob.z)) {
      mob.y = Math.floor(nextY) + 1;
      mob.vy = 0;
      mob.onGround = true;
    } else {
      mob.y = nextY;
      mob.onGround = false;
    }

    mob.root.position.set(mob.x, mob.y, mob.z);
    mob.root.rotation.y = mob.yaw;

    // Leg & head animation
    if (mob.isMoving && mob.onGround) {
      mob.walkPhase += dt * 7.5;
      const swing = Math.sin(mob.walkPhase) * 0.55;
      mob.legs[0].rotation.x = swing;
      mob.legs[1].rotation.x = -swing;
      mob.legs[2].rotation.x = -swing;
      mob.legs[3].rotation.x = swing;
      mob.head.rotation.x = Math.sin(mob.walkPhase * 0.5) * 0.06;
    } else {
      for (const leg of mob.legs) {
        leg.rotation.x *= 0.85;
      }
      mob.head.rotation.x = Math.sin(performance.now() * 0.002 + mob.x) * 0.08;
    }
  }
}

// Composite 6-part First-Person Hand + Held Block/Tool attached to Camera
export interface FirstPersonRig {
  root: THREE.Group;
  heldBlockMesh: THREE.Mesh;
  pickaxeGroup: THREE.Group;
  setSelectedBlock: (blockId: BlockId) => void;
}

export function createFirstPersonRig(atlasMaterial: THREE.MeshStandardMaterial): FirstPersonRig {
  const root = new THREE.Group();
  root.position.set(0.46, -0.38, -0.58);

  // Forearm + sleeve
  const armGroup = new THREE.Group();
  armGroup.rotation.set(0.35, -0.28, 0.16);

  const skinMat = new THREE.MeshStandardMaterial({ color: 0xd9a17c, roughness: 0.75, metalness: 0.0 });
  const sleeveMat = new THREE.MeshStandardMaterial({ color: 0x258796, roughness: 0.85, metalness: 0.0 });

  const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), skinMat);
  forearm.position.set(0, -0.02, 0);
  const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.155, 0.16, 0.155), sleeveMat);
  sleeve.position.set(0, -0.14, 0);
  armGroup.add(forearm, sleeve);
  root.add(armGroup);

  // Held mini block (6-sided box)
  const heldBlockMesh = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.22), atlasMaterial);
  heldBlockMesh.position.set(-0.08, 0.14, -0.06);
  heldBlockMesh.rotation.set(0.2, 0.65, -0.1);
  root.add(heldBlockMesh);

  // Composite Diamond Pickaxe (handle + collar + 2 crystal blades)
  const pickaxeGroup = new THREE.Group();
  pickaxeGroup.position.set(-0.08, 0.16, -0.06);
  pickaxeGroup.rotation.set(-0.3, 0.2, 0.35);

  const woodMat = new THREE.MeshStandardMaterial({ color: 0x7c532c, roughness: 0.82, metalness: 0.0 });
  const gemMat = new THREE.MeshStandardMaterial({ color: 0x38e4e8, roughness: 0.22, metalness: 0.45 });

  const handle = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.34, 0.04), woodMat);
  const collar = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.055, 0.055), gemMat);
  collar.position.set(0, 0.15, 0);
  const bladeLeft = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.04), gemMat);
  bladeLeft.position.set(-0.09, 0.12, 0);
  bladeLeft.rotation.z = 0.3;
  const bladeRight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.045, 0.04), gemMat);
  bladeRight.position.set(0.09, 0.12, 0);
  bladeRight.rotation.z = -0.3;

  pickaxeGroup.add(handle, collar, bladeLeft, bladeRight);
  pickaxeGroup.visible = false;
  root.add(pickaxeGroup);

  const setSelectedBlock = (blockId: BlockId) => {
    const def = BLOCKS[blockId];
    if (!def || blockId === BlockId.Air) {
      heldBlockMesh.visible = false;
      pickaxeGroup.visible = true;
      return;
    }
    heldBlockMesh.visible = true;
    pickaxeGroup.visible = false;
    //Tint held preview mesh with block's primary color approximation
    (heldBlockMesh.material as THREE.MeshStandardMaterial) = new THREE.MeshStandardMaterial({
      color: new THREE.Color(def.previewTopColor),
      roughness: def.id === BlockId.Glass ? 0.15 : 0.78,
      metalness: def.id === BlockId.IronOre || def.id === BlockId.DiamondOre ? 0.25 : 0.0,
      transparent: def.transparent,
      opacity: def.id === BlockId.Glass ? 0.65 : 1,
      emissive: def.emissive ? new THREE.Color(0xfacc15) : new THREE.Color(0x000000),
      emissiveIntensity: def.emissive ? 0.5 : 0,
    });
  };

  return { root, heldBlockMesh, pickaxeGroup, setSelectedBlock };
}

// Pooled 3D Voxel Particle Burst (zero GC in loop)
const MAX_PARTICLES = 160;

interface ParticleData {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  rot: number;
  scale: number;
  color: THREE.Color;
}

export class ParticlePool {
  public readonly mesh: THREE.InstancedMesh;
  private particles: ParticleData[] = [];

  constructor() {
    const geo = new THREE.BoxGeometry(0.15, 0.15, 0.15);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.8,
      metalness: 0.0,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX_PARTICLES);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        life: 0,
        maxLife: 1,
        rot: 0,
        scale: 0,
        color: new THREE.Color(0xffffff),
      });
      _scale.set(0, 0, 0);
      _pos.set(0, -999, 0);
      _mat4.compose(_pos, _quat.identity(), _scale);
      this.mesh.setMatrixAt(i, _mat4);
      this.mesh.setColorAt(i, _color.setHex(0xffffff));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public emitBlockBurst(wx: number, wy: number, wz: number, blockId: BlockId, count = 14) {
    const def = BLOCKS[blockId];
    if (!def) return;
    let spawned = 0;

    for (let i = 0; i < MAX_PARTICLES && spawned < count; i++) {
      const p = this.particles[i];
      if (p.active) continue;
      p.active = true;
      p.x = wx + 0.15 + Math.random() * 0.7;
      p.y = wy + 0.15 + Math.random() * 0.7;
      p.z = wz + 0.15 + Math.random() * 0.7;
      p.vx = (Math.random() - 0.5) * 4.5;
      p.vy = 2.0 + Math.random() * 3.8;
      p.vz = (Math.random() - 0.5) * 4.5;
      p.life = 0.45 + Math.random() * 0.35;
      p.maxLife = p.life;
      p.rot = Math.random() * Math.PI * 2;
      p.scale = 0.65 + Math.random() * 0.65;
      const pick = Math.random();
      p.color.set(pick > 0.5 ? def.previewTopColor : def.previewLeftColor);
      this.mesh.setColorAt(i, p.color);
      spawned++;
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  public update(dt: number) {
    let anyChanged = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyChanged = true;

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _scale.set(0, 0, 0);
        _pos.set(0, -999, 0);
        _mat4.compose(_pos, _quat.identity(), _scale);
        this.mesh.setMatrixAt(i, _mat4);
        continue;
      }

      p.vy -= 16 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.rot += dt * 8;

      const s = p.scale * Math.min(1, (p.life / p.maxLife) * 1.4);
      _pos.set(p.x, p.y, p.z);
      _quat.setFromAxisAngle(_color as unknown as THREE.Vector3, 0); // reuse identity
      _quat.set(Math.sin(p.rot * 0.5), Math.cos(p.rot * 0.3) * 0.3, 0, Math.cos(p.rot * 0.5)).normalize();
      _scale.set(s, s, s);
      _mat4.compose(_pos, _quat, _scale);
      this.mesh.setMatrixAt(i, _mat4);
    }

    if (anyChanged) {
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

// Sky Rig: Sun, Moon, Stars, and Drifting Voxel Clouds
export class SkyRig {
  public readonly group = new THREE.Group();
  private sunMesh: THREE.Mesh;
  private moonMesh: THREE.Mesh;
  private stars: THREE.Points;
  private cloudMesh: THREE.InstancedMesh;
  private cloudCoords: { x: number; y: number; z: number; sx: number; sz: number }[] = [];

  constructor() {
    // Voxel Sun
    this.sunMesh = new THREE.Mesh(
      new THREE.BoxGeometry(10, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xfff3b0, fog: false }),
    );
    this.group.add(this.sunMesh);

    // Voxel Moon
    this.moonMesh = new THREE.Mesh(
      new THREE.BoxGeometry(7, 7, 7),
      new THREE.MeshBasicMaterial({ color: 0xe2e8f0, fog: false }),
    );
    this.group.add(this.moonMesh);

    // Starfield
    const starCount = 220;
    const starPos = new Float32Array(starCount * 3);
    const rng = mulberry32(888);
    for (let i = 0; i < starCount; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = rng() * Math.PI * 0.45;
      const r = 135;
      starPos[i * 3] = Math.cos(theta) * Math.cos(phi) * r;
      starPos[i * 3 + 1] = Math.sin(phi) * r;
      starPos[i * 3 + 2] = Math.sin(theta) * Math.cos(phi) * r;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 1.4,
      transparent: true,
      opacity: 0,
      fog: false,
    });
    this.stars = new THREE.Points(starGeo, starMat);
    this.group.add(this.stars);

    // Drifting Voxel Clouds
    const cloudCount = 26;
    const cloudGeo = new THREE.BoxGeometry(1, 1.4, 1);
    const cloudMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.85,
      fog: true,
    });
    this.cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, cloudCount);
    this.cloudMesh.frustumCulled = false;

    for (let i = 0; i < cloudCount; i++) {
      this.cloudCoords.push({
        x: (rng() - 0.5) * 180,
        y: 44 + rng() * 5,
        z: (rng() - 0.5) * 180,
        sx: 6 + rng() * 12,
        sz: 4 + rng() * 8,
      });
    }
    this.group.add(this.cloudMesh);
  }

  public update(playerX: number, playerZ: number, dayProgress: number, elapsed: number) {
    this.group.position.set(playerX, 0, playerZ);
    const angle = dayProgress * Math.PI * 2; // 0 = sunrise, 0.25 = noon, 0.5 = sunset, 0.75 = midnight
    const orbitR = 115;

    this.sunMesh.position.set(Math.cos(angle) * orbitR, Math.sin(angle) * orbitR, -25);
    this.sunMesh.lookAt(playerX, 0, playerZ);

    this.moonMesh.position.set(-Math.cos(angle) * orbitR, -Math.sin(angle) * orbitR, 25);
    this.moonMesh.lookAt(playerX, 0, playerZ);

    const nightFactor = Math.max(0, Math.min(1, (-Math.sin(angle) + 0.15) * 1.4));
    (this.stars.material as THREE.PointsMaterial).opacity = nightFactor * 0.9;

    const cloudBrightness = 0.28 + 0.72 * (1 - nightFactor);
    (this.cloudMesh.material as THREE.MeshBasicMaterial).color.setRGB(
      cloudBrightness,
      cloudBrightness,
      cloudBrightness + nightFactor * 0.08,
    );

    for (let i = 0; i < this.cloudCoords.length; i++) {
      const c = this.cloudCoords[i];
      const cx = ((c.x + elapsed * 0.85 + 90) % 180) - 90;
      _pos.set(cx, c.y, c.z);
      _quat.identity();
      _scale.set(c.sx, 1, c.sz);
      _mat4.compose(_pos, _quat, _scale);
      this.cloudMesh.setMatrixAt(i, _mat4);
    }
    this.cloudMesh.instanceMatrix.needsUpdate = true;
  }

  public dispose() {
    this.sunMesh.geometry.dispose();
    (this.sunMesh.material as THREE.Material).dispose();
    this.moonMesh.geometry.dispose();
    (this.moonMesh.material as THREE.Material).dispose();
    this.stars.geometry.dispose();
    (this.stars.material as THREE.Material).dispose();
    this.cloudMesh.geometry.dispose();
    (this.cloudMesh.material as THREE.Material).dispose();
  }
}
