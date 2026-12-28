// Block registry: ids, textures (atlas tile indexes) and mining rules.
export const B = {
  AIR: 0,
  GRASS: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WATER: 5,
  LOG: 6,
  LEAVES: 7,
  PLANKS: 8,
  COBBLE: 9,
  COAL_ORE: 10,
  IRON_ORE: 11,
  GLASS: 12,
  BRICK: 13,
  SNOW: 14,
  GRAVEL: 15,
  BEDROCK: 16,
  BUSH: 17,
  STONE_BRICK: 18,
  WHITE: 19,
  RED: 20,
  BLUE: 21,
  YELLOW: 22,
  GREEN: 23,
  IRON_BLOCK: 24,
  DIAMOND_ORE: 25,
} as const;

// Atlas tiles (8 per row).
export const T = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WATER: 5,
  LOG_SIDE: 6,
  LOG_TOP: 7,
  LEAVES: 8,
  PLANKS: 9,
  COBBLE: 10,
  COAL_ORE: 11,
  IRON_ORE: 12,
  GLASS: 13,
  BRICK: 14,
  SNOW: 15,
  GRAVEL: 16,
  BEDROCK: 17,
  BUSH: 18,
  STONE_BRICK: 19,
  WHITE: 20,
  RED: 21,
  BLUE: 22,
  YELLOW: 23,
  GREEN: 24,
  IRON_BLOCK: 25,
  DIAMOND_ORE: 26,
  SNOW_SIDE: 27,
} as const;

export type ToolKind = "pickaxe" | "axe" | "shovel";

export interface Drop {
  id: number;
  count: number;
  /** 0..1, default 1 */
  chance?: number;
}

export interface BlockDef {
  id: number;
  name: string;
  top: number;
  side: number;
  bottom: number;
  solid: boolean;
  /** Faces behind it stay visible (water, glass). */
  seeThrough: boolean;
  /** Seconds to break by hand. Infinity = unbreakable in survival. */
  hardness: number;
  tool: ToolKind | null;
  /** Minimum tool tier needed to get a drop (0 = hand). */
  minTier: number;
  drop: Drop | null;
}

function def(
  id: number,
  name: string,
  tiles: number | [number, number, number],
  hardness: number,
  tool: ToolKind | null,
  extra: Partial<BlockDef> = {},
): BlockDef {
  const [top, side, bottom] = typeof tiles === "number" ? [tiles, tiles, tiles] : tiles;
  return {
    id,
    name,
    top,
    side,
    bottom,
    solid: true,
    seeThrough: false,
    hardness,
    tool,
    minTier: 0,
    drop: { id, count: 1 },
    ...extra,
  };
}

// Item ids used as drops (kept in sync with items.ts).
const COAL = 112;
const DIAMOND = 114;
const APPLE = 110;
const BERRIES = 111;

export const BLOCKS: BlockDef[] = [
  def(B.AIR, "Ar", 0, 0, null, { solid: false, seeThrough: true, drop: null }),
  def(B.GRASS, "Grama", [T.GRASS_TOP, T.GRASS_SIDE, T.DIRT], 0.9, "shovel", {
    drop: { id: B.DIRT, count: 1 },
  }),
  def(B.DIRT, "Terra", T.DIRT, 0.75, "shovel"),
  def(B.STONE, "Pedra", T.STONE, 7.5, "pickaxe", { minTier: 1, drop: { id: B.COBBLE, count: 1 } }),
  def(B.SAND, "Areia", T.SAND, 0.75, "shovel"),
  def(B.WATER, "Água", T.WATER, Infinity, null, { solid: false, seeThrough: true, drop: null }),
  def(B.LOG, "Tronco", [T.LOG_TOP, T.LOG_SIDE, T.LOG_TOP], 3, "axe"),
  def(B.LEAVES, "Folhas", T.LEAVES, 0.3, null, { drop: { id: APPLE, count: 1, chance: 0.12 } }),
  def(B.PLANKS, "Tábuas", T.PLANKS, 3, "axe"),
  def(B.COBBLE, "Pedregulho", T.COBBLE, 10, "pickaxe", { minTier: 1 }),
  def(B.COAL_ORE, "Minério de carvão", T.COAL_ORE, 15, "pickaxe", {
    minTier: 1,
    drop: { id: COAL, count: 1 },
  }),
  def(B.IRON_ORE, "Minério de ferro", T.IRON_ORE, 15, "pickaxe", { minTier: 2 }),
  def(B.GLASS, "Vidro", T.GLASS, 0.45, null, { seeThrough: true, drop: null }),
  def(B.BRICK, "Tijolos", T.BRICK, 10, "pickaxe", { minTier: 1 }),
  def(B.SNOW, "Neve", [T.SNOW, T.SNOW_SIDE, T.DIRT], 0.6, "shovel", {
    drop: { id: B.DIRT, count: 1 },
  }),
  def(B.GRAVEL, "Cascalho", T.GRAVEL, 0.9, "shovel"),
  def(B.BEDROCK, "Rocha-mãe", T.BEDROCK, Infinity, null, { drop: null }),
  def(B.BUSH, "Arbusto de frutas", T.BUSH, 0.4, null, { drop: { id: BERRIES, count: 2 } }),
  def(B.STONE_BRICK, "Tijolos de pedra", T.STONE_BRICK, 7.5, "pickaxe", { minTier: 1 }),
  def(B.WHITE, "Bloco branco", T.WHITE, 1.2, null),
  def(B.RED, "Bloco vermelho", T.RED, 1.2, null),
  def(B.BLUE, "Bloco azul", T.BLUE, 1.2, null),
  def(B.YELLOW, "Bloco amarelo", T.YELLOW, 1.2, null),
  def(B.GREEN, "Bloco verde", T.GREEN, 1.2, null),
  def(B.IRON_BLOCK, "Bloco de ferro", T.IRON_BLOCK, 25, "pickaxe", { minTier: 2 }),
  def(B.DIAMOND_ORE, "Minério de diamante", T.DIAMOND_ORE, 15, "pickaxe", {
    minTier: 3,
    drop: { id: DIAMOND, count: 1 },
  }),
];

export const BLOCK_COUNT = BLOCKS.length;

// Flat lookup tables for hot loops.
export const SOLID = new Uint8Array(256);
export const SEE_THROUGH = new Uint8Array(256);
/** Blocks that darken the corners next to them. */
export const OCCLUDES = new Uint8Array(256);
export const TILE_TOP = new Uint8Array(256);
export const TILE_SIDE = new Uint8Array(256);
export const TILE_BOTTOM = new Uint8Array(256);
for (const b of BLOCKS) {
  SOLID[b.id] = b.solid ? 1 : 0;
  SEE_THROUGH[b.id] = b.seeThrough ? 1 : 0;
  OCCLUDES[b.id] = b.seeThrough ? 0 : 1;
  TILE_TOP[b.id] = b.top;
  TILE_SIDE[b.id] = b.side;
  TILE_BOTTOM[b.id] = b.bottom;
}

export function blockDef(id: number): BlockDef | undefined {
  return BLOCKS[id];
}
