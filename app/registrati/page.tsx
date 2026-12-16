"use client";

import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import {
  HeadsetIcon,
  LockClosedIcon,
  MailIcon,
  EyeIcon,
  EyeSlashIcon,
  LoaderIcon,
  UserIcon,
} from "@/components/icons";
import { redirectSicuro } from "@/lib/redirect";

function RegistrazioneForm() {
  const searchParams = useSearchParams();
  const redirectParam = searchParams.get("redirect");
  const redirect = redirectSicuro(redirectParam);

  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confermaPassword, setConfermaPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const loginHref =
    redirect !== "/" ? `/login?redirect=${encodeURIComponent(redirect)}` : "/login";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("La password deve essere di almeno 8 caratteri.");
      return;
    }
    if (password !== confermaPassword) {
      setError("Le password non coincidono.");
      return;
    }

    setLoading(true);

    try {
      const res = await fetch("/api/auth/registrazione", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ nome, email, password }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setError(data.error ?? "Errore durante la registrazione.");
        return;
      }

      // La sessione è già attiva (cookie impostato dalla route): si entra
      // direttamente nella dashboard operatore.
      window.location.href = redirectParam ? redirect : "/";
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
            <h1 className="font-display text-3xl font-semibold tracking-tight text-inchiostro">
              Registrati
            </h1>
            <p className="mt-1.5 text-sm text-caldo-testo">
              Crea il tuo account operatore per accedere alla piattaforma.
            </p>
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
              <label htmlFor="nome" className="mb-1.5 block text-sm font-medium text-inchiostro">
                Nome e cognome
              </label>
              <div className="relative">
                <UserIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-caldo-testo" />
                <input
                  id="nome"
                  type="text"
                  autoComplete="name"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  required
                  minLength={2}
                  maxLength={100}
                  className="w-full rounded-control border border-crema-contorno bg-white py-2.5 pl-10 pr-3 text-inchiostro transition-colors duration-200 placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  placeholder="Mario Rossi"
                />
              </div>
            </div>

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
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  maxLength={500}
                  className="w-full rounded-control border border-crema-contorno bg-white py-2.5 pl-10 pr-12 text-inchiostro transition-colors duration-200 placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  placeholder="Minimo 8 caratteri"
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

            <div>
              <label
                htmlFor="conferma-password"
                className="mb-1.5 block text-sm font-medium text-inchiostro"
              >
                Conferma password
              </label>
              <div className="relative">
                <LockClosedIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-caldo-testo" />
                <input
                  id="conferma-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confermaPassword}
                  onChange={(e) => setConfermaPassword(e.target.value)}
                  required
                  minLength={8}
                  maxLength={500}
                  className="w-full rounded-control border border-crema-contorno bg-white py-2.5 pl-10 pr-3 text-inchiostro transition-colors duration-200 placeholder:text-caldo-testo focus:border-inchiostro focus:outline-none focus:ring-1 focus:ring-inchiostro"
                  placeholder="Ripeti la password"
                />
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
                  Registrazione in corso...
                </>
              ) : (
                "Crea account"
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-xs text-caldo-testo">
            Hai già un account?{" "}
            <a
              href={loginHref}
              className="font-semibold text-inchiostro underline-offset-2 hover:underline"
            >
              Accedi
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}

export default function RegistrazionePage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <p className="text-sm text-caldo-testo">Caricamento…</p>
        </div>
      }
    >
      <RegistrazioneForm />
    </Suspense>
  );
}
