import Link from "next/link";
import { ArrowRightIcon, MailIcon } from "@/components/icons";

// Bottoni email della dashboard: la lista completa e la coda da verificare.
// Il conteggio arriva dal payload della dashboard (rispetta le caselle
// assegnate all'operatore), quindi non serve un polling separato.
export default function EmailAzioni({ count }: { count: number }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Link
        href="/inbox"
        className="inline-flex items-center gap-1.5 rounded-full border border-crema-contorno bg-white px-3 py-1.5 text-[11px] font-semibold text-inchiostro transition hover:bg-crema-scuro"
      >
        <MailIcon className="h-3.5 w-3.5" />
        Posta in arrivo
        <ArrowRightIcon className="h-3 w-3" />
      </Link>
      <Link
        href="/inbox?stato=da_verificare"
        className="inline-flex items-center gap-1.5 rounded-full border border-stato-attesa-bordo bg-stato-attesa-bg px-3 py-1.5 text-[11px] font-semibold text-stato-attesa-testo transition hover:bg-stato-attesa-bg/70"
      >
        <MailIcon className="h-3.5 w-3.5" />
        Da verificare
        {count > 0 && (
          <span className="tabular rounded-full bg-stato-attesa-testo px-1.5 py-0.5 text-[10px] font-bold leading-none text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </Link>
    </div>
  );
}
