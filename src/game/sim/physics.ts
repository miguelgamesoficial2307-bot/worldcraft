import { B, SOLID } from "./blocks";
import type { World } from "./world";

export const PLAYER_HALF = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const EYE_HEIGHT = 1.62;

// Feel constants.
export const WALK_SPEED = 4.3;
export const SPRINT_SPEED = 5.8;
export const SWIM_SPEED = 2.4;
export const FLY_SPEED = 10;
export const GRAVITY = 28;
export const JUMP_SPEED = 8.6;
export const MAX_FALL = 50;

export interface Body {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
  inWater: boolean;
  headInWater: boolean;
  flying: boolean;
  /** Highest point since the body last stood on something. */
  fallPeak: number;
}

export interface MoveInput {
  forward: number;
  strafe: number;
  yaw: number;
  jump: boolean;
  down: boolean;
  sprint: boolean;
}

export function newBody(x: number, y: number, z: number): Body {
  return {
    x,
    y,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    onGround: false,
    inWater: false,
    headInWater: false,
    flying: false,
    fallPeak: y,
  };
}

export function collides(world: World, x: number, y: number, z: number): boolean {
  return boxCollides(world, x, y, z, PLAYER_HALF, PLAYER_HEIGHT);
}

/** True when a box standing at (x, y, z) overlaps a solid block. */
export function boxCollides(world: World, x: number, y: number, z: number, half: number, height: number): boolean {
  const x0 = Math.floor(x - half);
  const x1 = Math.floor(x + half);
  const y0 = Math.floor(y);
  const y1 = Math.floor(y + height);
  const z0 = Math.floor(z - half);
  const z1 = Math.floor(z + half);
  for (let by = y0; by <= y1; by++)
    for (let bz = z0; bz <= z1; bz++)
      for (let bx = x0; bx <= x1; bx++) if (SOLID[world.getBlock(bx, by, bz)]) return true;
  return false;
}

const EPS = 0.001;

/** Moves the body one step. Returns the fall distance when it lands, else 0. */
export function stepBody(world: World, b: Body, inp: MoveInput, dt: number): number {
  b.inWater = world.getBlock(Math.floor(b.x), Math.floor(b.y + 0.4), Math.floor(b.z)) === B.WATER;
  b.headInWater =
    world.getBlock(Math.floor(b.x), Math.floor(b.y + EYE_HEIGHT), Math.floor(b.z)) === B.WATER;

  const sin = Math.sin(inp.yaw);
  const cos = Math.cos(inp.yaw);
  let wx = -sin * inp.forward + cos * inp.strafe;
  let wz = -cos * inp.forward - sin * inp.strafe;
  const len = Math.hypot(wx, wz);
  if (len > 1) {
    wx /= len;
    wz /= len;
  }
  const speed = b.flying
    ? FLY_SPEED * (inp.sprint ? 2 : 1)
    : b.inWater
      ? SWIM_SPEED
      : inp.sprint
        ? SPRINT_SPEED
        : WALK_SPEED;
  const k = b.flying ? 8 : b.onGround ? 14 : b.inWater ? 5 : 3.5;
  const a = Math.min(1, k * dt);
  b.vx += (wx * speed - b.vx) * a;
  b.vz += (wz * speed - b.vz) * a;

  if (b.flying) {
    const ty = ((inp.jump ? 1 : 0) - (inp.down ? 1 : 0)) * speed * 0.8;
    b.vy += (ty - b.vy) * Math.min(1, 8 * dt);
  } else if (b.inWater) {
    b.vy -= 7 * dt;
    if (b.vy < -2.6) b.vy += (-2.6 - b.vy) * Math.min(1, 6 * dt);
    if (inp.jump) b.vy = Math.min(3.4, b.vy + 22 * dt);
  } else {
    b.vy = Math.max(-MAX_FALL, b.vy - GRAVITY * dt);
    if (inp.jump && b.onGround) b.vy = JUMP_SPEED;
  }

  const maxV = Math.max(Math.abs(b.vx), Math.abs(b.vy), Math.abs(b.vz));
  const steps = Math.max(1, Math.ceil((maxV * dt) / 0.4));
  const sdt = dt / steps;
  let landed = 0;
  let blockedSide = false;

  for (let s = 0; s < steps; s++) {
    // Y
    let ny = b.y + b.vy * sdt;
    if (collides(world, b.x, ny, b.z)) {
      if (b.vy < 0) {
        ny = Math.floor(ny) + 1;
        if (!b.onGround) landed = Math.max(landed, b.fallPeak - ny);
        b.onGround = true;
      } else {
        ny = Math.floor(ny + PLAYER_HEIGHT) - PLAYER_HEIGHT - EPS;
      }
      b.vy = 0;
      if (collides(world, b.x, ny, b.z)) ny = b.y;
    } else if (b.vy !== 0) {
      b.onGround = false;
    }
    b.y = ny;

    // X
    let nx = b.x + b.vx * sdt;
    if (collides(world, nx, b.y, b.z)) {
      nx =
        b.vx > 0
          ? Math.floor(nx + PLAYER_HALF) - PLAYER_HALF - EPS
          : Math.floor(nx - PLAYER_HALF) + 1 + PLAYER_HALF + EPS;
      if (collides(world, nx, b.y, b.z)) nx = b.x;
      b.vx = 0;
      blockedSide = true;
    }
    b.x = nx;

    // Z
    let nz = b.z + b.vz * sdt;
    if (collides(world, b.x, b.y, nz)) {
      nz =
        b.vz > 0
          ? Math.floor(nz + PLAYER_HALF) - PLAYER_HALF - EPS
          : Math.floor(nz - PLAYER_HALF) + 1 + PLAYER_HALF + EPS;
      if (collides(world, b.x, b.y, nz)) nz = b.z;
      b.vz = 0;
      blockedSide = true;
    }
    b.z = nz;
  }

  // Climb out of water onto a ledge.
  if (b.inWater && blockedSide && inp.jump && !b.flying) b.vy = Math.max(b.vy, 6);

  if (b.onGround || b.inWater || b.flying) {
    if (b.inWater || b.flying) landed = 0;
    b.fallPeak = b.y;
  } else if (b.y > b.fallPeak) {
    b.fallPeak = b.y;
  }
  return landed;
}

/** Distance along a ray to a box, or Infinity when it misses. */
export function rayBox(
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
): number {
  let tmin = 0;
  let tmax = Infinity;
  const o = [ox, oy, oz];
  const d = [dx, dy, dz];
  const lo = [x0, y0, z0];
  const hi = [x1, y1, z1];
  for (let i = 0; i < 3; i++) {
    const di = d[i]!;
    if (Math.abs(di) < 1e-9) {
      if (o[i]! < lo[i]! || o[i]! > hi[i]!) return Infinity;
      continue;
    }
    let a = (lo[i]! - o[i]!) / di;
    let b = (hi[i]! - o[i]!) / di;
    if (a > b) [a, b] = [b, a];
    if (a > tmin) tmin = a;
    if (b < tmax) tmax = b;
    if (tmin > tmax) return Infinity;
  }
  return tmin;
}

export interface RayHit {
  x: number;
  y: number;
  z: number;
  /** The empty cell in front of the hit face. */
  px: number;
  py: number;
  pz: number;
  id: number;
}

/** Walks the voxel grid along a ray; water and air are passed through. */
export function raycast(
  world: World,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDist: number,
): RayHit | null {
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const sx = dx > 0 ? 1 : -1;
  const sy = dy > 0 ? 1 : -1;
  const sz = dz > 0 ? 1 : -1;
  const tdx = dx === 0 ? Infinity : Math.abs(1 / dx);
  const tdy = dy === 0 ? Infinity : Math.abs(1 / dy);
  const tdz = dz === 0 ? Infinity : Math.abs(1 / dz);
  let tx = dx === 0 ? Infinity : (dx > 0 ? x + 1 - ox : ox - x) * tdx;
  let ty = dy === 0 ? Infinity : (dy > 0 ? y + 1 - oy : oy - y) * tdy;
  let tz = dz === 0 ? Infinity : (dz > 0 ? z + 1 - oz : oz - z) * tdz;
  let px = x;
  let py = y;
  let pz = z;
  for (let i = 0; i < 64; i++) {
    const id = world.getBlock(x, y, z);
    if (id !== B.AIR && id !== B.WATER) return { x, y, z, px, py, pz, id };
    px = x;
    py = y;
    pz = z;
    let t: number;
    if (tx < ty && tx < tz) {
      t = tx;
      x += sx;
      tx += tdx;
    } else if (ty < tz) {
      t = ty;
      y += sy;
      ty += tdy;
    } else {
      t = tz;
      z += sz;
      tz += tdz;
    }
    if (t > maxDist) return null;
  }
  return null;
}
