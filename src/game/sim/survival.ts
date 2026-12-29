import { blockDef } from "./blocks";
import { itemDef } from "./items";

export const MAX_HEALTH = 20;
export const MAX_HUNGER = 20;
export const MAX_AIR = 10;

/** Blocks you can fall without getting hurt. */
export const SAFE_FALL = 3;
/** Seconds for one hunger point to drain while standing still. */
export const HUNGER_SECONDS = 45;
export const SPRINT_HUNGER_MULT = 3;
/** Hunger needed to heal on its own. */
export const REGEN_MIN_HUNGER = 18;
export const REGEN_SECONDS = 4;
export const STARVE_SECONDS = 4;
/** Below this hunger the player cannot sprint. */
export const SPRINT_MIN_HUNGER = 6;

export interface Vitals {
  health: number;
  hunger: number;
  air: number;
  regenTimer: number;
  starveTimer: number;
  drownTimer: number;
}

export function newVitals(): Vitals {
  return {
    health: MAX_HEALTH,
    hunger: MAX_HUNGER,
    air: MAX_AIR,
    regenTimer: 0,
    starveTimer: 0,
    drownTimer: 0,
  };
}

export function fallDamage(distance: number): number {
  return distance > SAFE_FALL ? Math.floor(distance - SAFE_FALL) : 0;
}

/** Each armor point blocks 4% of a hit, up to 80% with a full diamond set. */
export const ARMOR_PER_POINT = 0.04;

export function reduceDamage(amount: number, armor: number): number {
  return amount * (1 - Math.min(20, Math.max(0, armor)) * ARMOR_PER_POINT);
}

export function damage(v: Vitals, amount: number): void {
  v.health = Math.max(0, v.health - amount);
}

export interface VitalsContext {
  sprinting: boolean;
  underwater: boolean;
}

/** Advances hunger, healing, starvation and drowning. */
export function stepVitals(v: Vitals, dt: number, ctx: VitalsContext): void {
  if (v.health <= 0) return;
  const drain = (dt / HUNGER_SECONDS) * (ctx.sprinting ? SPRINT_HUNGER_MULT : 1);
  v.hunger = Math.max(0, v.hunger - drain);

  if (v.hunger >= REGEN_MIN_HUNGER && v.health < MAX_HEALTH) {
    v.regenTimer += dt;
    if (v.regenTimer >= REGEN_SECONDS) {
      v.regenTimer = 0;
      v.health = Math.min(MAX_HEALTH, v.health + 1);
      v.hunger = Math.max(0, v.hunger - 0.5);
    }
  } else {
    v.regenTimer = 0;
  }

  if (v.hunger <= 0) {
    v.starveTimer += dt;
    if (v.starveTimer >= STARVE_SECONDS) {
      v.starveTimer = 0;
      damage(v, 1);
    }
  } else {
    v.starveTimer = 0;
  }

  if (ctx.underwater) {
    v.air = Math.max(0, v.air - dt);
    if (v.air <= 0) {
      v.drownTimer += dt;
      if (v.drownTimer >= 1) {
        v.drownTimer = 0;
        damage(v, 2);
      }
    }
  } else {
    v.air = Math.min(MAX_AIR, v.air + dt * 4);
    v.drownTimer = 0;
  }
}

/** Eats a food item. Returns false when it is not food or hunger is full. */
export function eat(v: Vitals, itemId: number): boolean {
  const food = itemDef(itemId)?.food;
  if (!food || v.hunger >= MAX_HUNGER) return false;
  v.hunger = Math.min(MAX_HUNGER, v.hunger + food);
  return true;
}

const TIER_SPEED = [1, 2.5, 4, 6, 9];

/** Damage of one hit on a creature with the held item. */
export function attackDamage(heldItemId: number | null): number {
  const def = heldItemId == null ? undefined : itemDef(heldItemId);
  if (def?.weapon) return def.weapon;
  if (def?.tool) return 1 + def.tool.tier;
  return 1;
}

/** Seconds to break a block with the held item. Infinity = cannot be broken. */
export function breakTime(blockId: number, heldItemId: number | null): number {
  const b = blockDef(blockId);
  if (!b || b.hardness === Infinity) return Infinity;
  const tool = heldItemId == null ? undefined : itemDef(heldItemId)?.tool;
  const speed = tool && b.tool === tool.kind ? (TIER_SPEED[tool.tier] ?? 1) : 1;
  return b.hardness / speed;
}

/** What a broken block gives. `roll` is a random number in 0..1. */
export function dropFor(
  blockId: number,
  heldItemId: number | null,
  roll: number,
): { id: number; count: number } | null {
  const b = blockDef(blockId);
  if (!b || !b.drop) return null;
  if (b.minTier > 0) {
    const tool = heldItemId == null ? undefined : itemDef(heldItemId)?.tool;
    if (!tool || tool.kind !== b.tool || tool.tier < b.minTier) return null;
  }
  if (b.drop.chance !== undefined && roll >= b.drop.chance) return null;
  return { id: b.drop.id, count: b.drop.count };
}
