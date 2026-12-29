import { B, LIGHT, SEE_THROUGH } from "./blocks";
import { fbm2, hash2, hash3, noise2, noise3 } from "./rng";

export const CS = 16;
export const CH = 80;
export const SEA = 28;

const BIOME_PLAINS = 0;
const BIOME_DESERT = 1;
const BIOME_SNOW = 2;

/** Each dimension is a far-away strip of the same world, this many chunks wide. */
export const DIM_CHUNKS = 4096;
export const DIM_BLOCKS = DIM_CHUNKS * CS;
export const DIM_NAMES = ["Mundo normal", "Dimensão Rosa", "Dimensão de Magma", "Dimensão dos Deuses"];

/** 0 = normal world, 1 = pink, 2 = magma, 3 = gods. */
export function dimOfChunk(cx: number): number {
  const d = Math.floor((cx + DIM_CHUNKS / 2) / DIM_CHUNKS);
  return d < 0 ? 0 : d > 3 ? 3 : d;
}

export function dimOfX(x: number): number {
  return dimOfChunk(Math.floor(x) >> 4);
}

/** Where portals lead and where the boss arena is. */
export function dimCenter(dim: number): { x: number; z: number } {
  return { x: dim * DIM_BLOCKS + 8, z: 8 };
}

export function chunkKey(cx: number, cz: number): number {
  return (cx + 32768) * 65536 + (cz + 32768);
}

export class Chunk {
  readonly data = new Uint8Array(CS * CS * CH);
  /** Highest light-blocking block per column, -1 when empty. */
  readonly hm = new Int16Array(CS * CS);
  maxY = 0;
  dirty = true;
  /** Indexes of the light-giving blocks. */
  lights: number[] = [];
  constructor(
    readonly cx: number,
    readonly cz: number,
  ) {}

  recalcColumn(x: number, z: number): void {
    const d = this.data;
    let top = -1;
    for (let y = CH - 1; y >= 0; y--) {
      const id = d[(y * CS + z) * CS + x]!;
      if (id !== B.AIR) {
        if (y > this.maxY) this.maxY = y;
        if (SEE_THROUGH[id] === 0) {
          top = y;
          break;
        }
      }
    }
    this.hm[z * CS + x] = top;
  }

  recalcAll(): void {
    this.maxY = 0;
    for (let z = 0; z < CS; z++) for (let x = 0; x < CS; x++) this.recalcColumn(x, z);
    this.scanLights();
  }

  scanLights(): void {
    const out: number[] = [];
    const d = this.data;
    const n = Math.min(CH, this.maxY + 1) * CS * CS;
    for (let i = 0; i < n; i++) if (LIGHT[d[i]!]) out.push(i);
    this.lights = out;
  }
}

export class World {
  readonly chunks = new Map<number, Chunk>();
  /** Player changes per chunk: block index -> block id. */
  readonly edits = new Map<number, Map<number, number>>();
  private readonly hs = new Int16Array(20 * 20);
  private readonly bio = new Uint8Array(20 * 20);
  private lastKey = -1;
  private lastChunk: Chunk | undefined;

  constructor(readonly seed: number) {}

  heightAt(x: number, z: number): number {
    const s = this.seed;
    let cont = (fbm2(x / 220, z / 220, s, 3) - 0.5) * 2.4 + 0.5;
    cont = cont < 0 ? 0 : cont > 1 ? 1 : cont;
    const hills = fbm2(x / 56, z / 56, s + 101, 4);
    const m = noise2(x / 150, z / 150, s + 202) - 0.55;
    const mount = m > 0 ? m * 2.2 : 0;
    const h = SEA - 5 + cont * 26 + (hills - 0.5) * 16 + mount * 34 * (0.5 + hills);
    return Math.max(2, Math.min(CH - 14, Math.floor(h)));
  }

  private biomeAt(x: number, z: number, h: number): number {
    if (h > SEA + 26) return BIOME_SNOW;
    if (h < SEA + 14 && noise2(x / 170, z / 170, this.seed + 303) > 0.62) return BIOME_DESERT;
    return BIOME_PLAINS;
  }

  private isCave(x: number, y: number, z: number): boolean {
    const a = noise3(x * 0.055, y * 0.085, z * 0.055, this.seed + 10);
    if (a < 0.44 || a > 0.56) return false;
    const b = noise3(x * 0.055, y * 0.085, z * 0.055, this.seed + 11);
    return b > 0.44 && b < 0.56;
  }

  get(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  generate(cx: number, cz: number): Chunk {
    const c = new Chunk(cx, cz);
    const d = c.data;
    const seed = this.seed;
    const hs = this.hs;
    const bio = this.bio;
    const ox = cx * CS;
    const oz = cz * CS;
    const dim = dimOfChunk(cx);
    if (dim > 0) {
      this.genDim(d, ox, oz, dim);
      return this.finish(c);
    }

    for (let lz = -2; lz < 18; lz++) {
      for (let lx = -2; lx < 18; lx++) {
        const h = this.heightAt(ox + lx, oz + lz);
        const i = (lz + 2) * 20 + lx + 2;
        hs[i] = h;
        bio[i] = this.biomeAt(ox + lx, oz + lz, h);
      }
    }

    for (let z = 0; z < CS; z++) {
      for (let x = 0; x < CS; x++) {
        const hi = (z + 2) * 20 + x + 2;
        const h = hs[hi]!;
        const b = bio[hi]!;
        const wx = ox + x;
        const wz = oz + z;
        const shallow = h <= SEA + 1;
        for (let y = 0; y <= h; y++) {
          let id: number;
          if (y === 0) id = B.BEDROCK;
          else if (y >= 2 && !(shallow && y > h - 6) && this.isCave(wx, y, wz)) id = B.AIR;
          else if (y < h - 3) {
            id = B.STONE;
            if (noise3(wx * 0.33, y * 0.33, wz * 0.33, seed + 20) > 0.8) {
              const t = hash3(wx >> 3, y >> 3, wz >> 3, seed + 21);
              if (t < 0.5) id = B.COAL_ORE;
              else if (t < 0.85) id = y < 46 ? B.IRON_ORE : B.COAL_ORE;
              else id = y < 18 ? B.DIAMOND_ORE : B.IRON_ORE;
            } else if (y < 30 && noise3(wx * 0.21, y * 0.21, wz * 0.21, seed + 40) > 0.84) {
              id = B.PINK_STONE;
            }
          } else if (y < h) {
            id = b === BIOME_DESERT || shallow ? B.SAND : B.DIRT;
          } else if (shallow) id = h < SEA - 6 ? B.GRAVEL : B.SAND;
          else if (b === BIOME_DESERT) id = B.SAND;
          else if (b === BIOME_SNOW) id = B.SNOW;
          else id = B.GRASS;
          d[(y * CS + z) * CS + x] = id;
        }
        for (let y = h + 1; y <= SEA; y++) d[(y * CS + z) * CS + x] = B.WATER;
      }
    }

    // Trees and bushes; trees may start in a neighbouring chunk.
    for (let lz = -2; lz < 18; lz++) {
      for (let lx = -2; lx < 18; lx++) {
        const hi = (lz + 2) * 20 + lx + 2;
        const h = hs[hi]!;
        if (h <= SEA + 1 || bio[hi] !== BIOME_PLAINS) continue;
        const wx = ox + lx;
        const wz = oz + lz;
        const r = hash2(wx, wz, seed + 30);
        const inside = lx >= 0 && lx < CS && lz >= 0 && lz < CS;
        if (r < 0.014) {
          if (this.isCave(wx, h, wz)) continue;
          const th = 4 + Math.floor(hash2(wx, wz, seed + 31) * 3);
          for (let dy = th - 2; dy <= th + 1; dy++) {
            const rad = dy < th ? 2 : 1;
            for (let dz = -rad; dz <= rad; dz++) {
              for (let dx = -rad; dx <= rad; dx++) {
                const x = lx + dx;
                const z = lz + dz;
                if (x < 0 || x >= CS || z < 0 || z >= CS) continue;
                if (
                  Math.abs(dx) === rad &&
                  Math.abs(dz) === rad &&
                  hash3(wx + dx, dy, wz + dz, seed + 32) < 0.6
                )
                  continue;
                const i = ((h + dy) * CS + z) * CS + x;
                if (d[i] === B.AIR) d[i] = B.LEAVES;
              }
            }
          }
          if (inside) for (let dy = 1; dy <= th; dy++) d[((h + dy) * CS + lz) * CS + lx] = B.LOG;
        } else if (r > 0.992 && inside) {
          const i = ((h + 1) * CS + lz) * CS + lx;
          if (d[i] === B.AIR && d[i - CS * CS] === B.GRASS) d[i] = B.BUSH;
        }
      }
    }

    return this.finish(c);
  }

  private finish(c: Chunk): Chunk {
    const k = chunkKey(c.cx, c.cz);
    const edits = this.edits.get(k);
    if (edits) for (const [i, id] of edits) c.data[i] = id;
    c.recalcAll();
    this.chunks.set(k, c);
    return c;
  }

  /** Terrain of the three boss dimensions, each with a flat arena at its centre. */
  private genDim(d: Uint8Array, ox: number, oz: number, dim: number): void {
    const seed = this.seed + dim * 1000;
    const base = dim * DIM_BLOCKS;
    for (let z = 0; z < CS; z++) {
      for (let x = 0; x < CS; x++) {
        const wx = ox + x;
        const wz = oz + z;
        const rx = wx - base;
        const dist = Math.hypot(rx - 8, wz - 8);
        const col = z * CS + x;
        const flat = dist < 16 ? 0 : dist < 28 ? (dist - 16) / 12 : 1;
        if (dim === 3) {
          let m = fbm2(rx / 46, wz / 46, seed, 3);
          m = Math.max(m, 0.8 - dist / 90);
          if (m <= 0.52) continue;
          const t = m - 0.52;
          const bump = (fbm2(rx / 12, wz / 12, seed + 1, 2) - 0.5) * 4 * flat;
          const top = Math.floor(40 + Math.min(t * 40, 6) * flat + 2 * (1 - flat) + bump);
          const bottom = Math.max(1, Math.floor(40 - t * 90));
          for (let y = bottom; y <= top; y++) {
            d[y * CS * CS + col] = hash3(wx, y, wz, seed + 5) > 0.985 ? B.GODS : B.CLOUD;
          }
          continue;
        }
        const rough = (fbm2(rx / 55, wz / 55, seed, 4) - 0.5) * (dim === 1 ? 26 : 36);
        const h = Math.max(4, Math.min(CH - 20, Math.floor(32 + rough * flat)));
        const ground = dim === 1 ? B.PINK_STONE : B.BASALT;
        const ore = dim === 1 ? B.MAGMA : B.GODS;
        const rarity = dim === 1 ? 0.8 : 0.83;
        for (let y = 0; y <= h; y++) {
          let id: number = ground;
          if (y === 0) id = B.BEDROCK;
          else if (flat === 1 && y >= 2 && this.isCave(wx, y, wz)) id = B.AIR;
          else if (y < h - 1 && noise3(wx * 0.25, y * 0.25, wz * 0.25, seed + 5) > rarity) id = ore;
          d[y * CS * CS + col] = id;
        }
        // Magma lakes fill the low ground of the magma dimension.
        if (dim === 2) for (let y = h + 1; y <= 26; y++) d[y * CS * CS + col] = B.MAGMA;
      }
    }
  }

  unload(cx: number, cz: number): void {
    const k = chunkKey(cx, cz);
    this.chunks.delete(k);
    if (this.lastKey === k) {
      this.lastKey = -1;
      this.lastChunk = undefined;
    }
  }

  private chunkAt(cx: number, cz: number): Chunk | undefined {
    const k = chunkKey(cx, cz);
    if (k === this.lastKey) return this.lastChunk;
    const c = this.chunks.get(k);
    if (c) {
      this.lastKey = k;
      this.lastChunk = c;
    }
    return c;
  }

  /** Block at world coordinates. Unloaded chunks and the sky read as air. */
  getBlock(x: number, y: number, z: number): number {
    if (y < 0) return B.BEDROCK;
    if (y >= CH) return B.AIR;
    const c = this.chunkAt(x >> 4, z >> 4);
    if (!c) return B.AIR;
    return c.data[(y * CS + (z & 15)) * CS + (x & 15)]!;
  }

  isLoaded(x: number, z: number): boolean {
    return this.chunkAt(x >> 4, z >> 4) !== undefined;
  }

  /**
   * Changes a block and records it as a player edit.
   * Returns the chunks (cx, cz pairs) whose mesh must be rebuilt.
   */
  setBlock(x: number, y: number, z: number, id: number): [number, number][] {
    if (y < 0 || y >= CH) return [];
    const cx = x >> 4;
    const cz = z >> 4;
    const lx = x & 15;
    const lz = z & 15;
    const idx = (y * CS + lz) * CS + lx;
    const k = chunkKey(cx, cz);
    let e = this.edits.get(k);
    if (!e) {
      e = new Map();
      this.edits.set(k, e);
    }
    e.set(idx, id);
    const touched: [number, number][] = [];
    const c = this.chunks.get(k);
    if (!c) return touched;
    const old = c.data[idx]!;
    c.data[idx] = id;
    c.recalcColumn(lx, lz);
    const lit = LIGHT[old]! > 0 || LIGHT[id]! > 0;
    if (lit) c.scanLights();
    const mark = (ax: number, az: number) => {
      const n = this.get(ax, az);
      if (n) {
        n.dirty = true;
        touched.push([ax, az]);
      }
    };
    mark(cx, cz);
    if (lx === 0) mark(cx - 1, cz);
    if (lx === 15) mark(cx + 1, cz);
    if (lz === 0) mark(cx, cz - 1);
    if (lz === 15) mark(cx, cz + 1);
    if (lit) {
      // Light reaches into every neighbour.
      for (let dz = -1; dz <= 1; dz++)
        for (let dx = -1; dx <= 1; dx++)
          if ((dx !== 0 || dz !== 0) && !touched.some((t) => t[0] === cx + dx && t[1] === cz + dz))
            mark(cx + dx, cz + dz);
    }
    return touched;
  }

  /** Y of the first free block above the highest solid block of a loaded column. */
  surfaceY(x: number, z: number): number {
    for (let y = CH - 1; y >= 0; y--) {
      const id = this.getBlock(x, y, z);
      if (id !== B.AIR && id !== B.WATER) return y + 1;
    }
    return SEA + 1;
  }

  /** A dry spot near the origin, from the terrain formula alone. */
  findSpawn(): { x: number; z: number } {
    for (let i = 0; i < 400; i++) {
      const a = i * 0.7;
      const r = i * 3;
      const x = Math.floor(Math.cos(a) * r) + 8;
      const z = Math.floor(Math.sin(a) * r) + 8;
      if (this.heightAt(x, z) > SEA + 1) return { x, z };
    }
    return { x: 8, z: 8 };
  }
}
