import { B, BLOCKS, type ToolKind } from "./blocks";

export const I = {
  STICK: 100,
  WOOD_PICKAXE: 101,
  STONE_PICKAXE: 102,
  IRON_PICKAXE: 103,
  STONE_AXE: 104,
  STONE_SHOVEL: 105,
  APPLE: 110,
  BERRIES: 111,
  COAL: 112,
  IRON_INGOT: 113,
  DIAMOND: 114,
  IRON_HELMET: 120,
  IRON_CHEST: 121,
  IRON_LEGS: 122,
  IRON_BOOTS: 123,
  DIAMOND_HELMET: 124,
  DIAMOND_CHEST: 125,
  DIAMOND_LEGS: 126,
  DIAMOND_BOOTS: 127,
} as const;

export interface ItemDef {
  id: number;
  name: string;
  stack: number;
  /** Placeable block id, when the item is a block. */
  block?: number;
  tool?: { kind: ToolKind; tier: number };
  /** Hunger points restored. */
  food?: number;
  /** Armor piece: slot 0 head, 1 chest, 2 legs, 3 feet. */
  armor?: { slot: number; points: number; tier: "iron" | "diamond" };
  /** Damage of one hit on a creature. */
  weapon?: number;
}

const list: ItemDef[] = [];
for (const b of BLOCKS) {
  // Blocks from the torch onward are not finished yet (no textures), so they are not handed out.
  if (b.id === B.AIR || b.id === B.WATER || b.id >= B.TORCH) continue;
  list.push({ id: b.id, name: b.name, stack: 64, block: b.id });
}
list.push(
  { id: I.STICK, name: "Graveto", stack: 64 },
  { id: I.WOOD_PICKAXE, name: "Picareta de madeira", stack: 1, tool: { kind: "pickaxe", tier: 1 } },
  { id: I.STONE_PICKAXE, name: "Picareta de pedra", stack: 1, tool: { kind: "pickaxe", tier: 2 } },
  { id: I.IRON_PICKAXE, name: "Picareta de ferro", stack: 1, tool: { kind: "pickaxe", tier: 3 } },
  { id: I.STONE_AXE, name: "Machado de pedra", stack: 1, tool: { kind: "axe", tier: 2 } },
  { id: I.STONE_SHOVEL, name: "Pá de pedra", stack: 1, tool: { kind: "shovel", tier: 2 } },
  { id: I.APPLE, name: "Maçã", stack: 64, food: 4 },
  { id: I.BERRIES, name: "Frutinhas", stack: 64, food: 2 },
  { id: I.COAL, name: "Carvão", stack: 64 },
  { id: I.IRON_INGOT, name: "Barra de ferro", stack: 64 },
  { id: I.DIAMOND, name: "Diamante", stack: 64 },
  { id: I.IRON_HELMET, name: "Capacete de ferro", stack: 1, armor: { slot: 0, points: 2, tier: "iron" } },
  { id: I.IRON_CHEST, name: "Peitoral de ferro", stack: 1, armor: { slot: 1, points: 6, tier: "iron" } },
  { id: I.IRON_LEGS, name: "Calças de ferro", stack: 1, armor: { slot: 2, points: 5, tier: "iron" } },
  { id: I.IRON_BOOTS, name: "Botas de ferro", stack: 1, armor: { slot: 3, points: 2, tier: "iron" } },
  { id: I.DIAMOND_HELMET, name: "Capacete de diamante", stack: 1, armor: { slot: 0, points: 3, tier: "diamond" } },
  { id: I.DIAMOND_CHEST, name: "Peitoral de diamante", stack: 1, armor: { slot: 1, points: 8, tier: "diamond" } },
  { id: I.DIAMOND_LEGS, name: "Calças de diamante", stack: 1, armor: { slot: 2, points: 6, tier: "diamond" } },
  { id: I.DIAMOND_BOOTS, name: "Botas de diamante", stack: 1, armor: { slot: 3, points: 3, tier: "diamond" } },
);

const byId = new Map<number, ItemDef>(list.map((i) => [i.id, i]));

export const ITEMS: readonly ItemDef[] = list;

export function itemDef(id: number): ItemDef | undefined {
  return byId.get(id);
}

export type Station = "bench" | "furnace";

export interface Recipe {
  /** Block that must be nearby to craft this. */
  station?: Station;
  inputs: { id: number; count: number }[];
  output: { id: number; count: number };
}

export const RECIPES: Recipe[] = [
  { inputs: [{ id: B.LOG, count: 1 }], output: { id: B.PLANKS, count: 4 } },
  { inputs: [{ id: B.PLANKS, count: 2 }], output: { id: I.STICK, count: 4 } },
  {
    inputs: [
      { id: B.PLANKS, count: 3 },
      { id: I.STICK, count: 2 },
    ],
    output: { id: I.WOOD_PICKAXE, count: 1 },
  },
  {
    inputs: [
      { id: B.COBBLE, count: 3 },
      { id: I.STICK, count: 2 },
    ],
    output: { id: I.STONE_PICKAXE, count: 1 },
  },
  {
    inputs: [
      { id: B.COBBLE, count: 3 },
      { id: I.STICK, count: 2 },
    ],
    output: { id: I.STONE_AXE, count: 1 },
  },
  {
    inputs: [
      { id: B.COBBLE, count: 1 },
      { id: I.STICK, count: 2 },
    ],
    output: { id: I.STONE_SHOVEL, count: 1 },
  },
  {
    inputs: [
      { id: B.IRON_ORE, count: 1 },
      { id: I.COAL, count: 1 },
    ],
    output: { id: I.IRON_INGOT, count: 1 },
  },
  {
    inputs: [
      { id: I.IRON_INGOT, count: 3 },
      { id: I.STICK, count: 2 },
    ],
    output: { id: I.IRON_PICKAXE, count: 1 },
  },
  {
    inputs: [
      { id: B.SAND, count: 2 },
      { id: I.COAL, count: 1 },
    ],
    output: { id: B.GLASS, count: 2 },
  },
  { inputs: [{ id: B.COBBLE, count: 4 }], output: { id: B.STONE_BRICK, count: 4 } },
  {
    inputs: [
      { id: B.DIRT, count: 2 },
      { id: B.SAND, count: 2 },
      { id: I.COAL, count: 1 },
    ],
    output: { id: B.BRICK, count: 4 },
  },
  { inputs: [{ id: I.IRON_INGOT, count: 4 }], output: { id: B.IRON_BLOCK, count: 1 } },
  { inputs: [{ id: I.IRON_INGOT, count: 5 }], output: { id: I.IRON_HELMET, count: 1 } },
  { inputs: [{ id: I.IRON_INGOT, count: 8 }], output: { id: I.IRON_CHEST, count: 1 } },
  { inputs: [{ id: I.IRON_INGOT, count: 7 }], output: { id: I.IRON_LEGS, count: 1 } },
  { inputs: [{ id: I.IRON_INGOT, count: 4 }], output: { id: I.IRON_BOOTS, count: 1 } },
  { inputs: [{ id: I.DIAMOND, count: 5 }], output: { id: I.DIAMOND_HELMET, count: 1 } },
  { inputs: [{ id: I.DIAMOND, count: 8 }], output: { id: I.DIAMOND_CHEST, count: 1 } },
  { inputs: [{ id: I.DIAMOND, count: 7 }], output: { id: I.DIAMOND_LEGS, count: 1 } },
  { inputs: [{ id: I.DIAMOND, count: 4 }], output: { id: I.DIAMOND_BOOTS, count: 1 } },
];
