import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Copy, Drumstick, Heart, Trash2, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Game, type HudState } from "../engine/Game";
import { loadSettings, saveSettings, type Settings } from "../engine/settings";
import type { GameStore } from "../engine/store";
import { itemIcon } from "../engine/textures";
import { canCraft, HOTBAR_SIZE, INV_SIZE, type Slot } from "../sim/inventory";
import { ITEMS, itemDef, RECIPES } from "../sim/items";
import { MAX_AIR } from "../sim/survival";

export interface GameWorld {
  id: string;
  name: string;
  seed: number;
  creative: boolean;
  code: string | null;
}

interface Props {
  world: GameWorld;
  userId: string;
  name: string;
  store: GameStore;
  online: boolean;
  onExit: () => void;
}

export default function GameScreen({ world, userId, name, store, online, onExit }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [game, setGame] = useState<Game | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const g = new Game({
      canvas,
      worldId: world.id,
      seed: world.seed,
      creative: world.creative,
      userId,
      name,
      skin: 0,
      store,
      online,
      settings: loadSettings(),
    });
    setGame(g);
    g.start().catch((e: unknown) => {
      console.error(e);
      setError(true);
    });
    return () => {
      setGame(null);
      void g.shutdown();
    };
  }, [world.id, world.seed, world.creative, userId, name, store, online]);

  return (
    <div className="fixed inset-0 overflow-hidden bg-background select-none">
      <canvas ref={canvasRef} className="pixelated block h-full w-full" />
      {error ? (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-background p-4 text-center">
          <p>Não foi possível carregar este mundo. Verifique sua conexão.</p>
          <Button onClick={onExit}>Voltar</Button>
        </div>
      ) : (
        game && <Hud game={game} world={world} onExit={onExit} />
      )}
    </div>
  );
}

function Hud({ game, world, onExit }: { game: Game; world: GameWorld; onExit: () => void }) {
  const hud = useSyncExternalStore(game.subscribe, game.getHud, game.getHud);
  const [exiting, setExiting] = useState(false);

  const exit = async () => {
    setExiting(true);
    await game.shutdown();
    onExit();
  };

  if (!hud.ready) {
    return (
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-background">
        <p className="font-display text-3xl">Gerando o mundo…</p>
        <div className="h-3 w-64 overflow-hidden rounded-sm border-2 border-border bg-muted">
          <div className="h-full bg-primary transition-[width]" style={{ width: `${hud.loadPct * 100}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute inset-0" data-scene-ready="1">
      {/* crosshair */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        <div className="absolute -top-2.5 -left-px h-5 w-0.5 bg-foreground/90" />
        <div className="absolute -top-px -left-2.5 h-0.5 w-5 bg-foreground/90" />
        {hud.breaking > 0 && (
          <div className="absolute top-5 -left-6 h-1.5 w-12 overflow-hidden rounded-sm bg-hud">
            <div className="h-full bg-accent" style={{ width: `${hud.breaking * 100}%` }} />
          </div>
        )}
      </div>

      {hud.debug && (
        <div className="absolute top-2 left-2 rounded-sm bg-hud px-2 py-1 font-mono text-xs">
          {hud.fps} FPS · X {hud.x} Y {hud.y} Z {hud.z}
        </div>
      )}

      <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
        {hud.players.length > 1 && (
          <div className="flex items-center gap-1.5 rounded-sm bg-hud px-2 py-1 text-xs">
            <Users className="size-3.5" />
            {hud.players.length} jogadores
          </div>
        )}
        {hud.saveError && (
          <div className="rounded-sm bg-destructive px-2 py-1 text-xs text-destructive-foreground">
            Sem conexão: o progresso não está sendo salvo
          </div>
        )}
        {hud.flying && <div className="rounded-sm bg-hud px-2 py-1 text-xs">Voando</div>}
      </div>

      {/* bottom: vitals + hotbar */}
      <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {!hud.creative && (
          <div className="flex w-full items-end justify-between gap-6">
            <Meter value={hud.health} label="Vida" kind="health" />
            <div className="flex flex-col items-end gap-1">
              {hud.air < MAX_AIR && <AirMeter value={hud.air} />}
              <Meter value={hud.hunger} label="Fome" kind="hunger" />
            </div>
          </div>
        )}
        <div className="flex gap-1 rounded-md bg-hud p-1">
          {hud.inv.slice(0, HOTBAR_SIZE).map((s, i) => (
            <SlotView key={i} slot={s} selected={i === hud.selected} />
          ))}
        </div>
        <p className="h-4 text-xs font-medium text-foreground drop-shadow">
          {itemDef(hud.inv[hud.selected]?.id ?? -1)?.name ?? ""}
        </p>
      </div>

      {hud.invOpen && <InventoryPanel game={game} hud={hud} />}
      {hud.dead && (
        <div className="pointer-events-auto absolute inset-0 flex flex-col items-center justify-center gap-5 bg-destructive/40">
          <p className="font-display text-5xl">Você morreu</p>
          <Button size="lg" onClick={() => game.respawn()}>
            Renascer
          </Button>
          <Button variant="secondary" onClick={exit} disabled={exiting}>
            Salvar e sair
          </Button>
        </div>
      )}
      {hud.paused && <PauseMenu game={game} hud={hud} world={world} onExit={exit} exiting={exiting} />}
    </div>
  );
}

function Meter({ value, label, kind }: { value: number; label: string; kind: "health" | "hunger" }) {
  const Icon = kind === "health" ? Heart : Drumstick;
  const color = kind === "health" ? "text-health" : "text-hunger";
  return (
    <div className="flex gap-px" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={20} aria-valuenow={value}>
      {Array.from({ length: 10 }, (_, i) => {
        const fill = value >= (i + 1) * 2 ? 1 : value === i * 2 + 1 ? 0.5 : 0;
        return (
          <span key={i} className="relative size-4">
            <Icon className="absolute inset-0 size-4 fill-hud text-hud" strokeWidth={3} />
            {fill > 0 && (
              <span className="absolute inset-0 overflow-hidden" style={{ width: `${fill * 100}%` }}>
                <Icon className={`size-4 fill-current ${color}`} strokeWidth={1.5} />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

function AirMeter({ value }: { value: number }) {
  return (
    <div className="flex gap-0.5" role="meter" aria-label="Ar" aria-valuemin={0} aria-valuemax={MAX_AIR} aria-valuenow={value}>
      {Array.from({ length: MAX_AIR }, (_, i) => (
        <span key={i} className={`size-2.5 rounded-full ${i < value ? "bg-air" : "bg-hud"}`} />
      ))}
    </div>
  );
}

function SlotView({
  slot,
  selected = false,
  onClick,
  label,
}: {
  slot: Slot;
  selected?: boolean;
  onClick?: () => void;
  label?: string;
}) {
  const def = slot ? itemDef(slot.id) : undefined;
  const cls = `relative flex size-11 items-center justify-center rounded-sm border-2 bg-hud-slot ${
    selected ? "border-accent" : "border-border"
  }`;
  const content = slot && (
    <>
      <img src={itemIcon(slot.id)} alt={def?.name ?? ""} className="pixelated size-8" draggable={false} />
      {slot.count > 1 && (
        <span className="absolute right-0.5 bottom-0 text-xs font-bold text-foreground drop-shadow">
          {slot.count}
        </span>
      )}
    </>
  );
  if (!onClick) return <div className={cls}>{content}</div>;
  return (
    <button
      type="button"
      className={`${cls} hover:border-primary`}
      onClick={onClick}
      title={def?.name}
      aria-label={label ?? def?.name ?? "Espaço vazio"}
    >
      {content}
    </button>
  );
}

function InventoryPanel({ game, hud }: { game: Game; hud: HudState }) {
  const [held, setHeld] = useState<number | null>(null);

  const click = (i: number) => {
    if (held === null) {
      if (hud.inv[i]) setHeld(i);
    } else {
      game.moveSlot(held, i);
      setHeld(null);
    }
  };

  const grid = (from: number, to: number) =>
    Array.from({ length: to - from }, (_, n) => {
      const i = from + n;
      return <SlotView key={i} slot={hud.inv[i] ?? null} selected={held === i} onClick={() => click(i)} />;
    });

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-background/50 p-4">
      <div className="flex max-h-full flex-col gap-4 overflow-auto rounded-md border-2 border-border bg-card p-4 shadow-block md:flex-row">
        <div className="w-72">
          {hud.creative ? (
            <>
              <h2 className="font-display text-xl">Todos os itens</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                Clique para colocar no espaço selecionado da barra.
              </p>
              <div className="mt-3 grid grid-cols-6 gap-1">
                {ITEMS.map((it) => (
                  <SlotView
                    key={it.id}
                    slot={{ id: it.id, count: 1 }}
                    onClick={() => game.giveItem(it.id)}
                    label={`Pegar ${it.name}`}
                  />
                ))}
              </div>
            </>
          ) : (
            <>
              <h2 className="font-display text-xl">Fabricar</h2>
              <ul className="mt-3 max-h-80 space-y-1.5 overflow-auto pr-1">
                {RECIPES.map((r, idx) => {
                  const ok = canCraft(hud.inv, r);
                  const out = itemDef(r.output.id);
                  return (
                    <li key={idx}>
                      <button
                        type="button"
                        disabled={!ok}
                        onClick={() => game.craft(idx)}
                        className="grid w-full grid-cols-[auto_minmax(0,1fr)] items-center gap-2 rounded-sm bg-muted p-1.5 text-left enabled:hover:bg-secondary disabled:opacity-45"
                        aria-label={`Fabricar ${out?.name ?? ""}`}
                      >
                        <img src={itemIcon(r.output.id)} alt="" className="pixelated size-8" />
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">
                            {out?.name}
                            {r.output.count > 1 ? ` ×${r.output.count}` : ""}
                          </span>
                          <span className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
                            {r.inputs.map((inp) => (
                              <span key={inp.id}>
                                {inp.count} {itemDef(inp.id)?.name}
                              </span>
                            ))}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
        <div>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl">Inventário</h2>
            {held !== null && (
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  game.clearSlot(held);
                  setHeld(null);
                }}
              >
                <Trash2 className="size-4" />
                Jogar fora
              </Button>
            )}
          </div>
          <div className="mt-3 grid grid-cols-9 gap-1">{grid(HOTBAR_SIZE, INV_SIZE)}</div>
          <div className="mt-3 grid grid-cols-9 gap-1">{grid(0, HOTBAR_SIZE)}</div>
          <p className="mt-3 text-xs text-muted-foreground">
            Clique em um item e depois em outro espaço para mover. Tecle E para fechar.
          </p>
          <Button className="mt-3" variant="secondary" size="sm" onClick={() => game.toggleInventory()}>
            Fechar
          </Button>
        </div>
      </div>
    </div>
  );
}

const CONTROLS: [string, string][] = [
  ["W A S D", "andar"],
  ["Espaço", "pular / nadar"],
  ["Shift", "correr"],
  ["Botão esquerdo", "quebrar"],
  ["Botão direito", "colocar / comer"],
  ["1–9 ou roda", "trocar item"],
  ["E", "inventário"],
  ["F3", "FPS e posição"],
];

function PauseMenu({
  game,
  hud,
  world,
  onExit,
  exiting,
}: {
  game: Game;
  hud: HudState;
  world: GameWorld;
  onExit: () => void;
  exiting: boolean;
}) {
  const [settings, setSettings] = useState<Settings>(loadSettings);

  const update = (p: Partial<Settings>) => {
    const next = { ...settings, ...p };
    setSettings(next);
    saveSettings(next);
    game.applySettings(next);
  };

  const choice = <K extends "resolution" | "fpsCap">(key: K, options: [number, string][]) => (
    <div className="grid grid-flow-col gap-1 rounded-md bg-muted p-1">
      {options.map(([v, label]) => (
        <button
          key={v}
          type="button"
          aria-pressed={settings[key] === v}
          onClick={() => update({ [key]: v })}
          className={`rounded-sm px-2 py-1 text-xs font-medium ${
            settings[key] === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="pointer-events-auto absolute inset-0 flex items-center justify-center overflow-auto bg-background/60 p-4">
      <div className="grid max-h-full w-full max-w-2xl gap-6 overflow-auto rounded-md border-2 border-border bg-card p-5 shadow-block md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="truncate font-display text-2xl">{world.name}</h2>
          <Button className="w-full" size="lg" onClick={() => game.resume()}>
            Continuar
          </Button>
          <Button className="w-full" variant="secondary" onClick={onExit} disabled={exiting}>
            {exiting ? "Salvando…" : "Salvar e sair"}
          </Button>
          {world.code && (
            <div className="rounded-md bg-muted p-3 text-sm">
              <p className="text-muted-foreground">Código para convidar amigos</p>
              <button
                type="button"
                className="mt-1 flex items-center gap-2 font-mono text-xl font-bold tracking-widest"
                onClick={() => {
                  void navigator.clipboard?.writeText(world.code ?? "");
                  toast.success("Código copiado!");
                }}
                aria-label={`Copiar código ${world.code}`}
              >
                {world.code}
                <Copy className="size-4 text-muted-foreground" />
              </button>
              {hud.players.length > 0 && (
                <p className="mt-2 truncate text-xs text-muted-foreground">
                  Online: {hud.players.map((p) => p.name).join(", ")}
                </p>
              )}
            </div>
          )}
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-xs">
            {CONTROLS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="font-mono font-bold text-accent">{k}</dt>
                <dd className="text-muted-foreground">{v}</dd>
              </div>
            ))}
            {hud.creative && (
              <div className="contents">
                <dt className="font-mono font-bold text-accent">F</dt>
                <dd className="text-muted-foreground">voar (Espaço sobe, Shift desce)</dd>
              </div>
            )}
            {hud.fallback && (
              <div className="contents">
                <dt className="font-mono font-bold text-accent">Setas</dt>
                <dd className="text-muted-foreground">olhar (ou arraste com o botão direito)</dd>
              </div>
            )}
          </dl>
        </div>
        <div className="space-y-4 text-sm">
          <h3 className="font-display text-xl">Desempenho</h3>
          <div className="space-y-2">
            <p id="rd-label">Distância de visão: {settings.renderDistance} pedaços</p>
            <Slider
              aria-labelledby="rd-label"
              min={2}
              max={8}
              step={1}
              value={[settings.renderDistance]}
              onValueChange={([v]) => v !== undefined && update({ renderDistance: v })}
            />
            <p className="text-xs text-muted-foreground">Menor = mais leve para PCs antigos.</p>
          </div>
          <div className="space-y-2">
            <p>Resolução</p>
            {choice("resolution", [
              [1, "100%"],
              [0.75, "75%"],
              [0.5, "50%"],
            ])}
          </div>
          <div className="space-y-2">
            <p>Limite de quadros</p>
            {choice("fpsCap", [
              [30, "30 FPS"],
              [60, "60 FPS"],
              [0, "Sem limite"],
            ])}
          </div>
          <div className="space-y-2">
            <p id="fov-label">Campo de visão: {settings.fov}°</p>
            <Slider
              aria-labelledby="fov-label"
              min={60}
              max={95}
              step={1}
              value={[settings.fov]}
              onValueChange={([v]) => v !== undefined && update({ fov: v })}
            />
          </div>
          <div className="space-y-2">
            <p id="sens-label">Sensibilidade do mouse: {settings.sensitivity.toFixed(1)}</p>
            <Slider
              aria-labelledby="sens-label"
              min={0.3}
              max={2.5}
              step={0.1}
              value={[settings.sensitivity]}
              onValueChange={([v]) => v !== undefined && update({ sensitivity: v })}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
