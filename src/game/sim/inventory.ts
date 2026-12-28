import { itemDef, type Recipe } from "./items";

export type Slot = { id: number; count: number } | null;
export const INV_SIZE = 36;
export const HOTBAR_SIZE = 9;

export function createInventory(): Slot[] {
  return new Array<Slot>(INV_SIZE).fill(null);
}

function maxStack(id: number): number {
  return itemDef(id)?.stack ?? 64;
}

/** Adds items, filling existing stacks first. Returns what did not fit. */
export function addItem(inv: Slot[], id: number, count: number): number {
  const max = maxStack(id);
  let left = count;
  for (let i = 0; i < inv.length && left > 0; i++) {
    const s = inv[i];
    if (s && s.id === id && s.count < max) {
      const n = Math.min(max - s.count, left);
      s.count += n;
      left -= n;
    }
  }
  for (let i = 0; i < inv.length && left > 0; i++) {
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
  for (const s of inv) if (s && s.id === id) n += s.count;
  return n;
}

/** Removes items; does nothing and returns false when there are not enough. */
export function removeItem(inv: Slot[], id: number, count: number): boolean {
  if (countItem(inv, id) < count) return false;
  let left = count;
  for (let i = inv.length - 1; i >= 0 && left > 0; i--) {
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

export function canCraft(inv: Slot[], recipe: Recipe): boolean {
  return recipe.inputs.every((i) => countItem(inv, i.id) >= i.count);
}

/** Crafts once. Leaves the inventory untouched when inputs or space are missing. */
export function craft(inv: Slot[], recipe: Recipe): boolean {
  if (!canCraft(inv, recipe)) return false;
  const copy = inv.map((s) => (s ? { ...s } : null));
  for (const i of recipe.inputs) removeItem(copy, i.id, i.count);
  if (addItem(copy, recipe.output.id, recipe.output.count) > 0) return false;
  for (let i = 0; i < inv.length; i++) inv[i] = copy[i] ?? null;
  return true;
}

/** Moves a stack: merges equal items, otherwise swaps. */
export function moveSlot(inv: Slot[], from: number, to: number): void {
  if (from === to) return;
  const a = inv[from] ?? null;
  const b = inv[to] ?? null;
  if (!a) return;
  if (b && b.id === a.id) {
    const n = Math.min(maxStack(a.id) - b.count, a.count);
    b.count += n;
    a.count -= n;
    if (a.count === 0) inv[from] = null;
    return;
  }
  inv[from] = b;
  inv[to] = a;
}

/** Rebuilds an inventory from saved JSON, dropping anything invalid. */
export function inventoryFromJson(json: unknown): Slot[] {
  const inv = createInventory();
  if (!Array.isArray(json)) return inv;
  for (let i = 0; i < INV_SIZE; i++) {
    const s: unknown = json[i];
    if (s && typeof s === "object" && "id" in s && "count" in s) {
      const id = Number(s.id);
      const count = Math.floor(Number(s.count));
      if (itemDef(id) && count > 0) inv[i] = { id, count: Math.min(count, maxStack(id)) };
    }
  }
  return inv;
}
