"use client";

import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { HeadsetIcon, LockClosedIcon, MailIcon, EyeIcon, EyeSlashIcon, LoaderIcon } from "@/components/icons";
import { redirectSicuro } from "@/lib/redirect";

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const redirect = redirectSicuro(redirectParam);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await res.json();

      if (!res.ok) {
        setError(data.error ?? "Errore durante il login");
        return;
      }

      // Senza un redirect esplicito l'admin atterra su Direzione (vista
      // "oggi"), gli operatori sulla dashboard operativa.
      const ruolo = (data as { operator?: { ruolo?: string } }).operator?.ruolo;
      const destinazione = redirectParam
        ? redirect
        : ruolo === "admin"
          ? "/direzione"
          : "/";
      window.location.href = destinazione;
    } catch {
      setError("Errore di connessione. Riprova.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-card border border-white/70 bg-white/80 p-8 shadow-glass ring-1 ring-white/60 backdrop-blur-2xl">
          <div className="mb-8 text-center">
            <div className="mb-5 inline-flex h-16 w-16 items-center justify-center rounded-panel bg-inchiostro text-lime shadow-glass ring-1 ring-white/10">
              <HeadsetIcon className="h-8 w-8" />
            </div>
            <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-caldo-testo">
              Support Desk
            </p>
            <h1 className="font-display text-3xl font-semibold tracking-tight text-inchiostro">Accedi</h1>
            <p className="mt-1.5 text-sm text-caldo-testo">Gestisci ticket, progetti e clienti.</p>
          </div>

          {error && (
            <div
              className="mb-6 rounded-control border border-stato-urgenza-bordo bg-stato-urgenza-bg p-3 text-sm font-medium text-stato-urgenza-testo"
              role="alert"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="email" className="mb-1.5 block text-sm font-medium text-inchiostro">
                Email
              </label>
              <div className="relative">
                <MailIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-caldo-testo" />
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full rounded-control border border-crema-contorno bg-white py-2.5 pl-10 pr-3 text-inchiostro transition-colors duration-200 placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  placeholder="mario.rossi@azienda.it"
                />
              </div>
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-inchiostro">
                Password
              </label>
              <div className="relative">
                <LockClosedIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-caldo-testo" />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  className="w-full rounded-control border border-crema-contorno bg-white py-2.5 pl-10 pr-12 text-inchiostro transition-colors duration-200 placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded p-0.5 text-caldo-testo transition-colors duration-200 hover:text-inchiostro"
                  aria-label={showPassword ? "Nascondi password" : "Mostra password"}
                >
                  {showPassword ? <EyeSlashIcon className="h-5 w-5" /> : <EyeIcon className="h-5 w-5" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-inchiostro py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <LoaderIcon className="h-5 w-5 animate-spin" />
                  Accesso in corso...
                </>
              ) : (
                "Accedi"
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-caldo-testo">
            Non hai un account?{" "}
            <a
              href={
                redirect !== "/"
                  ? `/registrati?redirect=${encodeURIComponent(redirect)}`
                  : "/registrati"
              }
              className="font-semibold text-inchiostro underline-offset-2 hover:underline"
            >
              Registrati
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-sm text-caldo-testo">Caricamento…</p>
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}