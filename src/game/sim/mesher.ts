import { B, SEE_THROUGH, TILE_BOTTOM, TILE_SIDE, TILE_TOP } from "./blocks";
import { CH, CS, type Chunk, type World } from "./world";

export const ATLAS_TILES = 8;

export interface MeshData {
  /** 3 per vertex. Bytes for solid blocks, floats for water. */
  pos: Uint8Array | Float32Array;
  uv: Float32Array;
  /** 3 per vertex, 0..255. */
  col: Uint8Array;
  idx: Uint16Array | Uint32Array;
}

class Buf {
  pos = new Float32Array(4096 * 3);
  uv = new Float32Array(4096 * 2);
  col = new Uint8Array(4096 * 3);
  n = 0;

  reset(): void {
    this.n = 0;
  }

  grow(): void {
    const p = new Float32Array(this.pos.length * 2);
    p.set(this.pos);
    this.pos = p;
    const u = new Float32Array(this.uv.length * 2);
    u.set(this.uv);
    this.uv = u;
    const c = new Uint8Array(this.col.length * 2);
    c.set(this.col);
    this.col = c;
  }

  build(bytes: boolean): MeshData | null {
    const n = this.n;
    if (n === 0) return null;
    const quads = n / 4;
    const idx = n > 65535 ? new Uint32Array(quads * 6) : new Uint16Array(quads * 6);
    for (let q = 0, i = 0, v = 0; q < quads; q++, i += 6, v += 4) {
      idx[i] = v;
      idx[i + 1] = v + 1;
      idx[i + 2] = v + 2;
      idx[i + 3] = v;
      idx[i + 4] = v + 2;
      idx[i + 5] = v + 3;
    }
    const src = this.pos.subarray(0, n * 3);
    return {
      pos: bytes ? new Uint8Array(src) : new Float32Array(src),
      uv: this.uv.slice(0, n * 2),
      col: this.col.slice(0, n * 3),
      idx,
    };
  }
}

const opaque = new Buf();
const water = new Buf();

// Per direction: normal, then 4 corners (counter-clockwise seen from outside).
const DIRS = [
  [1, 0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1, 1, 1],
  [-1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0, 1, 0],
  [0, 1, 0, 0, 1, 1, 1, 1, 1, 1, 1, 0, 0, 1, 0],
  [0, -1, 0, 0, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1],
  [0, 0, 1, 0, 0, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1],
  [0, 0, -1, 1, 0, 0, 0, 0, 0, 0, 1, 0, 1, 1, 0],
] as const;
const SHADE = [0.72, 0.72, 1, 0.42, 0.58, 0.58];
const UV_U = [0, 1, 1, 0];
const UV_V = [0, 0, 1, 1];
const TILE = 1 / ATLAS_TILES;
const INSET = 0.0015;

export interface ChunkMeshData {
  opaque: MeshData | null;
  water: MeshData | null;
}

/** Builds the visible faces of a chunk. Its four neighbours should be loaded. */
export function meshChunk(world: World, c: Chunk): ChunkMeshData {
  opaque.reset();
  water.reset();
  const data = c.data;
  const hm = c.hm;
  const xp = world.get(c.cx + 1, c.cz);
  const xn = world.get(c.cx - 1, c.cz);
  const zp = world.get(c.cx, c.cz + 1);
  const zn = world.get(c.cx, c.cz - 1);
  const maxY = Math.min(CH - 1, c.maxY);

  for (let y = 0; y <= maxY; y++) {
    for (let z = 0; z < CS; z++) {
      for (let x = 0; x < CS; x++) {
        const id = data[(y * CS + z) * CS + x]!;
        if (id === B.AIR) continue;
        const isWater = id === B.WATER;
        const buf = isWater ? water : opaque;
        for (let d = 0; d < 6; d++) {
          const dir = DIRS[d]!;
          const ax = x + dir[0];
          const ay = y + dir[1];
          const az = z + dir[2];
          let nb: number;
          let top: number;
          if (ay < 0) continue;
          if (ax < 0) {
            nb = xn ? xn.data[(ay * CS + az) * CS + 15]! : 0;
            top = xn ? xn.hm[az * CS + 15]! : -1;
          } else if (ax >= CS) {
            nb = xp ? xp.data[(ay * CS + az) * CS]! : 0;
            top = xp ? xp.hm[az * CS]! : -1;
          } else if (az < 0) {
            nb = zn ? zn.data[(ay * CS + 15) * CS + ax]! : 0;
            top = zn ? zn.hm[15 * CS + ax]! : -1;
          } else if (az >= CS) {
            nb = zp ? zp.data[ay * CS * CS + ax]! : 0;
            top = zp ? zp.hm[ax]! : -1;
          } else {
            nb = ay >= CH ? 0 : data[(ay * CS + az) * CS + ax]!;
            top = hm[az * CS + ax]!;
          }
          if (ay >= CH) nb = 0;
          if (nb !== B.AIR && (SEE_THROUGH[nb] === 0 || nb === id)) continue;

          let light = SHADE[d]!;
          if (ay <= top) light *= Math.max(0.28, 0.6 - (top - ay) * 0.03);
          const col = Math.round(light * 255);
          const tile = d === 2 ? TILE_TOP[id]! : d === 3 ? TILE_BOTTOM[id]! : TILE_SIDE[id]!;
          const u0 = (tile % ATLAS_TILES) * TILE;
          const v0 = 1 - (Math.floor(tile / ATLAS_TILES) + 1) * TILE;
          const h = isWater && (y + 1 >= CH || data[((y + 1) * CS + z) * CS + x] !== B.WATER) ? 0.875 : 1;

          if ((buf.n + 4) * 3 > buf.pos.length) buf.grow();
          let p = buf.n * 3;
          let u = buf.n * 2;
          for (let k = 0; k < 4; k++) {
            const o = 3 + k * 3;
            buf.pos[p] = x + dir[o]!;
            buf.pos[p + 1] = y + dir[o + 1]! * h;
            buf.pos[p + 2] = z + dir[o + 2]!;
            buf.col[p] = col;
            buf.col[p + 1] = col;
            buf.col[p + 2] = col;
            buf.uv[u] = u0 + (UV_U[k]! ? TILE - INSET : INSET);
            buf.uv[u + 1] = v0 + (UV_V[k]! ? TILE - INSET : INSET);
            p += 3;
            u += 2;
          }
          buf.n += 4;
        }
      }
    }
  }
  c.dirty = false;
  return { opaque: opaque.build(true), water: water.build(false) };
}
