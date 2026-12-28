// Player models: preset skins, worn armor, a name label and a walk cycle.
import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  type Material,
} from "three";
import { itemDef } from "../sim/items";

export interface Skin {
  name: string;
  skin: string;
  hair: string;
  shirt: string;
  pants: string;
  eyes: string;
}

export const SKINS: Skin[] = [
  { name: "Aventureiro", skin: "#e0b08a", hair: "#5a3a1c", shirt: "#2f9e8f", pants: "#34407a", eyes: "#2b4c9b" },
  { name: "Mineira", skin: "#c68e68", hair: "#1e1a18", shirt: "#c9a227", pants: "#4a4a52", eyes: "#3a2a1a" },
  { name: "Lenhador", skin: "#f0c8a4", hair: "#b5651d", shirt: "#b23a2e", pants: "#3b2f24", eyes: "#2f6b3a" },
  { name: "Exploradora", skin: "#8d5a3c", hair: "#2a1b12", shirt: "#7b4fb0", pants: "#2c2c34", eyes: "#3a2a1a" },
  { name: "Fazendeiro", skin: "#e8bd96", hair: "#d8b25a", shirt: "#4f8f3a", pants: "#6b4a2c", eyes: "#2b4c9b" },
  { name: "Cavaleira", skin: "#f2d2b6", hair: "#8a2f2f", shirt: "#3a6fc4", pants: "#22304f", eyes: "#2f6b3a" },
  { name: "Ninja", skin: "#d8a47c", hair: "#111114", shirt: "#1c1c22", pants: "#111114", eyes: "#b02c2c" },
  { name: "Robô", skin: "#b8c0c8", hair: "#6a7480", shirt: "#e07a2c", pants: "#56606c", eyes: "#38d8f0" },
];

export function skinOf(index: number): Skin {
  return SKINS[index] ?? SKINS[0]!;
}

const ARMOR_COLOR = { iron: "#d8d8de", diamond: "#58d8e4" } as const;

function armorColor(itemId: number | undefined, slot: number): string | null {
  if (itemId === undefined) return null;
  const a = itemDef(itemId)?.armor;
  return a && a.slot === slot ? ARMOR_COLOR[a.tier] : null;
}

function paintHead(s: Skin, face: boolean): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = 8;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = s.skin;
  ctx.fillRect(0, 0, 8, 8);
  ctx.fillStyle = s.hair;
  ctx.fillRect(0, 0, 8, face ? 2 : 4);
  if (face) {
    ctx.fillRect(0, 2, 1, 1);
    ctx.fillRect(7, 2, 1, 1);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(1, 4, 2, 1);
    ctx.fillRect(5, 4, 2, 1);
    ctx.fillStyle = s.eyes;
    ctx.fillRect(2, 4, 1, 1);
    ctx.fillRect(5, 4, 1, 1);
    ctx.fillStyle = "rgba(0,0,0,0.35)";
    ctx.fillRect(3, 6, 2, 1);
  }
  return c;
}

function pixelTexture(c: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(c);
  t.magFilter = NearestFilter;
  t.minFilter = NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = SRGBColorSpace;
  return t;
}

export interface AvatarRig {
  group: Group;
  /** Left arm, right arm, left leg, right leg. */
  limbs: Group[];
  materials: MeshBasicMaterial[];
  phase: number;
  amp: number;
}

/** Builds a player model standing on its origin and facing -Z. */
export function buildAvatar(skinIndex: number, armor: (number | undefined)[], name?: string): AvatarRig {
  const s = skinOf(skinIndex);
  const group = new Group();
  const materials: MeshBasicMaterial[] = [];
  const mat = (color: string) => {
    const m = new MeshBasicMaterial({ color });
    materials.push(m);
    return m;
  };
  const box = (parent: Group, w: number, h: number, d: number, x: number, y: number, z: number, m: Material | Material[]) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    parent.add(mesh);
  };

  const skin = mat(s.skin);
  const hair = mat(s.hair);
  const shirt = mat(s.shirt);
  const pants = mat(s.pants);
  const side = new MeshBasicMaterial({ map: pixelTexture(paintHead(s, false)) });
  const face = new MeshBasicMaterial({ map: pixelTexture(paintHead(s, true)) });
  materials.push(side, face);
  // BoxGeometry faces: +x, -x, +y, -y, +z, -z. The model looks toward -z.
  box(group, 0.5, 0.5, 0.5, 0, 1.55, 0, [side, side, hair, skin, hair, face]);
  box(group, 0.5, 0.6, 0.25, 0, 1.0, 0, shirt);

  const helmet = armorColor(armor[0], 0);
  const chest = armorColor(armor[1], 1);
  const legs = armorColor(armor[2], 2);
  const boots = armorColor(armor[3], 3);
  if (helmet) {
    const m = mat(helmet);
    box(group, 0.58, 0.3, 0.58, 0, 1.69, 0, m);
    box(group, 0.58, 0.2, 0.12, 0, 1.45, 0.24, m);
  }
  if (chest) box(group, 0.56, 0.64, 0.31, 0, 1.0, 0, mat(chest));

  const limbs: Group[] = [];
  for (const sx of [-1, 1]) {
    const arm = new Group();
    arm.position.set(sx * 0.36, 1.3, 0);
    box(arm, 0.2, 0.25, 0.2, 0, -0.125, 0, shirt);
    box(arm, 0.2, 0.4, 0.2, 0, -0.45, 0, skin);
    if (chest) box(arm, 0.26, 0.3, 0.26, 0, -0.12, 0, mat(chest));
    group.add(arm);
    limbs.push(arm);
  }
  for (const sx of [-1, 1]) {
    const leg = new Group();
    leg.position.set(sx * 0.125, 0.7, 0);
    box(leg, 0.24, 0.7, 0.24, 0, -0.35, 0, pants);
    if (legs) box(leg, 0.29, 0.45, 0.29, 0, -0.22, 0, mat(legs));
    if (boots) box(leg, 0.29, 0.24, 0.29, 0, -0.58, 0, mat(boots));
    group.add(leg);
    limbs.push(leg);
  }

  if (name) {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 48;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, 256, 48);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 28px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(name.slice(0, 16), 128, 25);
    const label = new Sprite(new SpriteMaterial({ map: new CanvasTexture(c), depthTest: false, fog: false }));
    label.scale.set(1.4, 0.26, 1);
    label.position.set(0, 2.15, 0);
    group.add(label);
  }
  return { group, limbs, materials, phase: 0, amp: 0 };
}

/** Swings arms and legs according to how far the player moved this frame. */
export function animateAvatar(rig: AvatarRig, moved: number, dt: number): void {
  rig.phase += moved * 2.4;
  const target = moved > 0.0005 ? 1 : 0;
  rig.amp += (target - rig.amp) * Math.min(1, 10 * dt);
  const swing = Math.sin(rig.phase) * 0.75 * rig.amp;
  rig.limbs[0]!.rotation.x = swing;
  rig.limbs[1]!.rotation.x = -swing;
  rig.limbs[2]!.rotation.x = -swing;
  rig.limbs[3]!.rotation.x = swing;
}

/** Day/night tint, since the materials are unlit. */
export function tintAvatar(rig: AvatarRig, bright: number): void {
  const base = (rig.group.userData as { base?: number[] }).base;
  if (!base) {
    (rig.group.userData as { base?: number[] }).base = rig.materials.map((m) => m.color.getHex());
    return tintAvatar(rig, bright);
  }
  rig.materials.forEach((m, i) => m.color.setHex(base[i] ?? 0xffffff).multiplyScalar(bright));
}

export function disposeAvatar(rig: AvatarRig): void {
  rig.group.removeFromParent();
  rig.group.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose();
    else if (o instanceof Sprite) {
      o.material.map?.dispose();
      o.material.dispose();
    }
  });
  for (const m of rig.materials) {
    m.map?.dispose();
    m.dispose();
  }
}

const previews = new Map<number, string>();

/** A small front-view picture of a skin for menus. */
export function skinPreview(index: number): string {
  const cached = previews.get(index);
  if (cached) return cached;
  const s = skinOf(index);
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 32;
  const ctx = c.getContext("2d")!;
  ctx.drawImage(paintHead(s, true), 4, 0);
  ctx.fillStyle = s.shirt;
  ctx.fillRect(4, 8, 8, 12);
  ctx.fillRect(0, 8, 4, 5);
  ctx.fillRect(12, 8, 4, 5);
  ctx.fillStyle = s.skin;
  ctx.fillRect(0, 13, 4, 7);
  ctx.fillRect(12, 13, 4, 7);
  ctx.fillStyle = s.pants;
  ctx.fillRect(4, 20, 8, 12);
  ctx.fillStyle = "rgba(0,0,0,0.25)";
  ctx.fillRect(7.5, 21, 1, 11);
  const url = c.toDataURL();
  previews.set(index, url);
  return url;
}
