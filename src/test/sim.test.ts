import { describe, expect, it } from "vitest";
import { B } from "@/game/sim/blocks";
import { I, RECIPES } from "@/game/sim/items";
import { addItem, countItem, craft, createInventory } from "@/game/sim/inventory";
import {
  breakTime,
  dropFor,
  eat,
  fallDamage,
  MAX_HEALTH,
  newVitals,
  stepVitals,
} from "@/game/sim/survival";
import { World, CH } from "@/game/sim/world";
import { meshChunk } from "@/game/sim/mesher";
import { newBody, stepBody } from "@/game/sim/physics";

describe("survival", () => {
  it("falls up to 3 blocks are safe, then 1 damage per extra block", () => {
    expect(fallDamage(3)).toBe(0);
    expect(fallDamage(4.2)).toBe(1);
    expect(fallDamage(10)).toBe(7);
  });

  it("hunger runs out over time and then starvation hurts", () => {
    const v = newVitals();
    for (let i = 0; i < 20 * 45 * 20 + 200; i++) stepVitals(v, 0.05, { sprinting: false, underwater: false });
    expect(v.hunger).toBe(0);
    expect(v.health).toBeLessThan(MAX_HEALTH);
  });

  it("a fed player heals, a hungry one does not", () => {
    const fed = newVitals();
    fed.health = 10;
    for (let i = 0; i < 200; i++) stepVitals(fed, 0.05, { sprinting: false, underwater: false });
    expect(fed.health).toBeGreaterThan(10);
    const hungry = newVitals();
    hungry.health = 10;
    hungry.hunger = 8;
    for (let i = 0; i < 200; i++) stepVitals(hungry, 0.05, { sprinting: false, underwater: false });
    expect(hungry.health).toBe(10);
  });

  it("eating an apple restores 4 hunger; blocks are not food", () => {
    const v = newVitals();
    v.hunger = 10;
    expect(eat(v, I.APPLE)).toBe(true);
    expect(v.hunger).toBe(14);
    expect(eat(v, B.DIRT)).toBe(false);
  });

  it("drowning hurts once the air runs out", () => {
    const v = newVitals();
    for (let i = 0; i < 20 * 13; i++) stepVitals(v, 0.05, { sprinting: false, underwater: true });
    expect(v.air).toBe(0);
    expect(v.health).toBeLessThan(MAX_HEALTH);
  });
});

describe("mining", () => {
  it("stone needs a pickaxe to drop and breaks faster with one", () => {
    expect(dropFor(B.STONE, null, 0)).toBeNull();
    expect(dropFor(B.STONE, I.WOOD_PICKAXE, 0)).toEqual({ id: B.COBBLE, count: 1 });
    expect(breakTime(B.STONE, I.WOOD_PICKAXE)).toBeLessThan(breakTime(B.STONE, null));
  });

  it("iron ore needs a stone pickaxe; bedrock never breaks", () => {
    expect(dropFor(B.IRON_ORE, I.WOOD_PICKAXE, 0)).toBeNull();
    expect(dropFor(B.IRON_ORE, I.STONE_PICKAXE, 0)).toEqual({ id: B.IRON_ORE, count: 1 });
    expect(breakTime(B.BEDROCK, I.IRON_PICKAXE)).toBe(Infinity);
  });
});

describe("inventory", () => {
  it("stacks to 64 and reports what does not fit", () => {
    const inv = createInventory();
    expect(addItem(inv, B.DIRT, 100)).toBe(0);
    expect(inv[0]).toEqual({ id: B.DIRT, count: 64 });
    expect(inv[1]).toEqual({ id: B.DIRT, count: 36 });
    expect(addItem(inv, B.DIRT, 64 * 36)).toBe(100);
  });

  it("crafting uses the inputs and gives the output", () => {
    const inv = createInventory();
    addItem(inv, B.LOG, 1);
    const planks = RECIPES.find((r) => r.output.id === B.PLANKS)!;
    expect(craft(inv, planks)).toBe(true);
    expect(countItem(inv, B.LOG)).toBe(0);
    expect(countItem(inv, B.PLANKS)).toBe(4);
    expect(craft(inv, planks)).toBe(false);
  });
});

describe("world", () => {
  it("generates the same chunk for the same seed and applies edits", () => {
    const a = new World(42).generate(0, 0);
    const w = new World(42);
    const b = w.generate(0, 0);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    w.setBlock(3, 70, 3, B.BRICK);
    w.unload(0, 0);
    w.generate(0, 0);
    expect(w.getBlock(3, 70, 3)).toBe(B.BRICK);
  });

  it("meshes a chunk and a player lands on the ground", () => {
    const w = new World(7);
    for (let x = -1; x <= 1; x++) for (let z = -1; z <= 1; z++) w.generate(x, z);
    const m = meshChunk(w, w.get(0, 0)!);
    expect(m.opaque).not.toBeNull();
    const body = newBody(8.5, CH + 2, 8.5);
    for (let i = 0; i < 600 && !body.onGround && !body.inWater; i++)
      stepBody(w, body, { forward: 0, strafe: 0, yaw: 0, jump: false, down: false, sprint: false }, 0.05);
    expect(body.onGround || body.inWater).toBe(true);
    expect(body.y).toBeLessThan(CH);
  });
});

describe("armor", () => {
  it("a full iron set blocks 60% of a hit and a full diamond set 80%", async () => {
    const { reduceDamage } = await import("@/game/sim/survival");
    const { armorPoints, createInventory: mk, INV_SIZE } = await import("@/game/sim/inventory");
    const iron = mk();
    [I.IRON_HELMET, I.IRON_CHEST, I.IRON_LEGS, I.IRON_BOOTS].forEach((id, i) => {
      iron[INV_SIZE + i] = { id, count: 1 };
    });
    expect(armorPoints(iron)).toBe(15);
    expect(reduceDamage(10, armorPoints(iron))).toBeCloseTo(4);
    expect(reduceDamage(10, 20)).toBeCloseTo(2);
    expect(reduceDamage(10, 0)).toBe(10);
  });

  it("armor slots only take the matching piece and loose items never land there", async () => {
    const { moveSlot, createInventory: mk, INV_SIZE, TOTAL_SIZE } = await import("@/game/sim/inventory");
    const inv = mk();
    inv[0] = { id: I.IRON_BOOTS, count: 1 };
    inv[1] = { id: B.DIRT, count: 5 };
    expect(moveSlot(inv, 0, INV_SIZE)).toBe(false);
    expect(moveSlot(inv, 1, INV_SIZE + 3)).toBe(false);
    expect(moveSlot(inv, 0, INV_SIZE + 3)).toBe(true);
    expect(inv[INV_SIZE + 3]).toEqual({ id: I.IRON_BOOTS, count: 1 });
    expect(addItem(inv, B.STONE, 64 * 40)).toBe(64 * 5);
    for (let i = INV_SIZE; i < TOTAL_SIZE - 1; i++) expect(inv[i]).toBeNull();
  });
});
