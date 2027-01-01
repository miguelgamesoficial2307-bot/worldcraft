import { lazy, Suspense, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, LogOut, Pencil, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { MenuBackdrop } from "@/components/MenuBackdrop";
import { usernameSchema } from "@/components/AuthScreen";

const SkinPicker = lazy(() => import("@/game/ui/SkinPicker"));

export type WorldRow = Tables<"worlds">;

function seedFromText(text: string): number {
  const t = text.trim();
  if (!t) return Math.floor(Math.random() * 2147483647);
  if (/^-?\d+$/.test(t)) return Number(t) % 2147483647 | 0;
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0;
  return h;
}

export function WorldMenu({
  userId,
  username,
  skin,
  onPlay,
}: {
  userId: string;
  username: string;
  skin: number;
  onPlay: (world: WorldRow) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [seed, setSeed] = useState("");
  const [mode, setMode] = useState<"survival" | "creative">("survival");
  const [code, setCode] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [newUsername, setNewUsername] = useState(username);

  const worlds = useQuery({
    queryKey: ["worlds", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("worlds")
        .select("*")
        .order("created_at", { ascending: false })
        .order("id");
      if (error) throw error;
      return data;
    },
  });

  const refresh = () => qc.invalidateQueries({ queryKey: ["worlds", userId] });

  const create = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase
        .from("worlds")
        .insert({ name: name.trim().slice(0, 40) || "Meu mundo", seed: seedFromText(seed), mode })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (w) => {
      setName("");
      setSeed("");
      void refresh();
      onPlay(w);
    },
    onError: () => toast.error("Não foi possível criar o mundo."),
  });

  const join = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("join_world", { p_code: code.trim() });
      if (error) throw error;
      return data;
    },
    onSuccess: (w) => {
      setCode("");
      void refresh();
      onPlay(w);
    },
    onError: () => toast.error("Nenhum mundo encontrado com esse código."),
  });

  const remove = useMutation({
    mutationFn: async (w: WorldRow) => {
      const q =
        w.owner_id === userId
          ? supabase.from("worlds").delete().eq("id", w.id)
          : supabase.from("world_members").delete().eq("world_id", w.id).eq("user_id", userId);
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => void refresh(),
    onError: () => toast.error("Não foi possível remover o mundo."),
  });

  const rename = useMutation({
    mutationFn: async () => {
      const parsed = usernameSchema.safeParse(newUsername);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Nome inválido.");
      const { error } = await supabase.from("profiles").update({ username: parsed.data }).eq("id", userId);
      if (error) throw new Error(error.code === "23505" ? "Esse nome já está em uso." : "Não foi possível salvar.");
    },
    onSuccess: () => {
      setEditingName(false);
      void qc.invalidateQueries({ queryKey: ["profile", userId] });
    },
    onError: (e) => toast.error(e.message),
  });

  const saveSkin = useMutation({
    mutationFn: async (next: number) => {
      const { error } = await supabase.from("profiles").update({ skin: next }).eq("id", userId);
      if (error) throw error;
      return next;
    },
    onMutate: (next) => {
      qc.setQueryData(["profile", userId], (old: { username: string; skin: number } | null | undefined) =>
        old ? { ...old, skin: next } : old,
      );
    },
    onError: () => toast.error("Não foi possível salvar a skin."),
    onSettled: () => void qc.invalidateQueries({ queryKey: ["profile", userId] }),
  });

  const submitCreate = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  const submitJoin = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim()) join.mutate();
  };

  return (
    <main className="min-h-screen p-4 sm:p-8">
      <MenuBackdrop />
      <div className="mx-auto max-w-4xl">
        <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <h1 className="truncate text-4xl sm:text-5xl">
            <Logo />
          </h1>
          <div className="flex items-center gap-2">
            {editingName ? (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  rename.mutate();
                }}
              >
                <Input
                  aria-label="Nome de usuário"
                  className="h-9 w-36 bg-card"
                  value={newUsername}
                  maxLength={16}
                  onChange={(e) => setNewUsername(e.target.value)}
                />
                <Button type="submit" size="sm" disabled={rename.isPending}>
                  Salvar
                </Button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNewUsername(username);
                  setEditingName(true);
                }}
                className="flex items-center gap-2 rounded-md border-2 border-border bg-card px-3 py-1.5 text-sm font-medium"
                aria-label="Mudar nome de usuário"
              >
                {username}
                <Pencil className="size-3.5 text-muted-foreground" />
              </button>
            )}
            <Button variant="secondary" size="sm" onClick={() => void supabase.auth.signOut()}>
              <LogOut className="size-4" />
              Sair
            </Button>
          </div>
        </header>

        <div className="mt-8 grid gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section className="rounded-md border-2 border-border bg-card p-5 shadow-block">
            <h2 className="font-display text-2xl">Seus mundos</h2>
            {worlds.isLoading ? (
              <p className="mt-4 text-sm text-muted-foreground">Carregando…</p>
            ) : worlds.isError ? (
              <p className="mt-4 text-sm text-destructive">Não foi possível carregar seus mundos.</p>
            ) : worlds.data?.length === 0 ? (
              <p className="mt-4 text-sm text-muted-foreground">
                Você ainda não tem mundos. Crie um ao lado ou entre no mundo de um amigo com o código dele.
              </p>
            ) : (
              <ul className="mt-4 space-y-2">
                {worlds.data?.map((w) => (
                  <li
                    key={w.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-md bg-muted p-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-medium">{w.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                        <span className={w.mode === "creative" ? "text-accent" : "text-primary"}>
                          {w.mode === "creative" ? "Criativo" : "Sobrevivência"}
                        </span>
                        <button
                          type="button"
                          className="flex items-center gap-1 font-mono hover:text-foreground"
                          onClick={() => {
                            void navigator.clipboard?.writeText(w.code);
                            toast.success("Código copiado. Envie para seus amigos!");
                          }}
                          aria-label={`Copiar código ${w.code}`}
                        >
                          {w.code}
                          <Copy className="size-3" />
                        </button>
                        {w.owner_id !== userId && <span>de um amigo</span>}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Button size="sm" onClick={() => onPlay(w)}>
                        <Play className="size-4" />
                        Jogar
                      </Button>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={w.owner_id === userId ? `Apagar ${w.name}` : `Sair de ${w.name}`}
                        onClick={() => {
                          const msg =
                            w.owner_id === userId
                              ? `Apagar o mundo "${w.name}" para sempre?`
                              : `Sair do mundo "${w.name}"?`;
                          if (window.confirm(msg)) remove.mutate(w);
                        }}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="space-y-6">
            <section className="rounded-md border-2 border-border bg-card p-5 shadow-block">
              <h2 className="font-display text-2xl">Novo mundo</h2>
              <form onSubmit={submitCreate} className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="world-name">Nome</Label>
                  <Input
                    id="world-name"
                    value={name}
                    maxLength={40}
                    placeholder="Meu mundo"
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <div className="grid grid-cols-2 gap-1 rounded-md bg-muted p-1" role="radiogroup" aria-label="Modo de jogo">
                  {(["survival", "creative"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={mode === m}
                      onClick={() => setMode(m)}
                      className={`rounded-sm px-3 py-1.5 text-sm font-medium transition-colors ${
                        mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {m === "survival" ? "Sobrevivência" : "Criativo"}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  {mode === "survival"
                    ? "Colete recursos, fabrique ferramentas e cuide da vida e da fome."
                    : "Blocos infinitos, voo livre e nenhum dano."}
                </p>
                <div className="space-y-1.5">
                  <Label htmlFor="world-seed">Semente (opcional)</Label>
                  <Input id="world-seed" value={seed} maxLength={32} onChange={(e) => setSeed(e.target.value)} />
                </div>
                <Button type="submit" className="w-full" disabled={create.isPending}>
                  Criar e jogar
                </Button>
              </form>
            </section>

            <section className="rounded-md border-2 border-border bg-card p-5 shadow-block">
              <h2 className="font-display text-2xl">Jogar com amigos</h2>
              <form onSubmit={submitJoin} className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <Input
                  aria-label="Código do mundo"
                  placeholder="Código do mundo"
                  value={code}
                  maxLength={6}
                  className="font-mono uppercase"
                  onChange={(e) => setCode(e.target.value)}
                />
                <Button type="submit" variant="secondary" disabled={join.isPending}>
                  Entrar
                </Button>
              </form>
              <p className="mt-2 text-xs text-muted-foreground">
                Até 8 jogadores por mundo. O código aparece na lista de mundos e no menu de pausa.
              </p>
            </section>
            <section className="rounded-md border-2 border-border bg-card p-5 shadow-block">
              <h2 className="font-display text-2xl">Sua skin</h2>
              <div className="mt-4">
                <Suspense fallback={<p className="text-sm text-muted-foreground">Carregando…</p>}>
                  <SkinPicker value={skin} onChange={(v) => saveSkin.mutate(v)} />
                </Suspense>
              </div>
            </section>
          </div>
        </div>
        <footer className="mt-8 pb-4 text-center text-xs text-muted-foreground">
          WorldCraft — criado por <span className="font-bold text-foreground">migueldev</span> com{" "}
          <span className="font-bold text-foreground">Lovable</span>
        </footer>
      </div>
    </main>
  );
}
