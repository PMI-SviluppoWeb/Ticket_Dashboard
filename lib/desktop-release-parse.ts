export interface MetadatiReleaseDesktop {
  versione: string;
  nomeFile: string;
  dataRilascio?: string;
}

export const FILE_INSTALLER_DESKTOP =
  /^Ticket-Dashboard-Setup-[A-Za-z0-9._-]+\.exe$/;

function campo(testo: string, nome: string): string | undefined {
  const match = testo.match(new RegExp(`^${nome}:\\s*(.+)$`, "m"));
  return match?.[1]?.trim().replace(/^['"]|['"]$/g, "") || undefined;
}

// Legge il manifest generato da electron-builder senza dipendere da un parser
// YAML: i campi che servono sono di primo livello e le url stanno in `files`.
export function analizzaLatestYml(testo: string): MetadatiReleaseDesktop | null {
  const versione = campo(testo, "version");
  if (!versione) return null;

  const urls: string[] = [];
  const rigaUrl = /^\s*-\s*url:\s*(.+)$/gm;
  let match: RegExpExecArray | null;
  while ((match = rigaUrl.exec(testo)) !== null) {
    urls.push(match[1].trim().replace(/^['"]|['"]$/g, ""));
  }
  const candidati = [campo(testo, "path"), ...urls];
  const nomeFile = candidati.find(
    (nome): nome is string =>
      !!nome && FILE_INSTALLER_DESKTOP.test(nome)
  );
  if (!nomeFile) return null;

  return {
    versione,
    nomeFile,
    dataRilascio: campo(testo, "releaseDate"),
  };
}
