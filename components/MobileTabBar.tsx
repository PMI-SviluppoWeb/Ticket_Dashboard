"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { resetOperatore, useOperatore } from "@/lib/operatore-client";
import { prefetchApi, svuotaCache } from "@/lib/api-cache";
import { areeVisibili, areaAttiva, type NavArea } from "@/lib/nav";
import { DownloadIcon, HelpCircleIcon, LayersIcon, LogOutIcon } from "@/components/icons";
import { useNotifiche } from "@/components/NotificheProvider";

// Sotto i 768px la sidebar (hidden md:flex) non esiste: senza questa barra la
// navigazione era solo a link sparsi. Massimo 4 voci principali + "Altro" per
// il resto, cosi' ogni voce resta toccabile col pollice.
const N_PRINCIPALI = 4;

export default function MobileTabBar() {
  const pathname = usePathname();
  const { operatore } = useOperatore();
  const { count: notificheNonLette, nuoviTicket } = useNotifiche();
  const isAdmin = operatore?.ruolo === "admin";
  const [altroAperto, setAltroAperto] = useState(false);

  const tutti = areeVisibili(isAdmin);
  const primari = tutti.slice(0, N_PRINCIPALI);
  const extra = tutti.slice(N_PRINCIPALI);
  const attiva = areaAttiva(tutti, pathname);
  const extraAttivo = extra.some((area) => area.id === attiva?.id);

  // La pagina di login non ha una navigazione da mostrare.
  if (pathname === "/login") return null;

  const riscalda = (area: NavArea) => {
    for (const url of area.calda ?? []) prefetchApi(url);
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      resetOperatore();
      svuotaCache();
      window.location.href = "/login";
    } catch {
      // Ignore
    }
  };

  const voce = (area: NavArea) => {
    const active = area.id === attiva?.id;
    const Icona = area.icon;
    const badge =
      area.id === "dashboard"
        ? nuoviTicket
        : area.id === "notifiche"
          ? notificheNonLette
          : 0;
    return (
      <Link
        key={area.id}
        href={area.href}
        aria-current={active ? "true" : undefined}
        onMouseEnter={() => riscalda(area)}
        onClick={() => setAltroAperto(false)}
        className={`flex flex-1 flex-col items-center gap-0.5 rounded-control py-1.5 transition-colors duration-200 ${
          active ? "bg-inchiostro text-lime" : "text-caldo-testo hover:text-inchiostro"
        }`}
      >
        <span className="relative">
          <Icona className="h-5 w-5" />
          {badge > 0 && (
            <span className="absolute -right-2 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-pericolo px-1 text-[9px] font-bold leading-none text-white ring-2 ring-white">
              {badge > 99 ? "99+" : badge}
            </span>
          )}
        </span>
        <span className="max-w-full truncate px-1 text-[10px] font-semibold">{area.label}</span>
      </Link>
    );
  };

  return (
    <>
      {altroAperto && (
        <div className="fixed inset-0 z-40 bg-inchiostro/40 md:hidden" onClick={() => setAltroAperto(false)}>
          <div
            role="menu"
            aria-label="Altre voci"
            className="absolute inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] max-h-[70dvh] overflow-y-auto overscroll-contain rounded-card border border-crema-contorno bg-white p-2 shadow-soft"
            onClick={(e) => e.stopPropagation()}
          >
            {extra.map((area) => {
              const Icona = area.icon;
              return (
                <Link
                  key={area.id}
                  href={area.href}
                  onClick={() => setAltroAperto(false)}
                  className="flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium text-inchiostro transition-colors duration-200 hover:bg-crema-scuro"
                >
                  <Icona className="h-4 w-4 text-caldo-testo" />
                  {area.label}
                </Link>
              );
            })}
            <Link
              href="/app-desktop"
              onClick={() => setAltroAperto(false)}
              className="flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium text-inchiostro transition-colors duration-200 hover:bg-crema-scuro"
            >
              <DownloadIcon className="h-4 w-4 text-caldo-testo" />
              App desktop
            </Link>
            <Link
              href="/knowledge"
              onClick={() => setAltroAperto(false)}
              className="flex items-center gap-3 rounded-control px-3 py-2.5 text-sm font-medium text-inchiostro transition-colors duration-200 hover:bg-crema-scuro"
            >
              <HelpCircleIcon className="h-4 w-4 text-caldo-testo" />
              Help Center
            </Link>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center gap-3 rounded-control px-3 py-2.5 text-left text-sm font-medium text-pericolo transition-colors duration-200 hover:bg-pericolo/10"
            >
              <LogOutIcon className="h-4 w-4" />
              Esci
            </button>
          </div>
        </div>
      )}

      <nav
        aria-label="Navigazione mobile"
        className="fixed inset-x-0 bottom-0 z-50 flex items-stretch gap-1 border-t border-crema-contorno bg-white px-2 pb-[env(safe-area-inset-bottom)] pt-1.5 shadow-soft print:hidden md:hidden"
      >
        {primari.map(voce)}
        <button
          type="button"
          onClick={() => setAltroAperto((v) => !v)}
          aria-expanded={altroAperto}
          aria-haspopup="menu"
          className={`flex flex-1 flex-col items-center gap-0.5 rounded-control py-1.5 transition-colors duration-200 ${
            extraAttivo || altroAperto
              ? "bg-inchiostro text-lime"
              : "text-caldo-testo hover:text-inchiostro"
          }`}
        >
          <LayersIcon className="h-5 w-5" />
          <span className="text-[10px] font-semibold">Altro</span>
        </button>
      </nav>
    </>
  );
}
