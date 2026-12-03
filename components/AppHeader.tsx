import type { ReactNode } from "react";
import NotificationBell from "@/components/NotificationBell";
import CronometroHeader from "@/components/CronometroHeader";
import { CalendarIcon } from "@/components/icons";

interface AppHeaderProps {
  // Contenuto dentro la barra nera: di norma la ricerca della pagina, legata
  // al suo stato.
  children?: ReactNode;
  // Azioni specifiche della pagina. Stanno FUORI dalla barra, sul canvas, come
  // la campanella: i bottoni delle pagine sono disegnati per fondo chiaro.
  azioni?: ReactNode;
  // Bersaglio proposto dal cronometro quando la pagina ne ha uno ovvio (una
  // task aperta, un progetto). Puo' stare anche fuori dalla barra: e' un
  // suggerimento, non un vincolo.
  bersaglioTimer?: { attivita_id?: string; ticket_id?: string; etichetta: string } | null;
}

function saluto(ora: number) {
  if (ora < 13) return "Buongiorno";
  if (ora < 18) return "Buon pomeriggio";
  return "Buonasera";
}

// Barra superiore dell'applicazione — un solo shell per tutte le pagine.
//
// Pillola nera flottante (reference: public/projects.png) con saluto e data;
// azioni e campanella restano a destra sul canvas. Saluto e data dipendono
// dall'orologio del client mentre il server gira in UTC: da qui il
// `suppressHydrationWarning`, che evita l'avviso senza rendere la barra
// client-only.
export default function AppHeader({ children, azioni, bersaglioTimer = null }: AppHeaderProps) {
  const ora = new Date();
  const data = ora.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "long" });

  return (
    <header className="flex flex-col gap-2 px-4 pb-2 pt-4 md:flex-row md:items-center md:gap-3 md:px-6 md:pt-5">
      <div className="flex min-h-[52px] w-full min-w-0 items-center gap-3 rounded-[1.5rem] bg-inchiostro/95 py-1.5 pl-5 pr-1.5 text-white shadow-glass ring-1 ring-white/10 backdrop-blur-xl md:min-h-[56px] md:flex-1 md:pl-6">
        <span className="shrink-0 font-display text-base font-medium tracking-tight md:text-lg" suppressHydrationWarning>
          {saluto(ora.getHours())}
        </span>
        <span
          className="hidden shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-medium capitalize text-white/80 sm:flex"
          suppressHydrationWarning
        >
          <CalendarIcon className="h-3.5 w-3.5" />
          {data}
        </span>
        {children && <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>}
        {/* Il cronometro sta DENTRO la barra: e' informazione di stato, come
            l'orologio, e deve seguire la pagina senza spostarsi. Sullo sfondo
            nero usa il tema scuro (pillola lime quando corre). */}
        <CronometroHeader tema="scuro" bersaglio={bersaglioTimer} />
        {/* Punto di stato, senza `animate-ping`: un'animazione che gira per
            sempre su ogni pagina consuma compositing per un segnale che non
            cambia mai. Il puntino fermo dice la stessa cosa. */}
        <span className="ml-auto mr-3 flex shrink-0 items-center gap-2 text-xs text-white/60">
          <span className="h-2 w-2 rounded-full bg-lime" aria-hidden="true" />
          <span className="hidden lg:inline">Sincronizzato</span>
        </span>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 md:w-auto md:shrink-0 md:flex-nowrap">
        {azioni}
        <NotificationBell />
      </div>
    </header>
  );
}
