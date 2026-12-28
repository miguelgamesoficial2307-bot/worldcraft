import { useState, type FormEvent } from "react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Logo } from "@/components/Logo";
import { MenuBackdrop } from "@/components/MenuBackdrop";

type Mode = "login" | "signup" | "forgot";

const emailSchema = z.string().trim().email("Digite um e-mail válido.").max(255);
const passwordSchema = z.string().min(6, "A senha precisa de pelo menos 6 caracteres.").max(72);
export const usernameSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_]{3,16}$/, "Use de 3 a 16 letras, números ou _ no nome de usuário.");

function GoogleLogo() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
      />
    </svg>
  );
}

/** The desktop app runs on a local address, where Google sign-in is blocked. */
function isDesktopApp(): boolean {
  return window.location.hostname === "127.0.0.1";
}

export function AuthScreen() {
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const switchMode = (m: Mode) => {
    setMode(m);
    setError(null);
    setNotice(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    const em = emailSchema.safeParse(email);
    if (!em.success) return setError(em.error.issues[0]?.message ?? "E-mail inválido.");
    if (mode !== "forgot") {
      const pw = passwordSchema.safeParse(password);
      if (!pw.success) return setError(pw.error.issues[0]?.message ?? "Senha inválida.");
    }
    setBusy(true);
    try {
      if (mode === "login") {
        const { error: err } = await supabase.auth.signInWithPassword({ email: em.data, password });
        if (err)
          setError(
            /confirm/i.test(err.message)
              ? "Confirme seu e-mail pelo link que enviamos antes de entrar."
              : "E-mail ou senha incorretos.",
          );
      } else if (mode === "signup") {
        const un = usernameSchema.safeParse(username);
        if (!un.success) {
          setError(un.error.issues[0]?.message ?? "Nome de usuário inválido.");
          return;
        }
        const { data, error: err } = await supabase.auth.signUp({
          email: em.data,
          password,
          options: { emailRedirectTo: window.location.origin, data: { username: un.data } },
        });
        if (err) setError("Não foi possível criar a conta. Tente outro e-mail ou senha.");
        else if (!data.session) {
          setNotice("Conta criada! Abra o link que enviamos para o seu e-mail e depois entre aqui.");
          setMode("login");
        }
      } else {
        const { error: err } = await supabase.auth.resetPasswordForEmail(em.data, {
          redirectTo: `${window.location.origin}/reset-password`,
        });
        if (err) setError("Não foi possível enviar o e-mail. Tente de novo em instantes.");
        else setNotice("Enviamos um link para você criar uma nova senha.");
      }
    } finally {
      setBusy(false);
    }
  };

  const google = async () => {
    setError(null);
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin,
    });
    if (result.error) setError("Não foi possível entrar com o Google.");
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <MenuBackdrop />
      <div className="w-full max-w-sm rounded-md border-2 border-border bg-card p-6 shadow-block">
        <h1 className="text-center text-4xl">
          <Logo />
        </h1>
        <p className="mt-1 text-center text-sm text-muted-foreground">
          Construa, explore e sobreviva com seus amigos.
        </p>

        {mode !== "forgot" && (
          <div className="mt-5 grid grid-cols-2 gap-1 rounded-md bg-muted p-1">
            {(["login", "signup"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`rounded-sm px-3 py-1.5 text-sm font-medium transition-colors ${
                  mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {m === "login" ? "Entrar" : "Criar conta"}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={submit} className="mt-5 space-y-3" noValidate>
          {mode === "forgot" && (
            <p className="text-sm text-muted-foreground">
              Digite seu e-mail e enviaremos um link para criar uma nova senha.
            </p>
          )}
          {mode === "signup" && (
            <div className="space-y-1.5">
              <Label htmlFor="username">Nome de usuário</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                maxLength={16}
              />
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
          </div>
          {mode !== "forgot" && (
            <div className="space-y-1.5">
              <Label htmlFor="password">Senha</Label>
              <Input
                id="password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete={mode === "login" ? "current-password" : "new-password"}
              />
            </div>
          )}
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          {notice && (
            <p role="status" className="text-sm text-primary">
              {notice}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={busy}>
            {mode === "login" ? "Entrar" : mode === "signup" ? "Criar conta" : "Enviar link"}
          </Button>
        </form>

        <div className="mt-3 text-center text-sm">
          {mode === "forgot" ? (
            <button type="button" className="text-primary hover:underline" onClick={() => switchMode("login")}>
              Voltar para entrar
            </button>
          ) : (
            mode === "login" && (
              <button type="button" className="text-primary hover:underline" onClick={() => switchMode("forgot")}>
                Esqueci minha senha
              </button>
            )
          )}
        </div>

        {mode !== "forgot" && !isDesktopApp() && (
          <>
            <div className="my-4 flex items-center gap-3 text-xs text-muted-foreground">
              <span className="h-px flex-1 bg-border" />
              ou
              <span className="h-px flex-1 bg-border" />
            </div>
            <button
              type="button"
              onClick={google}
              className="flex h-10 w-full items-center justify-center rounded-md text-sm font-medium"
              style={{
                backgroundColor: "#131314",
                border: "1px solid #8E918F",
                color: "#E3E3E3",
                paddingLeft: 12,
                paddingRight: 12,
                gap: 10,
              }}
            >
              <GoogleLogo />
              Continuar com o Google
            </button>
          </>
        )}
      </div>
    </main>
  );
}
