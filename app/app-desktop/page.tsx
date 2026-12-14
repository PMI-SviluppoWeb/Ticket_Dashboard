import AppHeader from "@/components/AppHeader";
import PageHeader from "@/components/PageHeader";
import {
  CheckIcon,
  DownloadIcon,
  InfoIcon,
} from "@/components/icons";
import { leggiUltimaReleaseDesktop } from "@/lib/desktop-release";

export const dynamic = "force-dynamic";

function formatData(iso: string): string {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) return iso;
  return new Intl.DateTimeFormat("it-IT", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(data);
}

function formatDimensione(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toLocaleString("it-IT", {
      maximumFractionDigits: 1,
    })} MB`;
  }
  return `${(bytes / 1024).toLocaleString("it-IT", {
    maximumFractionDigits: 0,
  })} KB`;
}

export default async function AppDesktopPage() {
  const release = await leggiUltimaReleaseDesktop();

  return (
    <>
      <AppHeader />

      <main className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
        <PageHeader
          titolo="App desktop"
          sottotitolo="Installer Windows 10/11 x64 per aprire Ticket Dashboard in una finestra dedicata."
        />

        <section className="max-w-3xl rounded-card border border-crema-contorno bg-white p-5 shadow-soft sm:p-6">
          {release.disponibile ? (
            <>
              <div className="flex flex-wrap items-start justify-between gap-5">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-caldo-testo">
                    Ultima release
                  </p>
                  <p className="mt-2 font-display text-4xl font-semibold leading-none tracking-[-0.03em] text-inchiostro">
                    v{release.versione}
                  </p>
                  <p className="mt-2 text-sm text-caldo-testo">
                    {[
                      release.dataRilascio
                        ? `Pubblicata il ${formatData(release.dataRilascio)}`
                        : null,
                      release.dimensione
                        ? formatDimensione(release.dimensione)
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>

                <a
                  href={release.urlDownload}
                  className="inline-flex shrink-0 items-center gap-2 rounded-control bg-inchiostro px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-200 hover:bg-inchiostro-profondo"
                >
                  <DownloadIcon className="h-4 w-4" />
                  Scarica installer
                </a>
              </div>

              <div className="mt-6 grid gap-3 border-t border-crema-contorno pt-5 text-sm leading-relaxed text-inchiostro">
                <p className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-caldo-testo" />
                  Compatibile con Windows 10 e 11 a 64 bit.
                </p>
                <p className="flex items-start gap-2.5">
                  <InfoIcon className="mt-0.5 h-4 w-4 shrink-0 text-caldo-testo" />
                  <span>
                    L&apos;installer non è firmato: se Windows mostra SmartScreen,
                    scegli <strong>Ulteriori informazioni → Esegui comunque</strong>.
                  </span>
                </p>
                <p className="flex items-start gap-2.5">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-caldo-testo" />
                  Dopo la prima installazione l&apos;app controlla e installa da
                  sola le nuove versioni della shell desktop.
                </p>
              </div>
            </>
          ) : (
            <div className="flex items-start gap-3">
              <InfoIcon className="mt-0.5 h-5 w-5 shrink-0 text-caldo-testo" />
              <div>
                <p className="font-semibold text-inchiostro">
                  Nessuna release disponibile
                </p>
                <p className="mt-1 text-sm leading-relaxed text-caldo-testo">
                  Non è ancora stato pubblicato un installer desktop. Ricarica
                  questa pagina dopo il prossimo rilascio.
                </p>
              </div>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
