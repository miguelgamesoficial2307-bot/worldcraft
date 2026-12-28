import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState, type FormEvent } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";

export const Route = createFileRoute("/reset-password")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Nova senha — WorldCraft" },
      { name: "description", content: "Crie uma nova senha para a sua conta do WorldCraft." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Nova senha — WorldCraft" },
      { property: "og:description", content: "Crie uma nova senha para a sua conta do WorldCraft." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ResetPassword,
});

function ResetPassword() {
  const navigate = useNavigate();
  const { session, loading } = useAuth();
  const [recovery] = useState(() => window.location.hash.includes("type=recovery"));
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < 6) return setError("A senha precisa de pelo menos 6 caracteres.");
    setBusy(true);
    const { error: err } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (err) setError("Não foi possível salvar a nova senha. Peça um novo link e tente de novo.");
    else void navigate({ to: "/" });
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="w-full max-w-sm rounded-md border-2 border-border bg-card p-6 shadow-block">
        <h1 className="text-center text-3xl">
          <Logo />
        </h1>
        {loading ? (
          <p className="mt-4 text-center text-sm text-muted-foreground">Carregando…</p>
        ) : !session && !recovery ? (
          <p className="mt-4 text-center text-sm text-muted-foreground">
            Este link não é mais válido. Peça um novo em “Esqueci minha senha”.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-password">Nova senha</Label>
              <Input
                id="new-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
            <Button type="submit" className="w-full" disabled={busy || !session}>
              Salvar nova senha
            </Button>
          </form>
        )}
      </div>
    </main>
  );
}
