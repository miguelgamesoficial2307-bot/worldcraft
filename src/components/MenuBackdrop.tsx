import { useEffect, useRef } from "react";
import { T } from "@/game/sim/blocks";
import { ATLAS_TILES } from "@/game/sim/mesher";
import { fbm2, hash2 } from "@/game/sim/rng";
import { getAtlas } from "@/game/engine/textures";

/** A side view of a block world, drawn once with the game's own textures. */
export function MenuBackdrop() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, "#1c3a6e");
      sky.addColorStop(0.55, "#6fa8dc");
      sky.addColorStop(1, "#f2c98a");
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#fff2b0";
      ctx.fillRect(w * 0.76, h * 0.16, 72, 72);

      const atlas = getAtlas();
      const S = 40;
      const tile = (t: number, x: number, y: number) =>
        ctx.drawImage(atlas, (t % ATLAS_TILES) * 16, Math.floor(t / ATLAS_TILES) * 16, 16, 16, x, y, S, S);
      const cols = Math.ceil(w / S) + 1;
      const rows = Math.ceil(h / S) + 1;
      const ground = (c: number) => Math.floor(rows * 0.58 + (fbm2(c / 9, 3, 11, 3) - 0.5) * 9);
      for (let c = 0; c < cols; c++) {
        const g = ground(c);
        for (let r = g; r < rows; r++) {
          const d = r - g;
          const ore = hash2(c, r, 5);
          const t =
            d === 0 ? T.GRASS_SIDE : d < 4 ? T.DIRT : ore > 0.95 ? T.COAL_ORE : ore > 0.92 ? T.IRON_ORE : T.STONE;
          tile(t, c * S, r * S);
        }
        if (hash2(c, 0, 9) > 0.86 && c > 0) {
          const th = 3 + Math.floor(hash2(c, 1, 9) * 2);
          for (let i = 1; i <= th; i++) tile(T.LOG_SIDE, c * S, (g - i) * S);
          for (let dy = -2; dy <= 0; dy++)
            for (let dx = -2; dx <= 2; dx++)
              if (!(dy === -2 && Math.abs(dx) === 2)) tile(T.LEAVES, (c + dx) * S, (g - th + dy) * S);
        }
      }
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, []);

  return (
    <div className="fixed inset-0 -z-10" aria-hidden="true">
      <canvas ref={ref} className="h-full w-full" />
      <div className="absolute inset-0 bg-background/45" />
    </div>
  );
}
