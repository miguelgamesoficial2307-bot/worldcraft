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

export type NetStatus = "connecting" | "online" | "offline";

export interface NetHandlers {
  onState(s: NetState): void;
  onBlock(b: NetBlock): void;
  onRoster(players: NetPlayer[]): void;
  onStatus(s: NetStatus): void;
}

export const MAX_PLAYERS = 8;
const RETRY_MS = 3000;

export class Net {
  private channel: RealtimeChannel | null = null;
  private ready = false;
  private closed = false;
  private retry: ReturnType<typeof setTimeout> | null = null;
  players = 1;

  constructor(
    private readonly worldId: string,
    private readonly id: string,
    private meta: NetMeta,
    private readonly handlers: NetHandlers,
  ) {
    void this.connect();
  }

  private async connect(): Promise<void> {
    const topic = `world:${this.worldId}`;
    this.handlers.onStatus("connecting");
    // A session of this world that is still closing would share the topic, and two
    // subscriptions on one topic break both: wait until it is gone.
    const stale = supabase.getChannels().filter((c) => c.topic === `realtime:${topic}`);
    await Promise.all(stale.map((c) => supabase.removeChannel(c)));
    if (this.closed) return;

    const { id, handlers } = this;
    const channel = supabase.channel(topic, {
      config: { broadcast: { self: false }, presence: { key: id } },
    });
    this.channel = channel;
    channel
      .on("broadcast", { event: "s" }, ({ payload }) => {
        const s = payload as NetState;
        if (s.id !== id) handlers.onState(s);
      })
      .on("broadcast", { event: "b" }, ({ payload }) => handlers.onBlock(payload as NetBlock))
      .on("presence", { event: "sync" }, () => {
        if (this.channel !== channel) return;
        const roster = Object.entries(channel.presenceState<Partial<NetMeta>>()).map(([pid, metas]) => {
          const m = metas[metas.length - 1];
          return {
            id: pid,
            name: typeof m?.name === "string" ? m.name : "Jogador",
            skin: Number.isInteger(m?.skin) ? Number(m?.skin) : 0,
            armor: Array.isArray(m?.armor) ? m.armor.slice(0, 4).map(Number) : [],
          };
        });
        this.players = Math.max(1, roster.length);
        handlers.onRoster(roster);
      })
      .subscribe((status) => {
        if (this.channel !== channel || this.closed) return;
        console.log("[net] channel:", status);
        if (status === "SUBSCRIBED") {
          this.ready = true;
          handlers.onStatus("online");
          void channel.track(this.meta);
        } else {
          this.ready = false;
          handlers.onStatus("offline");
          this.reconnect();
        }
      });
  }

  private reconnect(): void {
    if (this.retry || this.closed) return;
    const old = this.channel;
    this.channel = null;
    if (old) void supabase.removeChannel(old);
    this.retry = setTimeout(() => {
      this.retry = null;
      if (!this.closed) void this.connect();
    }, RETRY_MS);
  }

  /** Seconds between position messages, sized so a full room stays cheap. */
  get tick(): number {
    return this.players <= 5 ? 1 / 8 : this.players <= 6 ? 1 / 6 : 1 / 4;
  }

  sendState(x: number, y: number, z: number, ry: number): void {
    if (!this.ready) return;
    void this.channel?.send({
      type: "broadcast",
      event: "s",
      payload: { id: this.id, x, y, z, ry },
    });
  }

  sendBlock(x: number, y: number, z: number, b: number): void {
    if (!this.ready) return;
    void this.channel?.send({ type: "broadcast", event: "b", payload: { x, y, z, b } });
  }

  /** Appearance changed (rare): tell the others. */
  setMeta(meta: NetMeta): void {
    this.meta = meta;
    if (this.ready) void this.channel?.track(meta);
  }

  close(): void {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    this.retry = null;
    const c = this.channel;
    this.channel = null;
    this.ready = false;
    if (c) void supabase.removeChannel(c);
  }
}
