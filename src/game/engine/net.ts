// Multiplayer over one realtime channel per world: positions and block changes.
import type { RealtimeChannel } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export interface NetState {
  id: string;
  x: number;
  y: number;
  z: number;
  ry: number;
}

export interface NetBlock {
  x: number;
  y: number;
  z: number;
  b: number;
}

export interface NetMeta {
  name: string;
  skin: number;
  armor: number[];
}

export interface NetPlayer extends NetMeta {
  id: string;
}

export interface NetHandlers {
  onState(s: NetState): void;
  onBlock(b: NetBlock): void;
  onRoster(players: NetPlayer[]): void;
}

export const MAX_PLAYERS = 8;

export class Net {
  private channel: RealtimeChannel | null;
  private ready = false;
  players = 1;

  constructor(
    worldId: string,
    private readonly id: string,
    private meta: NetMeta,
    handlers: NetHandlers,
  ) {
    const channel = supabase.channel(`world:${worldId}`, {
      config: { broadcast: { self: false }, presence: { key: id } },
    });
    channel
      .on("broadcast", { event: "s" }, ({ payload }) => {
        const s = payload as NetState;
        if (s.id !== id) handlers.onState(s);
      })
      .on("broadcast", { event: "b" }, ({ payload }) => handlers.onBlock(payload as NetBlock))
      .on("presence", { event: "sync" }, () => {
        const roster = Object.entries(channel.presenceState<Partial<NetMeta>>()).map(([pid, metas]) => {
          const m = metas[metas.length - 1];
          return {
            id: pid,
            name: typeof m?.name === "string" ? m.name : "Jogador",
            skin: Number.isInteger(m?.skin) ? Number(m?.skin) : 0,
            armor: Array.isArray(m?.armor) ? m.armor.slice(0, 4).map(Number) : [],
          };
        });
        this.players = roster.length;
        handlers.onRoster(roster);
      })
      .subscribe((status) => {
        console.log("[net] channel:", status);
        this.ready = status === "SUBSCRIBED";
        if (this.ready) void channel.track(this.meta);
      });
    this.channel = channel;
  }

  /** Seconds between position messages, sized so a full room stays cheap. */
  get tick(): number {
    return this.players <= 5 ? 1 / 8 : this.players <= 6 ? 1 / 6 : 1 / 4;
  }

  sendState(x: number, y: number, z: number, ry: number): void {
    if (!this.ready || this.players < 2) return;
    void this.channel?.send({
      type: "broadcast",
      event: "s",
      payload: { id: this.id, x, y, z, ry },
    });
  }

  sendBlock(x: number, y: number, z: number, b: number): void {
    if (!this.ready || this.players < 2) return;
    void this.channel?.send({ type: "broadcast", event: "b", payload: { x, y, z, b } });
  }

  /** Appearance changed (rare): tell the others. */
  setMeta(meta: NetMeta): void {
    this.meta = meta;
    if (this.ready) void this.channel?.track(meta);
  }

  close(): void {
    const c = this.channel;
    this.channel = null;
    this.ready = false;
    if (c) void supabase.removeChannel(c);
  }
}
