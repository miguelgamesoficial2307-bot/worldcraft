import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { AuthScreen } from "@/components/AuthScreen";
import { WorldMenu, type WorldRow } from "@/components/WorldMenu";
import { cloudStore, memoryStore } from "@/game/engine/store";

const GameScreen = lazy(() => import("@/game/ui/GameScreen"));

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "WorldCraft — jogo de blocos online" },
      {
        name: "description",
        content:
          "Construa, explore e sobreviva em mundos de blocos com seus amigos. Modos criativo e sobrevivência, leve para PCs antigos.",
      },
      { property: "og:title", content: "WorldCraft — jogo de blocos online" },
      {
        property: "og:description",
        content: "Mundos de blocos com modos criativo e sobrevivência, multijogador e progresso salvo.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Loading() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background text-muted-foreground">
      Carregando…
    </div>
  );
}

function Index() {
  const demo = useMemo(
    () => (import.meta.env.DEV ? new URLSearchParams(window.location.search).get("demo") : null),
    [],
  );
  if (demo !== null) return <Demo creative={demo === "creative"} />;
  return <App />;
}

/** Dev-only: jumps straight into an unsaved world, for checking the game itself. */
function Demo({ creative }: { creative: boolean }) {
  const store = useMemo(() => memoryStore(), []);
  return (
    <Suspense fallback={<Loading />}>
      <GameScreen
        world={{ id: "demo", name: "Demo", seed: 1234, creative, code: null }}
        userId="demo"
        name="Demo"
        skin={0}
        store={store}
        online={false}
        onExit={() => window.location.assign("/")}
      />
    </Suspense>
  );
}

function App() {
  const { session, loading } = useAuth();
  const [world, setWorld] = useState<WorldRow | null>(null);
  const userId = session?.user.id;

  const profile = useQuery({
    queryKey: ["profile", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("username, skin")
        .eq("id", userId ?? "")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const store = useMemo(
    () => (world && userId ? cloudStore(world.id, userId) : null),
    [world, userId],
  );

  if (loading) return <Loading />;
  if (!session || !userId) return <AuthScreen />;
  if (profile.isLoading) return <Loading />;
  const username = profile.data?.username ?? "Jogador";
  const skin = profile.data?.skin ?? 0;

  if (world && store) {
    return (
      <Suspense fallback={<Loading />}>
        <GameScreen
          world={{
            id: world.id,
            name: world.name,
            seed: world.seed,
            creative: world.mode === "creative",
            code: world.code,
          }}
          userId={userId}
          name={username}
          skin={skin}
          store={store}
          online
          onExit={() => setWorld(null)}
        />
      </Suspense>
    );
  }
  return <WorldMenu userId={userId} username={username} skin={skin} onPlay={setWorld} />;
}
