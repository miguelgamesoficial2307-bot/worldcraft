// Where a world's changes and a player's progress are saved.
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import type { Slot } from "../sim/inventory";
import { chunkKey } from "../sim/world";

export interface PlayerSave {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  hunger: number;
  selected: number;
  inventory: Slot[];
}

export interface ChunkEdits {
  cx: number;
  cz: number;
  edits: Record<string, number>;
}

export interface GameStore {
  loadEdits(): Promise<Map<number, Map<number, number>>>;
  saveEdits(chunks: ChunkEdits[]): Promise<void>;
  loadPlayer(): Promise<PlayerSave | null>;
  savePlayer(save: PlayerSave): Promise<void>;
}

export function cloudStore(worldId: string, userId: string): GameStore {
  return {
    async loadEdits() {
      const out = new Map<number, Map<number, number>>();
      const page = 500;
      for (let from = 0; ; from += page) {
        const { data, error } = await supabase
          .from("world_chunks")
          .select("cx, cz, edits")
          .eq("world_id", worldId)
          .order("cx")
          .order("cz")
          .range(from, from + page - 1);
        if (error) throw error;
        for (const row of data) {
          const m = new Map<number, number>();
          if (row.edits && typeof row.edits === "object" && !Array.isArray(row.edits)) {
            for (const [k, v] of Object.entries(row.edits)) m.set(Number(k), Number(v));
          }
          out.set(chunkKey(row.cx, row.cz), m);
        }
        if (data.length < page) break;
      }
      return out;
    },
    async saveEdits(chunks) {
      const { error } = await supabase.rpc("apply_world_edits", {
        p_world: worldId,
        p_chunks: chunks as unknown as Json,
      });
      if (error) throw error;
    },
    async loadPlayer() {
      const { data, error } = await supabase
        .from("player_states")
        .select("x, y, z, yaw, pitch, health, hunger, selected, inventory")
        .eq("world_id", worldId)
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return { ...data, inventory: data.inventory as unknown as Slot[] };
    },
    async savePlayer(save) {
      const { error } = await supabase.from("player_states").upsert(
        {
          world_id: worldId,
          user_id: userId,
          ...save,
          inventory: save.inventory as unknown as NonNullable<Json>,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,world_id" },
      );
      if (error) throw error;
    },
  };
}

/** Nothing is kept: used only by the dev-only demo link. */
export function memoryStore(): GameStore {
  return {
    loadEdits: async () => new Map(),
    saveEdits: async () => {},
    loadPlayer: async () => null,
    savePlayer: async () => {},
  };
}
