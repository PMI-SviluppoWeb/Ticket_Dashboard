import "server-only";
import { readFile, stat } from "fs/promises";
import { join } from "path";
import {
  analizzaLatestYml,
  type MetadatiReleaseDesktop,
} from "@/lib/desktop-release-parse";

const CARTELLA = join(process.cwd(), "desktop-updates");

export interface ReleaseDesktop extends Partial<MetadatiReleaseDesktop> {
  disponibile: boolean;
  dimensione?: number;
  urlDownload?: string;
}

// Stessa cartella servita da /api/desktop/updates/[file]: qui leggiamo il
// manifest per mostrare nell'app versione, data, peso e link dell'installer.
export async function leggiUltimaReleaseDesktop(): Promise<ReleaseDesktop> {
  try {
    const testo = await readFile(join(CARTELLA, "latest.yml"), "utf8");
    const meta = analizzaLatestYml(testo);
    if (!meta) return { disponibile: false };

    const info = await stat(join(CARTELLA, meta.nomeFile));
    if (!info.isFile()) return { disponibile: false };

    return {
      disponibile: true,
      ...meta,
      dataRilascio: meta.dataRilascio ?? info.mtime.toISOString(),
      dimensione: info.size,
      urlDownload: `/api/desktop/updates/${encodeURIComponent(meta.nomeFile)}`,
    };
  } catch {
    return { disponibile: false };
  }
}
