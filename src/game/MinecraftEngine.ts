import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { BLOCKS, BlockId, DEFAULT_HOTBAR } from './blocks';
import { soundEngine } from './audio';
import {
  FirstPersonRig,
  ParticlePool,
  SkyRig,
  VoxelMob,
  createFirstPersonRig,
  spawnMobs,
  updateMobs,
} from './entities';
import { AtlasBundle, createVoxelAtlas, getBlockIconUrl } from './textures';
import { CHUNK_HEIGHT, RaycastHit, VoxelWorld } from './world';

export type GameScreen = 'title' | 'playing' | 'paused' | 'inventory' | 'gameover';
export type GameMode = 'survival' | 'creative';

export interface InventorySlot {
  blockId: BlockId;
  count: number;
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  oxygen: number;
  maxOxygen: number;
  mode: GameMode;
  flying: boolean;
  isSubmerged: boolean;
  pointerLocked: boolean;
  dayNumber: number;
  timeLabel: string;
  dayProgress: number;
  selectedSlot: number;
  hotbar: InventorySlot[];
  bag: InventorySlot[];
  targetBlockName: string | null;
  breakProgress: number;
  blocksMined: number;
  blocksPlaced: number;
  coords: { x: number; y: number; z: number };
}

// Pre-allocated math helpers outside render loop
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _skyDay = new THREE.Color(0x7cc4ff);
const _skyNoon = new THREE.Color(0x8fd3ff);
const _skySunset = new THREE.Color(0xe88a5a);
const _skyNight = new THREE.Color(0x0b1326);
const _skyWater = new THREE.Color(0x164a7a);
const _skyCur = new THREE.Color();
const _sunWarm = new THREE.Color(0xfff1d0);
const _sunSunset = new THREE.Color(0xff9c59);
const _sunMoon = new THREE.Color(0x7d9bd6);

export class MinecraftEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;

  private atlas: AtlasBundle;
  private opaqueMaterial: THREE.MeshStandardMaterial;
  private waterMaterial: THREE.MeshStandardMaterial;
  private world: VoxelWorld;
  private skyRig: SkyRig;
  private particles: ParticlePool;
  private mobs: VoxelMob[] = [];
  private fpRig: FirstPersonRig;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private fog: THREE.Fog;

  private highlightBox: THREE.LineSegments;
  private crackMesh: THREE.Mesh;
  private crackMaterial: THREE.MeshBasicMaterial;

  // Game State
  private screen: GameScreen = 'title';
  private mode: GameMode = 'survival';
  private renderDistanceChunks = 4;
  private mouseSensitivity = 0.0022;
  private seed: number;

  // Player Physics State
  private px = 0.5;
  private py = 28;
  private pz = 0.5;
  private vx = 0;
  private vy = 0;
  private vz = 0;
  private yaw = 0.35;
  private pitch = -0.15;
  private onGround = false;
  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private lastSpaceTime = 0;
  private flying = false;
  private health = 20;
  private maxHealth = 20;
  private oxygen = 10;
  private maxOxygen = 10;
  private fallStartY = 0;
  private wasInAir = false;
  private walkBobPhase = 0;
  private stepCooldown = 0;
  private shakeIntensity = 0;
  private hitstopTimer = 0;

  // Arm & Mining State
  private armSwing = 0;
  private miningTarget: { x: number; y: number; z: number } | null = null;
  private miningElapsed = 0;
  private hitSoundCooldown = 0;
  private creativeActionCooldown = 0;
  private currentHit: RaycastHit | null = null;

  // Time & Stats
  private dayProgress = 0.22; // Start at bright morning
  private dayNumber = 1;
  private elapsed = 0;
  private blocksMined = 0;
  private blocksPlaced = 0;

  // Inventory
  private selectedSlot = 0;
  private hotbar: InventorySlot[] = [];
  private bag: InventorySlot[] = [];

  // Input State
  private keys = new Set<string>();
  private mouseLeftDown = false;
  private mouseRightDown = false;
  private isDraggingLook = false;
  private lastDragX = 0;
  private lastDragY = 0;
  private pointerLocked = false;
  private pointerLockSupported = true;

  // Loop & Callbacks
  private frameId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private hudSyncTimer = 0;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private onScreenChange: (screen: GameScreen) => void;

  constructor(
    container: HTMLElement,
    initialSeed: number,
    onHudUpdate: (snapshot: HudSnapshot) => void,
    onScreenChange: (screen: GameScreen) => void,
  ) {
    this.container = container;
    this.seed = initialSeed;
    this.onHudUpdate = onHudUpdate;
    this.onScreenChange = onScreenChange;

    // 1. Detect software WebGL per Three.js skill directive
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    // 2. Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // 3. Scene, Camera, RoomEnvironment PMREM
    this.scene = new THREE.Scene();
    this.scene.background = _skyNoon.clone();
    this.fog = new THREE.Fog(_skyNoon.getHex(), 32, 68);
    this.scene.fog = this.fog;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(72, w / h, 0.1, 190);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // 4. Lighting Rig (Warm key sun + Cool sky/ground hemisphere)
    this.hemiLight = new THREE.HemisphereLight(0xaad8ff, 0x5c4734, 0.72);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff1d0, 1.45);
    this.sunLight.castShadow = !this.isSoftwareGl;
    this.sunLight.shadow.mapSize.width = 1024;
    this.sunLight.shadow.mapSize.height = 1024;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 110;
    const d = 30;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 5. Procedural Textures & Materials
    this.atlas = createVoxelAtlas();
    // Pre-warm block preview icon cache
    Object.keys(BLOCKS).forEach((k) => {
      const id = Number(k) as BlockId;
      if (id !== BlockId.Air) getBlockIconUrl(id, this.atlas.atlasCanvas);
    });

    this.opaqueMaterial = new THREE.MeshStandardMaterial({
      map: this.atlas.colorTexture,
      emissiveMap: this.atlas.emissiveTexture,
      emissive: new THREE.Color(0xffffff),
      emissiveIntensity: 1.1,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.04,
      alphaTest: 0.45,
      side: THREE.FrontSide,
    });

    this.waterMaterial = new THREE.MeshStandardMaterial({
      map: this.atlas.colorTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.82,
      roughness: 0.16,
      metalness: 0.12,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // 6. World, Sky, Particles, Mobs, First-person arm
    this.world = new VoxelWorld(this.seed, this.opaqueMaterial, this.waterMaterial);
    this.scene.add(this.world.group);

    this.skyRig = new SkyRig();
    this.scene.add(this.skyRig.group);

    this.particles = new ParticlePool();
    this.scene.add(this.particles.mesh);

    this.fpRig = createFirstPersonRig(this.opaqueMaterial);
    this.camera.add(this.fpRig.root);

    // 7. Block Target Wireframe & Break Crack Overlay
    const edgeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    this.highlightBox = new THREE.LineSegments(
      edgeGeo,
      new THREE.LineBasicMaterial({ color: 0x09090b, transparent: true, opacity: 0.82 }),
    );
    this.highlightBox.visible = false;
    this.scene.add(this.highlightBox);

    this.crackMaterial = new THREE.MeshBasicMaterial({
      map: this.atlas.crackTextures[0],
      transparent: true,
      depthTest: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.crackMesh = new THREE.Mesh(new THREE.BoxGeometry(1.008, 1.008, 1.008), this.crackMaterial);
    this.crackMesh.visible = false;
    this.scene.add(this.crackMesh);

    // 8. Initialize Inventory, Spawn, Chunks, Mobs
    this.resetInventory();
    this.buildInitialWorld();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.pushHudSnapshot();
    this.startLoop();
  }

  public getAtlasCanvas(): HTMLCanvasElement {
    return this.atlas.atlasCanvas;
  }

  private resetInventory() {
    this.hotbar = DEFAULT_HOTBAR.map((s) => ({ ...s }));
    this.bag = [];
    this.selectedSlot = 0;
    this.fpRig.setSelectedBlock(this.hotbar[0]?.blockId ?? BlockId.Air);
  }

  private buildInitialWorld() {
    // Generate chunks around spawn synchronously so title pan & spawn are immediately lush
    this.world.updateAround(0, 0, this.renderDistanceChunks, 100);
    this.world.buildAllDirty();

    const sy = this.world.getTerrainHeight(0, 0);
    this.px = 0.5;
    this.pz = 0.5;
    this.py = Math.max(sy + 1.1, 20);
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.health = this.maxHealth;
    this.oxygen = this.maxOxygen;

    // Clear old mobs & spawn new ones
    for (const m of this.mobs) {
      this.scene.remove(m.root);
    }
    this.mobs = spawnMobs(this.world, this.seed, 8);
    for (const m of this.mobs) {
      this.scene.add(m.root);
    }
  }

  public regenerateWorld(newSeed: number) {
    this.seed = newSeed;
    this.scene.remove(this.world.group);
    this.world.dispose();
    this.world = new VoxelWorld(this.seed, this.opaqueMaterial, this.waterMaterial);
    this.scene.add(this.world.group);
    this.resetInventory();
    this.blocksMined = 0;
    this.blocksPlaced = 0;
    this.dayNumber = 1;
    this.dayProgress = 0.22;
    this.buildInitialWorld();
    this.pushHudSnapshot();
  }

  public setScreen(screen: GameScreen) {
    this.screen = screen;
    this.keys.clear();
    this.mouseLeftDown = false;
    this.mouseRightDown = false;
    this.isDraggingLook = false;
    this.fpRig.root.visible = screen === 'playing';
    if (screen !== 'playing' && document.pointerLockElement === this.renderer.domElement) {
      document.exitPointerLock?.();
    }
    if (screen === 'playing') {
      this.tryRequestPointerLock();
    }
    this.pushHudSnapshot();
  }

  public tryRequestPointerLock() {
    if (!this.pointerLockSupported || this.screen !== 'playing') return;
    try {
      const res = this.renderer.domElement.requestPointerLock?.() as unknown as Promise<void> | undefined;
      if (res && typeof res.catch === 'function') {
        res.catch(() => {
          this.pointerLockSupported = false;
        });
      }
    } catch {
      this.pointerLockSupported = false;
    }
  }

  public setMode(mode: GameMode) {
    this.mode = mode;
    if (mode === 'survival') {
      this.flying = false;
    }
    this.pushHudSnapshot();
  }

  public setTimePreset(preset: 'morning' | 'noon' | 'sunset' | 'night') {
    this.dayProgress =
      preset === 'morning' ? 0.14 : preset === 'noon' ? 0.26 : preset === 'sunset' ? 0.5 : 0.78;
    this.pushHudSnapshot();
  }

  public setRenderDistance(chunks: number) {
    this.renderDistanceChunks = Math.max(3, Math.min(6, chunks));
    this.fog.far = this.renderDistanceChunks * 16 + 4;
    this.fog.near = this.fog.far * 0.45;
  }

  public setSensitivity(val: number) {
    this.mouseSensitivity = val;
  }

  public selectSlot(idx: number) {
    if (idx < 0 || idx >= 9) return;
    this.selectedSlot = idx;
    this.fpRig.setSelectedBlock(this.hotbar[idx]?.blockId ?? BlockId.Air);
    soundEngine.playClick();
    this.pushHudSnapshot();
  }

  public assignHotbarBlock(slotIdx: number, blockId: BlockId, count = 64) {
    if (slotIdx < 0 || slotIdx >= 9) return;
    this.hotbar[slotIdx] = { blockId, count };
    if (slotIdx === this.selectedSlot) {
      this.fpRig.setSelectedBlock(blockId);
    }
    soundEngine.playClick();
    this.pushHudSnapshot();
  }

  public addItem(blockId: BlockId, count = 1): boolean {
    if (blockId === BlockId.Air) return false;
    // 1. Try existing stack in hotbar
    for (const s of this.hotbar) {
      if (s.blockId === blockId && s.count < 64) {
        const take = Math.min(64 - s.count, count);
        s.count += take;
        count -= take;
        if (count <= 0) return true;
      }
    }
    // 2. Try existing stack in bag
    for (const s of this.bag) {
      if (s.blockId === blockId && s.count < 64) {
        const take = Math.min(64 - s.count, count);
        s.count += take;
        count -= take;
        if (count <= 0) return true;
      }
    }
    // 3. Empty hotbar slot
    for (let i = 0; i < this.hotbar.length; i++) {
      if (this.hotbar[i].blockId === BlockId.Air || this.hotbar[i].count <= 0) {
        this.hotbar[i] = { blockId, count };
        if (i === this.selectedSlot) this.fpRig.setSelectedBlock(blockId);
        return true;
      }
    }
    // 4. Push to bag
    this.bag.push({ blockId, count });
    return true;
  }

  public getItemCount(blockId: BlockId): number {
    let total = 0;
    for (const s of this.hotbar) if (s.blockId === blockId) total += s.count;
    for (const s of this.bag) if (s.blockId === blockId) total += s.count;
    return total;
  }

  public consumeItem(blockId: BlockId, count: number): boolean {
    if (this.mode === 'creative') return true;
    if (this.getItemCount(blockId) < count) return false;
    let remaining = count;
    for (let i = 0; i < this.hotbar.length && remaining > 0; i++) {
      if (this.hotbar[i].blockId === blockId) {
        const take = Math.min(this.hotbar[i].count, remaining);
        this.hotbar[i].count -= take;
        remaining -= take;
        if (this.hotbar[i].count <= 0) {
          this.hotbar[i] = { blockId: BlockId.Air, count: 0 };
          if (i === this.selectedSlot) this.fpRig.setSelectedBlock(BlockId.Air);
        }
      }
    }
    for (let i = this.bag.length - 1; i >= 0 && remaining > 0; i--) {
      if (this.bag[i].blockId === blockId) {
        const take = Math.min(this.bag[i].count, remaining);
        this.bag[i].count -= take;
        remaining -= take;
        if (this.bag[i].count <= 0) {
          this.bag.splice(i, 1);
        }
      }
    }
    this.pushHudSnapshot();
    return true;
  }

  public respawnPlayer() {
    const sy = this.world.getTerrainHeight(0, 0);
    this.px = 0.5;
    this.pz = 0.5;
    this.py = Math.max(sy + 1.5, 21);
    this.vx = 0;
    this.vy = 0;
    this.vz = 0;
    this.health = this.maxHealth;
    this.oxygen = this.maxOxygen;
    this.wasInAir = false;
    this.setScreen('playing');
    this.onScreenChange('playing');
  }

  private bindEvents() {
    const canvas = this.renderer.domElement;

    const onResize = () => {
      if (this.disposed) return;
      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        if (this.screen === 'playing') {
          this.setScreen('paused');
          this.onScreenChange('paused');
        } else if (this.screen === 'paused' || this.screen === 'inventory') {
          this.setScreen('playing');
          this.onScreenChange('playing');
        }
        return;
      }

      if (e.code === 'KeyE') {
        if (this.screen === 'playing') {
          this.setScreen('inventory');
          this.onScreenChange('inventory');
        } else if (this.screen === 'inventory') {
          this.setScreen('playing');
          this.onScreenChange('playing');
        }
        return;
      }

      if (this.screen !== 'playing') return;

      if (e.code.startsWith('Digit')) {
        const num = Number(e.code.replace('Digit', ''));
        if (num >= 1 && num <= 9) {
          this.selectSlot(num - 1);
        }
      }

      if (e.code === 'KeyF') {
        if (this.mode === 'creative') {
          this.flying = !this.flying;
          this.vy = 0;
          soundEngine.playClick();
          this.pushHudSnapshot();
        }
      }

      if (e.code === 'KeyR') {
        // Trackpad-friendly place block shortcut
        this.tryPlaceBlock();
      }

      if (e.code === 'Space' && !this.keys.has('Space')) {
        this.jumpBufferTimer = 0.14;
        const now = performance.now();
        if (this.mode === 'creative' && now - this.lastSpaceTime < 280) {
          this.flying = !this.flying;
          this.vy = 0;
          this.jumpBufferTimer = 0;
          this.pushHudSnapshot();
        }
        this.lastSpaceTime = now;
      }

      this.keys.add(e.code);
    };

    const onKeyUp = (e: KeyboardEvent) => {
      this.keys.delete(e.code);
    };

    const onBlur = () => {
      this.keys.clear();
      this.mouseLeftDown = false;
      this.mouseRightDown = false;
      this.isDraggingLook = false;
    };

    const onPointerLockChange = () => {
      this.pointerLocked = document.pointerLockElement === canvas;
      this.pushHudSnapshot();
    };

    const onPointerLockError = () => {
      this.pointerLockSupported = false;
      this.pointerLocked = false;
    };

    const onMouseDown = (e: MouseEvent) => {
      if (this.screen !== 'playing') return;
      if (e.target !== canvas) return;

      if (!this.pointerLocked && this.pointerLockSupported) {
        this.tryRequestPointerLock();
      }

      if (e.button === 0) {
        this.mouseLeftDown = true;
        this.isDraggingLook = !this.pointerLocked;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        if (this.mode === 'creative') {
          this.tryBreakImmediate();
        } else {
          this.armSwing = 1;
        }
      } else if (e.button === 2) {
        this.mouseRightDown = true;
        this.tryPlaceBlock();
      }
    };

    const onMouseUp = (e: MouseEvent) => {
      if (e.button === 0) {
        this.mouseLeftDown = false;
        this.isDraggingLook = false;
        this.miningTarget = null;
        this.miningElapsed = 0;
        this.crackMesh.visible = false;
      } else if (e.button === 2) {
        this.mouseRightDown = false;
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.screen !== 'playing') return;
      if (this.pointerLocked) {
        this.yaw -= e.movementX * this.mouseSensitivity;
        this.pitch -= e.movementY * this.mouseSensitivity;
        this.pitch = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, this.pitch));
      } else if (this.isDraggingLook) {
        const dx = e.clientX - this.lastDragX;
        const dy = e.clientY - this.lastDragY;
        this.lastDragX = e.clientX;
        this.lastDragY = e.clientY;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
          // Cancel mining if user is dragging to look
          this.miningElapsed = 0;
          this.crackMesh.visible = false;
        }
        this.yaw -= dx * this.mouseSensitivity * 1.4;
        this.pitch -= dy * this.mouseSensitivity * 1.4;
        this.pitch = Math.max(-Math.PI / 2 + 0.02, Math.min(Math.PI / 2 - 0.02, this.pitch));
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (this.screen !== 'playing') return;
      const dir = e.deltaY > 0 ? 1 : -1;
      this.selectSlot((this.selectedSlot + dir + 9) % 9);
    };

    const onContextMenu = (e: MouseEvent) => {
      if (this.screen === 'playing') e.preventDefault();
    };

    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    document.addEventListener('pointerlockchange', onPointerLockChange);
    document.addEventListener('pointerlockerror', onPointerLockError);
    canvas.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('wheel', onWheel, { passive: true });
    canvas.addEventListener('contextmenu', onContextMenu);

    this.unbindListeners = () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('pointerlockchange', onPointerLockChange);
      document.removeEventListener('pointerlockerror', onPointerLockError);
      canvas.removeEventListener('mousedown', onMouseDown);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('mousemove', onMouseMove);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('contextmenu', onContextMenu);
    };
  }

  private unbindListeners: () => void = () => {};

  private checkAabbCollision(x: number, y: number, z: number): boolean {
    const hw = 0.28;
    const height = 1.72;
    const minX = Math.floor(x - hw);
    const maxX = Math.floor(x + hw);
    const minY = Math.floor(y);
    const maxY = Math.floor(y + height);
    const minZ = Math.floor(z - hw);
    const maxZ = Math.floor(z + hw);

    for (let bx = minX; bx <= maxX; bx++) {
      for (let by = minY; by <= maxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          if (this.world.isSolidAt(bx, by, bz)) return true;
        }
      }
    }
    return false;
  }

  private blockOverlapsPlayer(bx: number, by: number, bz: number): boolean {
    const hw = 0.28;
    const height = 1.72;
    return (
      bx + 1 > this.px - hw &&
      bx < this.px + hw &&
      by + 1 > this.py &&
      by < this.py + height &&
      bz + 1 > this.pz - hw &&
      bz < this.pz + hw
    );
  }

  private tryBreakImmediate() {
    if (!this.currentHit) return;
    const { x, y, z, blockId } = this.currentHit;
    const def = BLOCKS[blockId];
    if (!def || def.hardness === Infinity) return;

    this.world.setBlock(x, y, z, BlockId.Air);
    this.particles.emitBlockBurst(x, y, z, blockId, 16);
    soundEngine.playBreak(def.sound);
    this.armSwing = 1;
    this.creativeActionCooldown = 0.2;
    this.blocksMined++;
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.015);
    this.pushHudSnapshot();
  }

  private tryPlaceBlock() {
    if (!this.currentHit) return;
    const slot = this.hotbar[this.selectedSlot];
    if (!slot || slot.blockId === BlockId.Air || slot.count <= 0) return;

    const tx = this.currentHit.x + this.currentHit.nx;
    const ty = this.currentHit.y + this.currentHit.ny;
    const tz = this.currentHit.z + this.currentHit.nz;
    if (ty <= 0 || ty >= CHUNK_HEIGHT) return;
    if (this.blockOverlapsPlayer(tx, ty, tz)) return;

    const existing = this.world.getBlock(tx, ty, tz);
    if (existing !== BlockId.Air && existing !== BlockId.Water) return;

    if (!this.consumeItem(slot.blockId, 1)) return;

    this.world.setBlock(tx, ty, tz, slot.blockId);
    const def = BLOCKS[slot.blockId];
    if (def) soundEngine.playPlace(def.sound);
    this.armSwing = 1;
    this.blocksPlaced++;
    this.pushHudSnapshot();
  }

  private updateMining(dt: number) {
    if (this.creativeActionCooldown > 0) this.creativeActionCooldown -= dt;

    if (!this.mouseLeftDown || !this.currentHit) {
      this.miningTarget = null;
      this.miningElapsed = 0;
      this.crackMesh.visible = false;
      return;
    }

    const { x, y, z, blockId } = this.currentHit;
    const def = BLOCKS[blockId];
    if (!def || def.hardness === Infinity) {
      this.crackMesh.visible = false;
      return;
    }

    if (this.mode === 'creative') {
      if (this.creativeActionCooldown <= 0) {
        this.tryBreakImmediate();
      }
      return;
    }

    if (!this.miningTarget || this.miningTarget.x !== x || this.miningTarget.y !== y || this.miningTarget.z !== z) {
      this.miningTarget = { x, y, z };
      this.miningElapsed = 0;
    }

    this.miningElapsed += dt;
    this.hitSoundCooldown -= dt;
    if (this.hitSoundCooldown <= 0) {
      soundEngine.playHit(def.sound);
      this.particles.emitBlockBurst(x, y, z, blockId, 3);
      this.armSwing = 1;
      this.hitSoundCooldown = 0.22;
    }

    const frac = Math.min(1, this.miningElapsed / def.hardness);
    const stage = Math.min(9, Math.floor(frac * 10));
    this.crackMaterial.map = this.atlas.crackTextures[stage];
    this.crackMaterial.needsUpdate = true;
    this.crackMesh.position.set(x + 0.5, y + 0.5, z + 0.5);
    this.crackMesh.visible = true;

    if (frac >= 1) {
      this.world.setBlock(x, y, z, BlockId.Air);
      if (def.dropId !== BlockId.Air) {
        this.addItem(def.dropId, 1);
      }
      this.particles.emitBlockBurst(x, y, z, blockId, 18);
      soundEngine.playBreak(def.sound);
      this.miningTarget = null;
      this.miningElapsed = 0;
      this.crackMesh.visible = false;
      this.blocksMined++;
      this.hitstopTimer = 0.032; // Brief 32ms tactile hitstop on block break
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.022);
      this.pushHudSnapshot();
    }
  }

  private updatePlayer(dt: number) {
    // Arrow keys fallback for looking around
    const lookSpeed = 1.9;
    if (this.keys.has('ArrowLeft')) this.yaw += lookSpeed * dt;
    if (this.keys.has('ArrowRight')) this.yaw -= lookSpeed * dt;
    if (this.keys.has('ArrowUp')) this.pitch = Math.min(Math.PI / 2 - 0.02, this.pitch + lookSpeed * 0.7 * dt);
    if (this.keys.has('ArrowDown')) this.pitch = Math.max(-Math.PI / 2 + 0.02, this.pitch - lookSpeed * 0.7 * dt);

    // Horizontal movement input
    let moveF = 0;
    let moveR = 0;
    if (this.keys.has('KeyW')) moveF += 1;
    if (this.keys.has('KeyS')) moveF -= 1;
    if (this.keys.has('KeyD')) moveR += 1;
    if (this.keys.has('KeyA')) moveR -= 1;

    const sprinting = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    const inWater =
      this.world.getBlock(this.px, this.py + 0.35, this.pz) === BlockId.Water;
    const headInWater =
      this.world.getBlock(this.px, this.py + 1.55, this.pz) === BlockId.Water;

    _forward.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)).normalize();
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)).normalize();

    const inputLen = Math.hypot(moveF, moveR);
    const normF = inputLen > 0 ? moveF / inputLen : 0;
    const normR = inputLen > 0 ? moveR / inputLen : 0;

    const baseSpeed = this.flying ? (sprinting ? 14 : 9.5) : inWater ? 3.2 : sprinting ? 6.8 : 4.7;
    const targetVx = (_forward.x * normF + _right.x * normR) * baseSpeed;
    const targetVz = (_forward.z * normF + _right.z * normR) * baseSpeed;

    const accel = this.onGround || this.flying ? 18 : 7.5;
    this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);
    this.vz += (targetVz - this.vz) * Math.min(1, accel * dt);

    if (this.flying) {
      let targetVy = 0;
      if (this.keys.has('Space')) targetVy += 7.5;
      if (this.keys.has('KeyC') || this.keys.has('ControlLeft')) targetVy -= 7.5;
      this.vy += (targetVy - this.vy) * Math.min(1, 14 * dt);
    } else if (inWater) {
      // Water buoyancy & swim
      this.vy -= 7.5 * dt;
      if (this.keys.has('Space')) {
        this.vy = Math.min(4.6, this.vy + 22 * dt);
      }
      this.vy *= Math.pow(0.25, dt);
      this.wasInAir = false;
    } else {
      // Gravity
      this.vy -= 23.5 * dt;
      if (this.vy < -34) this.vy = -34;

      if (this.onGround) {
        this.coyoteTimer = 0.12;
      } else {
        this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
      }

      if (this.jumpBufferTimer > 0) {
        this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);
        if (this.coyoteTimer > 0) {
          this.vy = 8.4;
          this.onGround = false;
          this.coyoteTimer = 0;
          this.jumpBufferTimer = 0;
          soundEngine.playJump();
        }
      }
    }

    // Sub-stepped axis-separated AABB resolution
    const nextX = this.px + this.vx * dt;
    if (!this.checkAabbCollision(nextX, this.py, this.pz)) {
      this.px = nextX;
    } else {
      this.vx = 0;
    }

    const nextZ = this.pz + this.vz * dt;
    if (!this.checkAabbCollision(this.px, this.py, nextZ)) {
      this.pz = nextZ;
    } else {
      this.vz = 0;
    }

    const nextY = this.py + this.vy * dt;
    if (!this.checkAabbCollision(this.px, nextY, this.pz)) {
      if (!this.onGround && !this.wasInAir && !this.flying && !inWater) {
        this.wasInAir = true;
        this.fallStartY = this.py;
      }
      this.py = nextY;
      this.onGround = false;
    } else {
      if (this.vy < 0) {
        // Landed
        const fallDist = this.fallStartY - this.py;
        if (this.wasInAir && !this.flying && !inWater && fallDist > 2.2) {
          soundEngine.playLand(fallDist);
          this.shakeIntensity = Math.max(this.shakeIntensity, Math.min(0.08, fallDist * 0.008));
          if (this.mode === 'survival' && fallDist > 4.5) {
            const dmg = Math.floor(fallDist - 3.5);
            this.health = Math.max(0, this.health - dmg);
            if (this.health <= 0) {
              this.setScreen('gameover');
              this.onScreenChange('gameover');
            }
          }
        }
        this.wasInAir = false;
        this.onGround = true;
      }
      this.vy = 0;
    }

    // Clamp above void
    if (this.py < 1.1) {
      this.py = 1.1;
      this.vy = 0;
      this.onGround = true;
    }

    // Underwater oxygen
    if (this.mode === 'survival') {
      if (headInWater) {
        this.oxygen = Math.max(0, this.oxygen - dt * 0.9);
        if (this.oxygen <= 0) {
          this.health = Math.max(0, this.health - dt * 2.2);
          if (this.health <= 0) {
            this.setScreen('gameover');
            this.onScreenChange('gameover');
          }
        }
      } else {
        this.oxygen = Math.min(this.maxOxygen, this.oxygen + dt * 3.0);
      }
    }

    // Walk bobbing & footsteps
    const horizSpeed = Math.hypot(this.vx, this.vz);
    if (horizSpeed > 0.4 && (this.onGround || inWater) && !this.flying) {
      this.walkBobPhase += dt * horizSpeed * 2.1;
      this.stepCooldown -= dt;
      if (this.stepCooldown <= 0) {
        const below = this.world.getBlock(this.px, this.py - 0.15, this.pz);
        const def = BLOCKS[below];
        if (inWater) {
          soundEngine.playStep('water');
        } else if (def && def.id !== BlockId.Air) {
          soundEngine.playStep(def.sound);
        }
        this.stepCooldown = sprinting ? 0.3 : 0.42;
      }
    } else {
      this.walkBobPhase *= 0.9;
    }

    // Camera transform + subtle screen shake + dynamic sprint FOV
    const targetFov = sprinting && horizSpeed > 5.0 ? 78 : 72;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 10, dt);
      this.camera.updateProjectionMatrix();
    }

    const bobY = Math.sin(this.walkBobPhase) * 0.042;
    const bobX = Math.cos(this.walkBobPhase * 0.5) * 0.025;
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.001) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.pow(0.02, dt);
    }

    this.camera.position.set(this.px + bobX + shakeX, this.py + 1.56 + bobY + shakeY, this.pz);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    // First-person arm swing animation
    if (this.armSwing > 0) {
      this.armSwing = Math.max(0, this.armSwing - dt * 5.5);
    }
    const swingAngle = Math.sin(this.armSwing * Math.PI) * 0.72;
    this.fpRig.root.position.set(
      0.46 + Math.cos(this.walkBobPhase * 0.5) * 0.025,
      -0.38 - Math.abs(Math.sin(this.walkBobPhase)) * 0.02 - Math.sin(this.armSwing * Math.PI) * 0.07,
      -0.58 - Math.sin(this.armSwing * Math.PI) * 0.1,
    );
    this.fpRig.root.rotation.set(-swingAngle * 0.9, swingAngle * 0.3, 0);

    // Raycast target block
    _rayOrigin.copy(this.camera.position);
    this.camera.getWorldDirection(_rayDir);
    this.currentHit = this.world.raycast(_rayOrigin, _rayDir, 6.0);
    if (this.currentHit) {
      this.highlightBox.position.set(
        this.currentHit.x + 0.5,
        this.currentHit.y + 0.5,
        this.currentHit.z + 0.5,
      );
      this.highlightBox.visible = true;
    } else {
      this.highlightBox.visible = false;
    }
  }

  private updateDayNightAndSky(dt: number) {
    // Full day cycle = 240 seconds (4 minutes)
    const cycleRate = this.screen === 'title' ? 0.0012 : 1 / 240;
    this.dayProgress += dt * cycleRate;
    if (this.dayProgress >= 1) {
      this.dayProgress -= 1;
      if (this.screen === 'playing') this.dayNumber++;
    }

    const angle = this.dayProgress * Math.PI * 2;
    const sunSin = Math.sin(angle);
    const sunCos = Math.cos(angle);

    // Position directional shadow caster relative to player
    const lightDist = 45;
    const lx = sunSin >= -0.15 ? sunCos : -sunCos;
    const ly = Math.max(0.2, Math.abs(sunSin)) * lightDist;
    this.sunLight.position.set(this.px + lx * lightDist, ly, this.pz - 18);
    this.sunLight.target.position.set(this.px, 18, this.pz);
    this.sunLight.target.updateMatrixWorld();

    // Lighting intensities and sky color blending
    if (sunSin > 0.25) {
      // Day / Noon
      const t = Math.min(1, (sunSin - 0.25) / 0.75);
      _skyCur.copy(_skyDay).lerp(_skyNoon, t);
      this.sunLight.color.copy(_sunWarm);
      this.sunLight.intensity = 1.15 + t * 0.45;
      this.hemiLight.intensity = 0.68 + t * 0.15;
    } else if (sunSin > -0.15) {
      // Sunrise / Sunset
      const t = (sunSin + 0.15) / 0.4;
      _skyCur.copy(_skyNight).lerp(_skySunset, Math.min(1, t * 1.4)).lerp(_skyDay, Math.max(0, t - 0.5) * 2);
      this.sunLight.color.copy(_sunSunset).lerp(_sunWarm, t);
      this.sunLight.intensity = 0.45 + t * 0.7;
      this.hemiLight.intensity = 0.35 + t * 0.33;
    } else {
      // Night
      _skyCur.copy(_skyNight);
      this.sunLight.color.copy(_sunMoon);
      this.sunLight.intensity = 0.36;
      this.hemiLight.intensity = 0.28;
    }

    const headInWater =
      this.screen === 'playing' &&
      this.world.getBlock(this.px, this.py + 1.55, this.pz) === BlockId.Water;
    if (headInWater) {
      _skyCur.copy(_skyWater);
      this.fog.near = 2;
      this.fog.far = 22;
    } else {
      this.fog.near = this.renderDistanceChunks * 16 * 0.45;
      this.fog.far = this.renderDistanceChunks * 16 + 4;
    }

    (this.scene.background as THREE.Color).copy(_skyCur);
    this.fog.color.copy(_skyCur);

    this.skyRig.update(this.px, this.pz, this.dayProgress, this.elapsed);
  }

  private getTimeLabel(): string {
    const p = this.dayProgress;
    if (p < 0.14) return 'Рассвет';
    if (p < 0.36) return 'День';
    if (p < 0.52) return 'Закат';
    return 'Ночь';
  }

  private pushHudSnapshot() {
    const headInWater =
      this.world.getBlock(this.px, this.py + 1.55, this.pz) === BlockId.Water;
    const targetDef = this.currentHit ? BLOCKS[this.currentHit.blockId] : null;
    const breakProgress =
      this.miningTarget && targetDef && targetDef.hardness > 0 && targetDef.hardness !== Infinity
        ? Math.min(1, this.miningElapsed / targetDef.hardness)
        : 0;

    this.onHudUpdate({
      health: Math.ceil(this.health),
      maxHealth: this.maxHealth,
      oxygen: Math.ceil(this.oxygen),
      maxOxygen: this.maxOxygen,
      mode: this.mode,
      flying: this.flying,
      isSubmerged: headInWater,
      pointerLocked: this.pointerLocked,
      dayNumber: this.dayNumber,
      timeLabel: this.getTimeLabel(),
      dayProgress: this.dayProgress,
      selectedSlot: this.selectedSlot,
      hotbar: this.hotbar.map((s) => ({ ...s })),
      bag: this.bag.map((s) => ({ ...s })),
      targetBlockName: targetDef ? targetDef.name : null,
      breakProgress,
      blocksMined: this.blocksMined,
      blocksPlaced: this.blocksPlaced,
      coords: {
        x: Math.floor(this.px),
        y: Math.floor(this.py),
        z: Math.floor(this.pz),
      },
    });
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private startLoop() {
    const tick = () => {
      if (this.disposed) return;

      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.elapsed += dt;

        if (this.screen === 'title') {
          // Atmospheric live-world orbital camera pan over the voxel landscape
          const angle = this.elapsed * 0.11;
          const r = 24;
          const cx = Math.cos(angle) * r;
          const cz = Math.sin(angle) * r;
          const sy = this.world.getTerrainHeight(Math.floor(cx), Math.floor(cz));
          this.camera.position.set(cx, Math.max(sy + 9, 31), cz);
          this.camera.lookAt(0, 21, 0);
          this.fpRig.root.visible = false;
          this.highlightBox.visible = false;
          this.crackMesh.visible = false;
          updateMobs(this.mobs, this.world, dt);
        } else if (this.screen === 'playing') {
          this.fpRig.root.visible = true;
          this.updatePlayer(dt);
          this.updateMining(dt);
          this.world.updateAround(this.px, this.pz, this.renderDistanceChunks, 2);
          updateMobs(this.mobs, this.world, dt);
        }

        this.particles.update(dt);
        this.updateDayNightAndSky(dt);

        if (this.screen === 'playing') {
          this.hudSyncTimer += dt;
          if (this.hudSyncTimer >= 0.08) {
            this.hudSyncTimer = 0;
            this.pushHudSnapshot();
          }
        }
      }

      this.renderer.render(this.scene, this.camera);

      if (this.isSoftwareGl) {
        this.afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.unbindListeners();

    this.world.dispose();
    this.skyRig.dispose();
    this.particles.dispose();
    this.opaqueMaterial.dispose();
    this.waterMaterial.dispose();
    this.atlas.colorTexture.dispose();
    this.atlas.emissiveTexture.dispose();
    this.atlas.crackTextures.forEach((t) => t.dispose());
    this.highlightBox.geometry.dispose();
    (this.highlightBox.material as THREE.Material).dispose();
    this.crackMesh.geometry.dispose();
    this.crackMaterial.dispose();

    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
