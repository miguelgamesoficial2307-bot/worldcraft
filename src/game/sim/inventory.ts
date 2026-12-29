import { itemDef, type Recipe, type Station } from "./items";

/** Which crafting stations are within reach. */
export type Stations = Partial<Record<Station, boolean>>;

export type Slot = { id: number; count: number } | null;
export const INV_SIZE = 36;
export const HOTBAR_SIZE = 9;
/** Four armor slots follow the main inventory: head, chest, legs, feet. */
export const ARMOR_SLOTS = 4;
export const TOTAL_SIZE = INV_SIZE + ARMOR_SLOTS;

export function createInventory(): Slot[] {
  return new Array<Slot>(TOTAL_SIZE).fill(null);
}

function maxStack(id: number): number {
  return itemDef(id)?.stack ?? 64;
}

/** Adds items, filling existing stacks first. Returns what did not fit. */
export function addItem(inv: Slot[], id: number, count: number): number {
  const max = maxStack(id);
  let left = count;
  for (let i = 0; i < INV_SIZE && left > 0; i++) {
    const s = inv[i];
    if (s && s.id === id && s.count < max) {
      const n = Math.min(max - s.count, left);
      s.count += n;
      left -= n;
    }
  }
  for (let i = 0; i < INV_SIZE && left > 0; i++) {
    if (!inv[i]) {
      const n = Math.min(max, left);
      inv[i] = { id, count: n };
      left -= n;
    }
  }
  return left;
}

export function countItem(inv: Slot[], id: number): number {
  let n = 0;
  for (let i = 0; i < INV_SIZE; i++) {
    const s = inv[i];
    if (s && s.id === id) n += s.count;
  }
  return n;
}

/** Removes items; does nothing and returns false when there are not enough. */
export function removeItem(inv: Slot[], id: number, count: number): boolean {
  if (countItem(inv, id) < count) return false;
  let left = count;
  for (let i = INV_SIZE - 1; i >= 0 && left > 0; i--) {
    const s = inv[i];
    if (s && s.id === id) {
      const n = Math.min(s.count, left);
      s.count -= n;
      left -= n;
      if (s.count === 0) inv[i] = null;
    }
  }
  return true;
}

export function takeFromSlot(inv: Slot[], index: number, count: number): boolean {
  const s = inv[index];
  if (!s || s.count < count) return false;
  s.count -= count;
  if (s.count === 0) inv[index] = null;
  return true;
}

export function canCraft(inv: Slot[], recipe: Recipe, stations: Stations = {}): boolean {
  if (recipe.station && stations[recipe.station] !== true) return false;
  return recipe.inputs.every((i) => countItem(inv, i.id) >= i.count);
}

/** Crafts once. Leaves the inventory untouched when inputs or space are missing. */
export function craft(inv: Slot[], recipe: Recipe, stations: Stations = {}): boolean {
  if (!canCraft(inv, recipe, stations)) return false;
  const copy = inv.map((s) => (s ? { ...s } : null));
  for (const i of recipe.inputs) removeItem(copy, i.id, i.count);
  if (addItem(copy, recipe.output.id, recipe.output.count) > 0) return false;
  for (let i = 0; i < inv.length; i++) inv[i] = copy[i] ?? null;
  return true;
}

/** An armor slot only takes the matching armor piece. */
export function fitsSlot(slot: Slot, index: number): boolean {
  if (index < INV_SIZE || !slot) return true;
  return itemDef(slot.id)?.armor?.slot === index - INV_SIZE;
}

/** Total armor points of the worn pieces (0..20). */
export function armorPoints(inv: Slot[]): number {
  let n = 0;
  for (let i = INV_SIZE; i < TOTAL_SIZE; i++) {
    const s = inv[i];
    if (s) n += itemDef(s.id)?.armor?.points ?? 0;
  }
  return n;
}

/** Moves a stack: merges equal items, otherwise swaps. Returns false when it does not fit. */
export function moveSlot(inv: Slot[], from: number, to: number): boolean {
  if (from === to) return false;
  const a = inv[from] ?? null;
  const b = inv[to] ?? null;
  if (!a) return false;
  if (!fitsSlot(a, to) || !fitsSlot(b, from)) return false;
  if (b && b.id === a.id) {
    const n = Math.min(maxStack(a.id) - b.count, a.count);
    b.count += n;
    a.count -= n;
    if (a.count === 0) inv[from] = null;
    return true;
  }
  inv[from] = b;
  inv[to] = a;
  return true;
}

/** Rebuilds an inventory from saved JSON, dropping anything invalid. */
export function inventoryFromJson(json: unknown): Slot[] {
  const inv = createInventory();
  if (!Array.isArray(json)) return inv;
  for (let i = 0; i < TOTAL_SIZE; i++) {
    const s: unknown = json[i];
    if (s && typeof s === "object" && "id" in s && "count" in s) {
      const id = Number(s.id);
      const count = Math.floor(Number(s.count));
      if (itemDef(id) && count > 0) {
        const slot = { id, count: Math.min(count, maxStack(id)) };
        if (fitsSlot(slot, i)) inv[i] = slot;
      }
    }
  }
  return inv;
}
