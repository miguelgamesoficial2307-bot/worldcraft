// The running game: rendering, input, chunk streaming, saving and multiplayer.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  EdgesGeometry,
  Fog,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Sphere,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Material,
} from "three";
import { B } from "../sim/blocks";
import {
  addItem,
  craft,
  createInventory,
  HOTBAR_SIZE,
  inventoryFromJson,
  moveSlot,
  takeFromSlot,
  type Slot,
} from "../sim/inventory";
import { itemDef, RECIPES } from "../sim/items";
import { meshChunk, type MeshData } from "../sim/mesher";
import {
  EYE_HEIGHT,
  PLAYER_HALF,
  PLAYER_HEIGHT,
  collides,
  newBody,
  raycast,
  stepBody,
  type Body,
  type RayHit,
} from "../sim/physics";
import {
  breakTime,
  damage,
  dropFor,
  eat,
  fallDamage,
  MAX_AIR,
  MAX_HEALTH,
  MAX_HUNGER,
  newVitals,
  SPRINT_MIN_HUNGER,
  stepVitals,
  type Vitals,
} from "../sim/survival";
import { CH, CS, chunkKey, World, type Chunk } from "../sim/world";
import { Net, type NetState } from "./net";
import type { Settings } from "./settings";
import type { ChunkEdits, GameStore, PlayerSave } from "./store";
import { getAtlas } from "./textures";

export interface HudState {
  ready: boolean;
  loadPct: number;
  health: number;
  hunger: number;
  air: number;
  selected: number;
  inv: Slot[];
  creative: boolean;
  flying: boolean;
  paused: boolean;
  invOpen: boolean;
  dead: boolean;
  breaking: number;
  underwater: boolean;
  debug: boolean;
  fps: number;
  x: number;
  y: number;
  z: number;
  players: { id: string; name: string }[];
  saveError: boolean;
  fallback: boolean;
}

export interface GameOptions {
  canvas: HTMLCanvasElement;
  worldId: string;
  seed: number;
  creative: boolean;
  userId: string;
  name: string;
  store: GameStore;
  online: boolean;
  settings: Settings;
}

const REACH = 5;
const DAY_SECONDS = 900;
const SKY_DAY = new Color(0.5, 0.74, 1);
const SKY_NIGHT = new Color(0.015, 0.025, 0.07);
const SKY_WATER = new Color(0.06, 0.2, 0.5);

interface ChunkMeshes {
  opaque: Mesh | null;
  water: Mesh | null;
}

interface Avatar {
  group: Group;
  tx: number;
  ty: number;
  tz: number;
  try: number;
  seen: boolean;
}

function freeArray(this: BufferAttribute): void {
  // The GPU has its copy; drop ours to save memory.
  (this as unknown as { array: null }).array = null;
}

function ring(radius: number): [number, number][] {
  const out: [number, number][] = [];
  const r = Math.ceil(radius);
  for (let dz = -r; dz <= r; dz++)
    for (let dx = -r; dx <= r; dx++) if (dx * dx + dz * dz <= radius * radius) out.push([dx, dz]);
  out.sort((a, b) => a[0] * a[0] + a[1] * a[1] - (b[0] * b[0] + b[1] * b[1]));
  return out;
}

export class Game {
  hud: HudState;
  private listeners = new Set<() => void>();

  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private readonly sky = new Color();
  private readonly fog: Fog;
  private readonly matOpaque: MeshBasicMaterial;
  private readonly matWater: MeshBasicMaterial;
  private readonly texture: CanvasTexture;
  private readonly highlight: LineSegments;
  private readonly crack: Mesh;
  private readonly sun: Mesh;
  private readonly resizeObs: ResizeObserver;

  readonly world: World;
  private readonly meshes = new Map<number, ChunkMeshes>();
  private readonly built = new Set<number>();
  private readonly urgent = new Set<number>();
  private ringData: [number, number][] = [];
  private ringMesh: [number, number][] = [];

  readonly body: Body;
  private vitals: Vitals = newVitals();
  private inv: Slot[] = createInventory();
  private selected = 0;
  private yaw = 0;
  private pitch = 0;
  private spawn = { x: 8, z: 8 };
  private hasSave = false;

  private settings: Settings;
  private readonly creative: boolean;
  private readonly store: GameStore;
  private net: Net | null = null;
  private readonly avatars = new Map<string, Avatar>();
  private netAcc = 0;
  private netLast = { x: 0, y: 0, z: 0, ry: 0, at: -10 };

  private keys = new Set<string>();
  private lmb = false;
  private rmb = false;
  private rmbMoved = 0;
  private locked = false;
  private everLocked = false;
  private lockFails = 0;
  private fallback = false;
  private fallbackActive = false;
  /** Dev hook: run the game without a mouse lock. */
  forceActive = false;
  /** Dev hook: fixed time of day, 0..1. */
  timeOverride: number | null = null;
  private invOpen = false;
  private dead = false;
  private debug = false;

  private target: RayHit | null = null;
  private breakKey = "";
  private breakProgress = 0;
  private breakCooldown = 0;
  private useCooldown = 0;
  private lastSpace = 0;

  private pending = new Map<number, ChunkEdits>();
  private flushing = false;
  private editTimer = 0;
  private saveTimer = 20;
  private saveError = false;

  private raf = 0;
  private lastFrame = 0;
  private frames = 0;
  private fpsTime = 0;
  private fps = 0;
  private hudTimer = 0;
  private unloadTimer = 0;
  private elapsed = 0;
  private disposed = false;
  private readonly o: GameOptions;

  constructor(o: GameOptions) {
    this.o = o;
    this.canvas = o.canvas;
    this.settings = o.settings;
    this.creative = o.creative;
    this.store = o.store;
    this.world = new World(o.seed);
    this.spawn = this.world.findSpawn();
    this.body = newBody(this.spawn.x + 0.5, CH, this.spawn.z + 0.5);

    this.renderer = new WebGLRenderer({
      canvas: o.canvas,
      antialias: false,
      alpha: false,
      stencil: false,
      powerPreference: "high-performance",
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.scene.background = this.sky;
    this.fog = new Fog(this.sky, 10, 100);
    this.scene.fog = this.fog;
    this.camera = new PerspectiveCamera(o.settings.fov, 1, 0.1, 200);
    this.camera.rotation.order = "YXZ";

    this.texture = new CanvasTexture(getAtlas());
    this.texture.magFilter = NearestFilter;
    this.texture.minFilter = NearestFilter;
    this.texture.generateMipmaps = false;
    this.texture.colorSpace = SRGBColorSpace;
    this.matOpaque = new MeshBasicMaterial({
      map: this.texture,
      vertexColors: true,
      alphaTest: 0.5,
    });
    this.matWater = new MeshBasicMaterial({
      map: this.texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });

    this.highlight = new LineSegments(
      new EdgesGeometry(new BoxGeometry(1.004, 1.004, 1.004)),
      new LineBasicMaterial({ color: 0x000000, fog: false }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);
    this.crack = new Mesh(
      new BoxGeometry(1.01, 1.01, 1.01),
      new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.crack.visible = false;
    this.scene.add(this.crack);
    this.sun = new Mesh(
      new PlaneGeometry(1, 1),
      new MeshBasicMaterial({ color: 0xfff2b0, fog: false, depthTest: false, depthWrite: false }),
    );
    this.sun.renderOrder = -1;
    this.scene.add(this.sun);

    this.hud = {
      ready: false,
      loadPct: 0,
      health: MAX_HEALTH,
      hunger: MAX_HUNGER,
      air: MAX_AIR,
      selected: 0,
      inv: this.inv,
      creative: o.creative,
      flying: false,
      paused: false,
      invOpen: false,
      dead: false,
      breaking: 0,
      underwater: false,
      debug: false,
      fps: 0,
      x: 0,
      y: 0,
      z: 0,
      players: [],
      saveError: false,
      fallback: false,
    };

    this.applySettings(o.settings);
    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(this.canvas);
    this.resize();

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("mousemove", this.onMouseMove);
    document.addEventListener("pointerlockchange", this.onLockChange);
    document.addEventListener("pointerlockerror", this.onLockError);
    document.addEventListener("visibilitychange", this.onVisibility);
    this.canvas.addEventListener("mousedown", this.onMouseDown);
    this.canvas.addEventListener("wheel", this.onWheel, { passive: true });
    this.canvas.addEventListener("contextmenu", this.onContext);

    if (import.meta.env.DEV) {
      const w = window as unknown as { __game: Game; __three: unknown };
      w.__game = this;
      w.__three = { gl: this.renderer, scene: this.scene, camera: this.camera };
    }
  }

  // ---------- HUD store ----------
  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getHud = (): HudState => this.hud;

  private patch(p: Partial<HudState>): void {
    let changed = false;
    const cur = this.hud as unknown as Record<string, unknown>;
    for (const [k, v] of Object.entries(p)) {
      if (cur[k] !== v) {
        changed = true;
        break;
      }
    }
    if (!changed) return;
    this.hud = { ...this.hud, ...p };
    for (const fn of this.listeners) fn();
  }

  private pushInv(): void {
    this.patch({ inv: this.inv.map((s) => (s ? { ...s } : null)), selected: this.selected });
  }

  private get active(): boolean {
    return (
      this.hud.ready &&
      !this.dead &&
      !this.invOpen &&
      (this.locked || this.fallbackActive || this.forceActive)
    );
  }

  private syncFlags(): void {
    this.patch({
      invOpen: this.invOpen,
      dead: this.dead,
      paused: this.hud.ready && !this.dead && !this.invOpen && !this.active,
      fallback: this.fallback,
      debug: this.debug,
      flying: this.body.flying,
    });
  }

  // ---------- lifecycle ----------
  async start(): Promise<void> {
    const [edits, save] = await Promise.all([this.store.loadEdits(), this.store.loadPlayer()]);
    if (this.disposed) return;
    for (const [k, m] of edits) this.world.edits.set(k, m);
    if (save) this.loadSave(save);
    if (this.o.online) {
      this.net = new Net(this.o.worldId, this.o.userId, this.o.name, {
        onState: (s) => this.onRemoteState(s),
        onBlock: (b) => {
          if (Number.isInteger(b.x) && Number.isInteger(b.y) && Number.isInteger(b.z))
            this.applyEdit(b.x, b.y, b.z, b.b & 255, false);
        },
        onRoster: (players) => this.onRoster(players),
      });
    }
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private loadSave(s: PlayerSave): void {
    this.hasSave = true;
    this.body.x = s.x;
    this.body.y = s.y;
    this.body.z = s.z;
    this.body.fallPeak = s.y;
    this.yaw = s.yaw;
    this.pitch = s.pitch;
    this.vitals.health = Math.max(1, Math.min(MAX_HEALTH, s.health));
    this.vitals.hunger = Math.max(0, Math.min(MAX_HUNGER, s.hunger));
    this.selected = Math.max(0, Math.min(HOTBAR_SIZE - 1, s.selected));
    this.inv = inventoryFromJson(s.inventory);
    this.pushInv();
  }

  private snapshot(): PlayerSave {
    return {
      x: this.body.x,
      y: this.body.y,
      z: this.body.z,
      yaw: this.yaw,
      pitch: this.pitch,
      health: this.vitals.health,
      hunger: this.vitals.hunger,
      selected: this.selected,
      inventory: this.inv,
    };
  }

  private async flushEdits(): Promise<void> {
    if (this.flushing || this.pending.size === 0) return;
    this.flushing = true;
    const batch = [...this.pending.values()];
    this.pending = new Map();
    try {
      for (let i = 0; i < batch.length; i += 150) await this.store.saveEdits(batch.slice(i, i + 150));
      this.saveError = false;
    } catch (e) {
      console.error("[save] edits", e);
      this.saveError = true;
      for (const c of batch) {
        const k = chunkKey(c.cx, c.cz);
        const newer = this.pending.get(k);
        this.pending.set(k, { cx: c.cx, cz: c.cz, edits: { ...c.edits, ...newer?.edits } });
      }
      this.editTimer = 5;
    } finally {
      this.flushing = false;
      this.patch({ saveError: this.saveError });
    }
  }

  private async savePlayer(): Promise<void> {
    if (!this.hud.ready) return;
    try {
      await this.store.savePlayer(this.snapshot());
    } catch (e) {
      console.error("[save] player", e);
      this.saveError = true;
      this.patch({ saveError: true });
    }
  }

  /** Saves everything now. */
  async saveNow(): Promise<void> {
    await Promise.all([this.flushEdits(), this.savePlayer()]);
  }

  async shutdown(): Promise<void> {
    if (this.disposed) return;
    await this.saveNow();
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.net?.close();
    this.net = null;
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    document.removeEventListener("pointerlockerror", this.onLockError);
    document.removeEventListener("visibilitychange", this.onVisibility);
    this.canvas.removeEventListener("mousedown", this.onMouseDown);
    this.canvas.removeEventListener("wheel", this.onWheel);
    this.canvas.removeEventListener("contextmenu", this.onContext);
    this.resizeObs.disconnect();
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    for (const m of this.meshes.values()) {
      m.opaque?.geometry.dispose();
      m.water?.geometry.dispose();
    }
    this.meshes.clear();
    for (const a of this.avatars.values()) this.disposeAvatar(a);
    this.avatars.clear();
    this.highlight.geometry.dispose();
    (this.highlight.material as Material).dispose();
    this.crack.geometry.dispose();
    (this.crack.material as Material).dispose();
    this.sun.geometry.dispose();
    (this.sun.material as Material).dispose();
    this.matOpaque.dispose();
    this.matWater.dispose();
    this.texture.dispose();
    this.renderer.dispose();
  }

  // ---------- settings ----------
  applySettings(s: Settings): void {
    this.settings = s;
    const R = Math.max(2, Math.min(10, s.renderDistance));
    this.ringMesh = ring(R + 0.5);
    this.ringData = ring(R + 1.5);
    const far = (R + 1) * CS;
    this.camera.far = far * 1.5;
    this.camera.fov = s.fov;
    this.camera.updateProjectionMatrix();
    this.fog.near = far * 0.55;
    this.fog.far = far * 0.98;
    this.resize();
  }

  private resize(): void {
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1) * this.settings.resolution);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  // ---------- input ----------
  private isTyping(e: KeyboardEvent): boolean {
    const t = e.target as HTMLElement | null;
    return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.isTyping(e) || !this.hud.ready) return;
    const c = e.code;
    if (c === "F3") {
      e.preventDefault();
      this.debug = !this.debug;
      this.syncFlags();
      return;
    }
    if ((c === "KeyE" || c === "KeyI") && !e.repeat && !this.dead) {
      this.toggleInventory();
      return;
    }
    if (c === "Escape") {
      if (this.invOpen) this.resume();
      else if (this.fallbackActive) {
        this.fallbackActive = false;
        this.syncFlags();
      }
      return;
    }
    if (!this.active) return;
    if (c === "Space" || c.startsWith("Arrow") || c === "Tab") e.preventDefault();
    if (c.startsWith("Digit")) {
      const n = Number(c.slice(5));
      if (n >= 1 && n <= HOTBAR_SIZE) this.selectSlot(n - 1);
    }
    if (!e.repeat && this.creative) {
      if (c === "KeyF") this.toggleFly();
      if (c === "Space") {
        const now = performance.now();
        if (now - this.lastSpace < 280) this.toggleFly();
        this.lastSpace = now;
      }
    }
    this.keys.add(c);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.lmb = false;
    this.rmb = false;
  };

  private onVisibility = (): void => {
    if (document.hidden) void this.saveNow();
  };

  private onMouseDown = (e: MouseEvent): void => {
    if (!this.hud.ready || this.dead || this.invOpen) return;
    if (!this.active) {
      this.resume();
      return;
    }
    if (e.button === 0) this.lmb = true;
    if (e.button === 2) {
      this.rmb = true;
      this.rmbMoved = 0;
      if (this.locked) {
        this.useItem();
        this.useCooldown = 0.25;
      }
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) this.lmb = false;
    if (e.button === 2) {
      if (this.rmb && !this.locked && this.active && this.rmbMoved < 6) this.useItem();
      this.rmb = false;
    }
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.active) return;
    if (!this.locked) {
      if (!this.rmb) return;
      this.rmbMoved += Math.abs(e.movementX) + Math.abs(e.movementY);
    }
    const k = 0.0022 * this.settings.sensitivity;
    this.yaw -= e.movementX * k;
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - e.movementY * k));
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    const d = e.deltaY > 0 ? 1 : -1;
    this.selectSlot((this.selected + d + HOTBAR_SIZE) % HOTBAR_SIZE);
  };

  private onContext = (e: Event): void => e.preventDefault();

  private onLockChange = (): void => {
    this.locked = document.pointerLockElement === this.canvas;
    if (this.locked) this.everLocked = true;
    else this.onBlur();
    this.syncFlags();
  };

  private onLockError = (): void => this.lockFailed("");

  private lockFailed(message: string): void {
    this.lockFails++;
    if (/sandbox|not supported|permission/i.test(message) || (!this.everLocked && this.lockFails >= 2)) {
      this.fallback = true;
      this.fallbackActive = !this.invOpen && !this.dead;
      this.syncFlags();
    }
  }

  /** Back to playing: grabs the mouse, or uses drag-to-look where that is blocked. */
  resume(): void {
    if (this.dead) return;
    this.invOpen = false;
    if (this.fallback) {
      this.fallbackActive = true;
    } else {
      try {
        const p = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
        if (p && typeof p.catch === "function") p.catch((e: unknown) => this.lockFailed(String(e)));
      } catch (e) {
        this.lockFailed(String(e));
      }
    }
    this.syncFlags();
  }

  toggleInventory(): void {
    if (this.invOpen) {
      this.resume();
      return;
    }
    this.invOpen = true;
    this.fallbackActive = false;
    this.onBlur();
    if (this.locked) document.exitPointerLock();
    this.syncFlags();
  }

  private toggleFly(): void {
    this.body.flying = !this.body.flying;
    this.body.vy = 0;
    this.syncFlags();
  }

  // ---------- inventory API for the UI ----------
  selectSlot(i: number): void {
    this.selected = i;
    this.breakProgress = 0;
    this.pushInv();
  }

  moveSlot(from: number, to: number): void {
    moveSlot(this.inv, from, to);
    this.pushInv();
  }

  craft(index: number): void {
    const r = RECIPES[index];
    if (r && craft(this.inv, r)) this.pushInv();
  }

  /** Creative: puts a full stack in the selected hotbar slot. */
  giveItem(id: number): void {
    const def = itemDef(id);
    if (!this.creative || !def) return;
    this.inv[this.selected] = { id, count: def.stack };
    this.pushInv();
  }

  clearSlot(i: number): void {
    this.inv[i] = null;
    this.pushInv();
  }

  respawn(): void {
    this.vitals = newVitals();
    this.dead = false;
    const b = this.body;
    b.x = this.spawn.x + 0.5;
    b.z = this.spawn.z + 0.5;
    b.y = this.world.isLoaded(this.spawn.x, this.spawn.z)
      ? this.world.surfaceY(this.spawn.x, this.spawn.z)
      : CH;
    b.vx = b.vy = b.vz = 0;
    b.fallPeak = b.y;
    this.patch({ health: MAX_HEALTH, hunger: MAX_HUNGER, air: MAX_AIR });
    this.syncFlags();
    void this.savePlayer();
  }

  // ---------- world edits ----------
  private applyEdit(x: number, y: number, z: number, id: number, local: boolean): void {
    for (const [cx, cz] of this.world.setBlock(x, y, z, id)) this.urgent.add(chunkKey(cx, cz));
    if (!local) return;
    const cx = x >> 4;
    const cz = z >> 4;
    const k = chunkKey(cx, cz);
    let p = this.pending.get(k);
    if (!p) {
      p = { cx, cz, edits: {} };
      this.pending.set(k, p);
    }
    p.edits[String((y * CS + (z & 15)) * CS + (x & 15))] = id;
    if (this.editTimer <= 0) this.editTimer = 1.5;
    this.net?.sendBlock(x, y, z, id);
  }

  private heldId(): number | null {
    return this.inv[this.selected]?.id ?? null;
  }

  private breakTarget(hit: RayHit): void {
    if (!this.creative) {
      const drop = dropFor(hit.id, this.heldId(), Math.random());
      if (drop) addItem(this.inv, drop.id, drop.count);
      this.pushInv();
    }
    this.applyEdit(hit.x, hit.y, hit.z, B.AIR, true);
  }

  private useItem(): void {
    const slot = this.inv[this.selected];
    if (!slot) return;
    const def = itemDef(slot.id);
    if (!def) return;
    if (def.food) {
      if (!this.creative && eat(this.vitals, slot.id)) {
        takeFromSlot(this.inv, this.selected, 1);
        this.pushInv();
      }
      return;
    }
    const hit = this.target;
    if (def.block === undefined || !hit) return;
    const { px, py, pz } = hit;
    if (py < 1 || py >= CH) return;
    const there = this.world.getBlock(px, py, pz);
    if (there !== B.AIR && there !== B.WATER) return;
    const b = this.body;
    const overlaps =
      px + 1 > b.x - PLAYER_HALF &&
      px < b.x + PLAYER_HALF &&
      py + 1 > b.y &&
      py < b.y + PLAYER_HEIGHT &&
      pz + 1 > b.z - PLAYER_HALF &&
      pz < b.z + PLAYER_HALF;
    if (overlaps) return;
    this.applyEdit(px, py, pz, def.block, true);
    if (!this.creative) {
      takeFromSlot(this.inv, this.selected, 1);
      this.pushInv();
    }
  }

  // ---------- chunks ----------
  private makeMesh(d: MeshData, mat: Material, cx: number, cz: number): Mesh {
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(d.pos, 3).onUpload(freeArray));
    g.setAttribute("uv", new BufferAttribute(d.uv, 2).onUpload(freeArray));
    g.setAttribute("color", new BufferAttribute(d.col, 3, true).onUpload(freeArray));
    g.setIndex(new BufferAttribute(d.idx, 1));
    g.boundingSphere = new Sphere(new Vector3(8, CH / 2, 8), Math.hypot(8, CH / 2, 8) + 1);
    const m = new Mesh(g, mat);
    m.position.set(cx * CS, 0, cz * CS);
    m.matrixAutoUpdate = false;
    m.updateMatrix();
    this.scene.add(m);
    return m;
  }

  private removeMesh(k: number): void {
    const m = this.meshes.get(k);
    if (!m) return;
    for (const mesh of [m.opaque, m.water]) {
      if (mesh) {
        this.scene.remove(mesh);
        mesh.geometry.dispose();
      }
    }
    this.meshes.delete(k);
  }

  private buildMesh(c: Chunk): void {
    const k = chunkKey(c.cx, c.cz);
    const data = meshChunk(this.world, c);
    this.removeMesh(k);
    this.meshes.set(k, {
      opaque: data.opaque ? this.makeMesh(data.opaque, this.matOpaque, c.cx, c.cz) : null,
      water: data.water ? this.makeMesh(data.water, this.matWater, c.cx, c.cz) : null,
    });
    this.built.add(k);
  }

  private stream(budget: number): void {
    const t0 = performance.now();
    const w = this.world;
    const pcx = Math.floor(this.body.x) >> 4;
    const pcz = Math.floor(this.body.z) >> 4;

    for (const k of this.urgent) {
      const c = w.chunks.get(k);
      if (c && c.dirty && this.built.has(k)) this.buildMesh(c);
    }
    this.urgent.clear();

    for (const [dx, dz] of this.ringData) {
      if (!w.get(pcx + dx, pcz + dz)) {
        w.generate(pcx + dx, pcz + dz);
        if (performance.now() - t0 > budget * 0.5) break;
      }
    }
    for (const [dx, dz] of this.ringMesh) {
      const cx = pcx + dx;
      const cz = pcz + dz;
      const c = w.get(cx, cz);
      if (!c || !c.dirty) continue;
      if (!w.get(cx + 1, cz) || !w.get(cx - 1, cz) || !w.get(cx, cz + 1) || !w.get(cx, cz - 1))
        continue;
      this.buildMesh(c);
      if (performance.now() - t0 > budget) break;
    }

    if (++this.unloadTimer >= 90) {
      this.unloadTimer = 0;
      const R = this.settings.renderDistance;
      const far = (R + 2.6) * (R + 2.6);
      const mid = (R + 1.6) * (R + 1.6);
      for (const [k, c] of w.chunks) {
        const d = (c.cx - pcx) * (c.cx - pcx) + (c.cz - pcz) * (c.cz - pcz);
        if (d > mid) {
          if (this.built.delete(k)) {
            this.removeMesh(k);
            c.dirty = true;
          }
          if (d > far) w.unload(c.cx, c.cz);
        }
      }
    }
  }

  private tryReady(): void {
    const pcx = Math.floor(this.body.x) >> 4;
    const pcz = Math.floor(this.body.z) >> 4;
    let n = 0;
    for (let dz = -1; dz <= 1; dz++)
      for (let dx = -1; dx <= 1; dx++) if (this.built.has(chunkKey(pcx + dx, pcz + dz))) n++;
    if (n < 9) {
      this.patch({ loadPct: n / 9 });
      return;
    }
    const b = this.body;
    if (!this.hasSave) b.y = this.world.surfaceY(Math.floor(b.x), Math.floor(b.z));
    for (let i = 0; i < CH && collides(this.world, b.x, b.y, b.z); i++) b.y += 1;
    b.fallPeak = b.y;
    this.patch({ ready: true, loadPct: 1 });
    this.pushInv();
    this.syncFlags();
  }

  // ---------- multiplayer ----------
  private makeAvatar(id: string, name: string): Avatar {
    let h = 0;
    for (let i = 0; i < id.length; i++) h = (Math.imul(h, 31) + id.charCodeAt(i)) >>> 0;
    const shirt = new Color().setHSL((h % 360) / 360, 0.6, 0.5);
    const pants = new Color().setHSL(((h >> 8) % 360) / 360, 0.4, 0.3);
    const skin = new MeshBasicMaterial({ color: 0xe0b08a });
    const shirtM = new MeshBasicMaterial({ color: shirt });
    const pantsM = new MeshBasicMaterial({ color: pants });
    const g = new Group();
    const part = (w: number, hh: number, d: number, x: number, y: number, m: Material) => {
      const mesh = new Mesh(new BoxGeometry(w, hh, d), m);
      mesh.position.set(x, y, 0);
      g.add(mesh);
    };
    part(0.45, 0.45, 0.45, 0, 1.58, skin);
    part(0.5, 0.65, 0.26, 0, 1.03, shirtM);
    part(0.2, 0.65, 0.22, -0.36, 1.03, shirtM);
    part(0.2, 0.65, 0.22, 0.36, 1.03, shirtM);
    part(0.23, 0.7, 0.24, -0.13, 0.35, pantsM);
    part(0.23, 0.7, 0.24, 0.13, 0.35, pantsM);

    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 48;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, 256, 48);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name.slice(0, 16), 128, 25);
    const tex = new CanvasTexture(c);
    const label = new Sprite(new SpriteMaterial({ map: tex, depthTest: false, fog: false }));
    label.scale.set(1.4, 0.26, 1);
    label.position.set(0, 2.15, 0);
    g.add(label);
    g.visible = false;
    this.scene.add(g);
    return { group: g, tx: 0, ty: 0, tz: 0, try: 0, seen: false };
  }

  private disposeAvatar(a: Avatar): void {
    this.scene.remove(a.group);
    a.group.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as Material).dispose();
      } else if (o instanceof Sprite) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
  }

  private onRoster(players: { id: string; name: string }[]): void {
    const ids = new Set(players.map((p) => p.id));
    for (const [id, a] of this.avatars) {
      if (!ids.has(id)) {
        this.disposeAvatar(a);
        this.avatars.delete(id);
      }
    }
    for (const p of players) {
      if (p.id !== this.o.userId && !this.avatars.has(p.id))
        this.avatars.set(p.id, this.makeAvatar(p.id, p.name));
    }
    this.netLast.at = -10;
    this.patch({ players });
  }

  private onRemoteState(s: NetState): void {
    const a = this.avatars.get(s.id);
    if (!a || !Number.isFinite(s.x + s.y + s.z + s.ry)) return;
    a.tx = s.x;
    a.ty = s.y;
    a.tz = s.z;
    a.try = s.ry;
    if (!a.seen) {
      a.seen = true;
      a.group.position.set(s.x, s.y, s.z);
      a.group.rotation.y = s.ry;
      a.group.visible = true;
    }
  }

  private updateNet(dt: number): void {
    const t = 1 - Math.exp(-12 * dt);
    for (const a of this.avatars.values()) {
      if (!a.seen) continue;
      const p = a.group.position;
      const far = Math.abs(p.x - a.tx) + Math.abs(p.y - a.ty) + Math.abs(p.z - a.tz) > 8;
      if (far) p.set(a.tx, a.ty, a.tz);
      else p.set(p.x + (a.tx - p.x) * t, p.y + (a.ty - p.y) * t, p.z + (a.tz - p.z) * t);
      const dy = a.try - a.group.rotation.y;
      a.group.rotation.y += Math.atan2(Math.sin(dy), Math.cos(dy)) * t;
    }
    const net = this.net;
    if (!net) return;
    this.netAcc += dt;
    if (this.netAcc < net.tick) return;
    this.netAcc = 0;
    if (document.hidden) return;
    const b = this.body;
    const x = Math.round(b.x * 100) / 100;
    const y = Math.round(b.y * 100) / 100;
    const z = Math.round(b.z * 100) / 100;
    const ry = Math.round(this.yaw * 100) / 100;
    const l = this.netLast;
    const moved = Math.abs(x - l.x) + Math.abs(y - l.y) + Math.abs(z - l.z) + Math.abs(ry - l.ry) > 0.01;
    if (!moved && this.elapsed - l.at < 1) return;
    this.netLast = { x, y, z, ry, at: this.elapsed };
    net.sendState(x, y, z, ry);
  }

  // ---------- frame ----------
  private frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const cap = this.settings.fpsCap;
    if (cap > 0 && now - this.lastFrame < 1000 / cap - 2) return;
    const raw = (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    const dt = Math.min(raw, 0.05);
    this.frames++;
    this.fpsTime += raw;
    if (this.fpsTime >= 1) {
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
    }
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  private update(dt: number): void {
    this.elapsed += dt;
    this.stream(this.hud.ready ? 5 : 40);
    this.updateSky();
    if (!this.hud.ready) {
      this.tryReady();
      this.placeCamera();
      return;
    }
    const b = this.body;
    const k = this.keys;
    let sprinting = false;

    if (this.active) {
      this.yaw += ((k.has("ArrowLeft") ? 1 : 0) - (k.has("ArrowRight") ? 1 : 0)) * 2 * dt;
      this.pitch = Math.max(
        -1.55,
        Math.min(1.55, this.pitch + ((k.has("ArrowUp") ? 1 : 0) - (k.has("ArrowDown") ? 1 : 0)) * 1.5 * dt),
      );
      const shift = k.has("ShiftLeft") || k.has("ShiftRight");
      const forward = (k.has("KeyW") ? 1 : 0) - (k.has("KeyS") ? 1 : 0);
      const strafe = (k.has("KeyD") ? 1 : 0) - (k.has("KeyA") ? 1 : 0);
      sprinting =
        !b.flying &&
        shift &&
        forward > 0 &&
        (this.creative || this.vitals.hunger > SPRINT_MIN_HUNGER);
      if (this.world.isLoaded(Math.floor(b.x), Math.floor(b.z))) {
        const fall = stepBody(
          this.world,
          b,
          {
            forward,
            strafe,
            yaw: this.yaw,
            jump: k.has("Space"),
            down: shift,
            sprint: sprinting,
          },
          dt,
        );
        if (!this.creative && fall > 0) damage(this.vitals, fallDamage(fall));
      }
      if (b.flying && b.onGround) this.toggleFly();
      if (!this.creative) {
        stepVitals(this.vitals, dt, { sprinting, underwater: b.headInWater });
        if (b.y < -20) this.vitals.health = 0;
        if (this.vitals.health <= 0) this.die();
      } else if (b.y < -20) {
        b.y = CH;
        b.vy = 0;
      }
      this.interact(dt);
    } else {
      this.highlight.visible = false;
      this.crack.visible = false;
      this.breakProgress = 0;
    }

    this.placeCamera();
    this.updateNet(dt);

    if (this.editTimer > 0) {
      this.editTimer -= dt;
      if (this.editTimer <= 0) void this.flushEdits();
    }
    this.saveTimer -= dt;
    if (this.saveTimer <= 0) {
      this.saveTimer = 20;
      void this.savePlayer();
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.12;
      this.patch({
        health: Math.ceil(this.vitals.health),
        hunger: Math.ceil(this.vitals.hunger),
        air: Math.ceil(this.vitals.air),
        breaking: Math.round(this.breakProgress * 20) / 20,
        underwater: b.headInWater,
        flying: b.flying,
        ...(this.debug
          ? { fps: this.fps, x: Math.floor(b.x), y: Math.floor(b.y), z: Math.floor(b.z) }
          : {}),
      });
    }
  }

  private die(): void {
    this.dead = true;
    this.onBlur();
    if (this.locked) document.exitPointerLock();
    this.fallbackActive = false;
    this.patch({ health: 0 });
    this.syncFlags();
  }

  private interact(dt: number): void {
    const b = this.body;
    const cp = Math.cos(this.pitch);
    const dx = -Math.sin(this.yaw) * cp;
    const dy = Math.sin(this.pitch);
    const dz = -Math.cos(this.yaw) * cp;
    const hit = raycast(this.world, b.x, b.y + EYE_HEIGHT, b.z, dx, dy, dz, REACH);
    this.target = hit;
    this.breakCooldown -= dt;
    this.useCooldown -= dt;
    if (!hit) {
      this.highlight.visible = false;
      this.crack.visible = false;
      this.breakProgress = 0;
      return;
    }
    this.highlight.visible = true;
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);

    if (this.rmb && this.locked && this.useCooldown <= 0) {
      this.useItem();
      this.useCooldown = 0.22;
    }

    if (!this.lmb) {
      this.breakProgress = 0;
    } else if (this.creative) {
      if (this.breakCooldown <= 0 && hit.id !== B.BEDROCK) {
        this.breakTarget(hit);
        this.breakCooldown = 0.2;
      }
    } else {
      const key = `${hit.x},${hit.y},${hit.z}`;
      if (key !== this.breakKey) {
        this.breakKey = key;
        this.breakProgress = 0;
      }
      const t = breakTime(hit.id, this.heldId());
      if (t === Infinity) this.breakProgress = 0;
      else {
        this.breakProgress += dt / t;
        if (this.breakProgress >= 1) {
          this.breakProgress = 0;
          this.breakTarget(hit);
        }
      }
    }
    this.crack.visible = this.breakProgress > 0;
    if (this.crack.visible) {
      this.crack.position.copy(this.highlight.position);
      (this.crack.material as MeshBasicMaterial).opacity = this.breakProgress * 0.6;
    }
  }

  private placeCamera(): void {
    const b = this.body;
    this.camera.position.set(b.x, b.y + EYE_HEIGHT, b.z);
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  private updateSky(): void {
    const t =
      this.timeOverride ?? ((Date.now() / 1000 + DAY_SECONDS * 0.2) % DAY_SECONDS) / DAY_SECONDS;
    const angle = t * Math.PI * 2;
    const elev = Math.sin(angle);
    let day = (elev + 0.2) / 0.45;
    day = day < 0 ? 0 : day > 1 ? 1 : day;
    day = day * day * (3 - 2 * day);
    const bright = 0.2 + 0.8 * day;
    const R = this.settings.renderDistance;
    const far = (R + 1) * CS;
    if (this.body.headInWater) {
      this.sky.copy(SKY_WATER).multiplyScalar(bright);
      this.fog.near = 1;
      this.fog.far = 22;
    } else {
      this.sky.copy(SKY_NIGHT).lerp(SKY_DAY, day);
      this.fog.near = far * 0.55;
      this.fog.far = far * 0.98;
    }
    this.matOpaque.color.setScalar(bright);
    this.matWater.color.setScalar(bright);
    const dist = far * 1.2;
    const cam = this.camera.position;
    this.sun.visible = elev > -0.15 && !this.body.headInWater;
    this.sun.position.set(
      cam.x + Math.cos(angle) * dist,
      cam.y + elev * dist,
      cam.z + 0.25 * dist,
    );
    this.sun.scale.setScalar(dist * 0.12);
    this.sun.lookAt(cam);
  }
}
