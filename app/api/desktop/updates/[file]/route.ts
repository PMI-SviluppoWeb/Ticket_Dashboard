import { NextResponse } from "next/server";
import { createReadStream } from "fs";
import { stat } from "fs/promises";
import { basename, join } from "path";
import { Readable } from "stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Feed di aggiornamento del client desktop, servito dall'app stessa.
// I file stanno in `desktop-updates/` (volume Docker): il job di rilascio li
// copia lì e questa route li espone a electron-updater.
const CARTELLA = join(process.cwd(), "desktop-updates");

// Whitelist rigida: solo il manifest e l'installer NSIS (con blockmap).
// Niente sottocartelle, niente path traversal.
const FILE_AMMESSO =
  /^(latest\.yml|Ticket-Dashboard-Setup-[A-Za-z0-9._-]+\.exe(?:\.blockmap)?)$/;

export async function GET(
  _request: Request,
  { params }: { params: { file: string } }
) {
  const file = params.file;
  if (!FILE_AMMESSO.test(file) || file !== basename(file)) {
    return NextResponse.json({ error: "File non trovato." }, { status: 404 });
  }

  const filePath = join(CARTELLA, file);
  try {
    const info = await stat(filePath);
    if (!info.isFile()) {
      return NextResponse.json({ error: "File non trovato." }, { status: 404 });
    }

    const isManifest = file === "latest.yml";
    const stream = Readable.toWeb(
      createReadStream(filePath)
    ) as unknown as ReadableStream;

    const headers: Record<string, string> = {
      "Content-Type": isManifest
        ? "text/yaml; charset=utf-8"
        : "application/octet-stream",
      "Content-Length": String(info.size),
      // Il manifest cambia a ogni rilascio: mai in cache. L'installer ha un
      // nome versionato, quindi può essere cachato a lungo.
      "Cache-Control": isManifest
        ? "no-store"
        : "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    };
    if (!isManifest) {
      headers["Content-Disposition"] = `attachment; filename="${file}"`;
    }

    return new Response(stream, { headers });
  } catch {
    return NextResponse.json({ error: "File non trovato." }, { status: 404 });
  }
}
