"use client";

export interface AllegatoCaricato {
  id: string;
  entita_tipo: string;
  entita_id: string;
  nome_originale: string;
  dimensione: number;
  tipo_mime: string;
  data_creazione: string;
}

export function formattaDimensioneAllegato(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function allegatoImmagine(mime: string): boolean {
  return mime.startsWith("image/");
}

const EST_DA_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
};

function normalizzaFile(file: File): File {
  if (file.name && /\.[a-z0-9]+$/i.test(file.name)) return file;
  const ext = EST_DA_MIME[file.type] ?? "png";
  return new File([file], `incolla-${Date.now()}.${ext}`, {
    type: file.type || "image/png",
  });
}

export function fileDaClipboard(
  data: DataTransfer | null,
  soloImmagini = false
): File[] {
  if (!data) return [];
  const out: File[] = [];
  for (const item of Array.from(data.items ?? [])) {
    if (item.kind !== "file") continue;
    if (soloImmagini && !item.type.startsWith("image/")) continue;
    const file = item.getAsFile();
    if (file) out.push(normalizzaFile(file));
  }
  if (out.length === 0 && !soloImmagini) {
    for (const file of Array.from(data.files ?? [])) out.push(normalizzaFile(file));
  }
  return out;
}

export async function caricaAllegato(
  file: File,
  opts?: { entitaTipo?: "progetto" | "attivita"; entitaId?: string }
): Promise<AllegatoCaricato> {
  const fd = new FormData();
  fd.append("file", normalizzaFile(file));
  if (opts?.entitaTipo) fd.append("entitaTipo", opts.entitaTipo);
  if (opts?.entitaTipo && opts.entitaId) fd.append("entitaId", opts.entitaId);
  const res = await fetch("/api/allegati", { method: "POST", body: fd });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error ?? "Errore di caricamento.");
  }
  return data as AllegatoCaricato;
}

export async function eliminaAllegato(id: string): Promise<void> {
  const res = await fetch(`/api/allegati/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error ?? "Errore di eliminazione.");
  }
}
