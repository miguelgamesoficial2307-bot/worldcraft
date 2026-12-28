// Procedural 16px textures: one atlas for blocks, small icons for the inventory.
import { T, blockDef } from "../sim/blocks";
import { I, itemDef } from "../sim/items";
import { ATLAS_TILES } from "../sim/mesher";

const TS = 16;
type RGB = [number, number, number];

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

type Px = (x: number, y: number, c: RGB, a?: number) => void;

function fill(px: Px, r: () => number, base: RGB, v: number, a = 255): void {
  for (let y = 0; y < TS; y++)
    for (let x = 0; x < TS; x++) {
      const d = (r() - 0.5) * v;
      px(x, y, [base[0] + d, base[1] + d, base[2] + d], a);
    }
}

function specks(px: Px, r: () => number, c: RGB, n: number): void {
  for (let i = 0; i < n; i++) {
    const x = 1 + Math.floor(r() * 13);
    const y = 1 + Math.floor(r() * 13);
    px(x, y, c);
    px(x + 1, y, c);
    if (r() > 0.4) px(x, y + 1, c);
    if (r() > 0.6) px(x + 1, y + 1, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8]);
  }
}

const STONE: RGB = [126, 126, 130];
const DIRT: RGB = [122, 86, 58];

const painters: Record<number, (px: Px, r: () => number) => void> = {
  [T.GRASS_TOP]: (px, r) => fill(px, r, [88, 152, 62], 26),
  [T.DIRT]: (px, r) => fill(px, r, DIRT, 22),
  [T.GRASS_SIDE]: (px, r) => {
    fill(px, r, DIRT, 22);
    for (let x = 0; x < TS; x++) {
      const d = 3 + Math.floor(r() * 3);
      for (let y = 0; y < d; y++) px(x, y, [80 + r() * 20, 145 + r() * 20, 58]);
    }
  },
  [T.SNOW_SIDE]: (px, r) => {
    fill(px, r, DIRT, 22);
    for (let x = 0; x < TS; x++) {
      const d = 3 + Math.floor(r() * 3);
      for (let y = 0; y < d; y++) px(x, y, [236 + r() * 12, 242 + r() * 10, 250]);
    }
  },
  [T.STONE]: (px, r) => fill(px, r, STONE, 18),
  [T.SAND]: (px, r) => fill(px, r, [220, 207, 152], 14),
  [T.WATER]: (px, r) => fill(px, r, [48, 108, 206], 14, 176),
  [T.LOG_SIDE]: (px, r) => {
    for (let x = 0; x < TS; x++) {
      const s = 0.85 + r() * 0.3;
      for (let y = 0; y < TS; y++) px(x, y, [104 * s, 80 * s, 50 * s]);
    }
  },
  [T.LOG_TOP]: (px) => {
    for (let y = 0; y < TS; y++)
      for (let x = 0; x < TS; x++) {
        const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
        const ring = Math.floor(d) % 2 === 0;
        px(x, y, d > 7 ? [96, 72, 44] : ring ? [186, 150, 96] : [160, 124, 76]);
      }
  },
  [T.LEAVES]: (px, r) => fill(px, r, [46, 112, 44], 44),
  [T.PLANKS]: (px, r) => {
    fill(px, r, [178, 140, 86], 12);
    for (let y = 3; y < TS; y += 4)
      for (let x = 0; x < TS; x++) px(x, y, [128, 98, 58]);
    for (let row = 0; row < 4; row++) {
      const x = Math.floor(r() * TS);
      for (let y = row * 4; y < row * 4 + 3; y++) px(x, y, [138, 106, 64]);
    }
  },
  [T.COBBLE]: (px, r) => {
    fill(px, r, [112, 112, 116], 16);
    for (let cy = 0; cy < 4; cy++)
      for (let cx = 0; cx < 4; cx++) {
        const s = 0.8 + r() * 0.45;
        const ox = cx * 4 + (cy % 2 ? 2 : 0);
        for (let y = 0; y < 3; y++)
          for (let x = 0; x < 3; x++) px((ox + x) % TS, cy * 4 + y, [132 * s, 132 * s, 136 * s]);
      }
  },
  [T.COAL_ORE]: (px, r) => {
    fill(px, r, STONE, 18);
    specks(px, r, [34, 34, 38], 6);
  },
  [T.IRON_ORE]: (px, r) => {
    fill(px, r, STONE, 18);
    specks(px, r, [214, 166, 124], 6);
  },
  [T.DIAMOND_ORE]: (px, r) => {
    fill(px, r, STONE, 18);
    specks(px, r, [96, 226, 236], 6);
  },
  [T.GLASS]: (px) => {
    for (let i = 0; i < TS; i++) {
      px(i, 0, [214, 236, 244]);
      px(i, 15, [214, 236, 244]);
      px(0, i, [214, 236, 244]);
      px(15, i, [214, 236, 244]);
    }
    for (let i = 0; i < 4; i++) {
      px(3 + i, 6 - i, [240, 250, 255]);
      px(9 + i, 12 - i, [240, 250, 255]);
    }
  },
  [T.BRICK]: (px, r) => {
    fill(px, r, [156, 74, 58], 20);
    for (let y = 3; y < TS; y += 4) for (let x = 0; x < TS; x++) px(x, y, [196, 190, 180]);
    for (let row = 0; row < 4; row++)
      for (let x = row % 2 ? 3 : 7; x < TS; x += 8)
        for (let y = row * 4; y < row * 4 + 3; y++) px(x, y, [196, 190, 180]);
  },
  [T.SNOW]: (px, r) => fill(px, r, [240, 245, 251], 8),
  [T.GRAVEL]: (px, r) => fill(px, r, [132, 126, 122], 52),
  [T.BEDROCK]: (px, r) => fill(px, r, [58, 58, 62], 48),
  [T.BUSH]: (px, r) => {
    fill(px, r, [58, 128, 50], 40);
    specks(px, r, [176, 44, 96], 6);
  },
  [T.STONE_BRICK]: (px, r) => {
    fill(px, r, [136, 136, 140], 12);
    for (let x = 0; x < TS; x++) {
      px(x, 7, [92, 92, 96]);
      px(x, 15, [92, 92, 96]);
    }
    for (let y = 0; y < 7; y++) px(7, y, [92, 92, 96]);
    for (let y = 8; y < 15; y++) px(15, y, [92, 92, 96]);
  },
  [T.WHITE]: (px, r) => fill(px, r, [232, 232, 228], 8),
  [T.RED]: (px, r) => fill(px, r, [196, 56, 52], 10),
  [T.BLUE]: (px, r) => fill(px, r, [56, 96, 200], 10),
  [T.YELLOW]: (px, r) => fill(px, r, [232, 196, 60], 10),
  [T.GREEN]: (px, r) => fill(px, r, [70, 160, 76], 10),
  [T.IRON_BLOCK]: (px, r) => {
    fill(px, r, [216, 216, 222], 8);
    for (let i = 0; i < TS; i++) {
      px(i, 15, [150, 150, 158]);
      px(15, i, [150, 150, 158]);
      px(i, 0, [240, 240, 244]);
      px(0, i, [240, 240, 244]);
    }
  },
};

let atlas: HTMLCanvasElement | undefined;

export function getAtlas(): HTMLCanvasElement {
  if (atlas) return atlas;
  const c = document.createElement("canvas");
  c.width = c.height = TS * ATLAS_TILES;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  const d = img.data;
  for (const key of Object.keys(painters)) {
    const tile = Number(key);
    const ox = (tile % ATLAS_TILES) * TS;
    const oy = Math.floor(tile / ATLAS_TILES) * TS;
    const px: Px = (x, y, col, a = 255) => {
      if (x < 0 || y < 0 || x >= TS || y >= TS) return;
      const i = ((oy + y) * c.width + ox + x) * 4;
      d[i] = col[0];
      d[i + 1] = col[1];
      d[i + 2] = col[2];
      d[i + 3] = a;
    };
    painters[tile]!(px, rng(tile * 7919 + 13));
  }
  ctx.putImageData(img, 0, 0);
  atlas = c;
  return c;
}

const ICON = 32;
const icons = new Map<number, string>();

function toolIcon(ctx: CanvasRenderingContext2D, head: string, kind: "pickaxe" | "axe" | "shovel") {
  ctx.fillStyle = "#8a6a3c";
  for (let i = 0; i < 10; i++) ctx.fillRect(3 + i, 12 - i, 2, 2);
  ctx.fillStyle = head;
  if (kind === "pickaxe") {
    for (let i = 0; i < 8; i++) ctx.fillRect(5 + i, 2 + Math.round((i - 3.5) ** 2 / 6), 2, 2);
    ctx.fillRect(12, 5, 2, 4);
  } else if (kind === "axe") {
    ctx.fillRect(9, 1, 5, 6);
    ctx.fillRect(8, 3, 2, 3);
  } else {
    ctx.fillRect(10, 1, 4, 5);
    ctx.fillRect(11, 0, 2, 1);
  }
}

function armorIcon(ctx: CanvasRenderingContext2D, color: string, shade: string, slot: number) {
  ctx.fillStyle = color;
  if (slot === 0) {
    ctx.fillRect(3, 3, 10, 6);
    ctx.fillRect(3, 9, 3, 4);
    ctx.fillRect(10, 9, 3, 4);
  } else if (slot === 1) {
    ctx.fillRect(4, 3, 8, 11);
    ctx.fillRect(1, 3, 3, 5);
    ctx.fillRect(12, 3, 3, 5);
  } else if (slot === 2) {
    ctx.fillRect(4, 2, 8, 4);
    ctx.fillRect(4, 6, 3, 8);
    ctx.fillRect(9, 6, 3, 8);
  } else {
    ctx.fillRect(2, 5, 4, 6);
    ctx.fillRect(2, 11, 6, 3);
    ctx.fillRect(9, 5, 4, 6);
    ctx.fillRect(9, 11, 6, 3);
  }
  ctx.fillStyle = shade;
  if (slot === 0) ctx.fillRect(6, 9, 4, 1);
  else if (slot === 1) ctx.fillRect(7, 3, 2, 3);
  else if (slot === 2) ctx.fillRect(4, 5, 8, 1);
  else {
    ctx.fillRect(2, 13, 6, 1);
    ctx.fillRect(9, 13, 6, 1);
  }
}

function drawItem(ctx: CanvasRenderingContext2D, id: number): void {
  const armor = itemDef(id)?.armor;
  if (armor) {
    if (armor.tier === "iron") armorIcon(ctx, "#d8d8de", "#8e8e98", armor.slot);
    else armorIcon(ctx, "#58d8e4", "#2a98a8", armor.slot);
    return;
  }
  const blob = (color: string, hi: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(4, 5, 8, 7);
    ctx.fillRect(5, 4, 6, 9);
    ctx.fillStyle = hi;
    ctx.fillRect(6, 6, 2, 2);
  };
  switch (id) {
    case I.STICK:
      ctx.fillStyle = "#8a6a3c";
      for (let i = 0; i < 11; i++) ctx.fillRect(3 + i, 12 - i, 2, 2);
      break;
    case I.WOOD_PICKAXE:
      toolIcon(ctx, "#b28c56", "pickaxe");
      break;
    case I.STONE_PICKAXE:
      toolIcon(ctx, "#8a8a90", "pickaxe");
      break;
    case I.IRON_PICKAXE:
      toolIcon(ctx, "#e0e0e6", "pickaxe");
      break;
    case I.STONE_AXE:
      toolIcon(ctx, "#8a8a90", "axe");
      break;
    case I.STONE_SHOVEL:
      toolIcon(ctx, "#8a8a90", "shovel");
      break;
    case I.APPLE:
      blob("#d0342c", "#f08a80");
      ctx.fillStyle = "#5a3a1c";
      ctx.fillRect(8, 2, 1, 3);
      ctx.fillStyle = "#3f9a3a";
      ctx.fillRect(9, 2, 2, 1);
      break;
    case I.BERRIES:
      ctx.fillStyle = "#b02c60";
      ctx.fillRect(3, 7, 4, 4);
      ctx.fillRect(9, 8, 4, 4);
      ctx.fillRect(6, 3, 4, 4);
      ctx.fillStyle = "#e88ab0";
      ctx.fillRect(4, 8, 1, 1);
      ctx.fillRect(10, 9, 1, 1);
      ctx.fillRect(7, 4, 1, 1);
      break;
    case I.COAL:
      blob("#26262a", "#5a5a62");
      break;
    case I.IRON_INGOT:
      ctx.fillStyle = "#b8b8c0";
      ctx.fillRect(2, 7, 12, 4);
      ctx.fillStyle = "#e6e6ec";
      ctx.fillRect(3, 6, 12, 2);
      break;
    case I.DIAMOND:
      ctx.fillStyle = "#58d8e4";
      ctx.fillRect(5, 4, 6, 3);
      ctx.fillRect(4, 6, 8, 2);
      ctx.fillRect(5, 8, 6, 2);
      ctx.fillRect(6, 10, 4, 2);
      ctx.fillRect(7, 12, 2, 1);
      ctx.fillStyle = "#c8f6fa";
      ctx.fillRect(6, 5, 2, 2);
      break;
  }
}

/** Data URL of a 32px pixel-art icon for an item or block. */
export function itemIcon(id: number): string {
  const cached = icons.get(id);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = c.height = ICON;
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingEnabled = false;
  const item = itemDef(id);
  const block = item?.block !== undefined ? blockDef(item.block) : undefined;
  if (block) {
    const a = getAtlas();
    const draw = (tile: number, dx: number, dy: number, dw: number, dh: number) =>
      ctx.drawImage(
        a,
        (tile % ATLAS_TILES) * TS,
        Math.floor(tile / ATLAS_TILES) * TS,
        TS,
        TS,
        dx,
        dy,
        dw,
        dh,
      );
    draw(block.top, 2, 2, 28, 8);
    draw(block.side, 2, 10, 28, 20);
    ctx.fillStyle = "rgba(0,0,0,0.22)";
    ctx.fillRect(2, 10, 28, 20);
  } else {
    ctx.scale(2, 2);
    drawItem(ctx, id);
  }
  const url = c.toDataURL();
  icons.set(id, url);
  return url;
}
