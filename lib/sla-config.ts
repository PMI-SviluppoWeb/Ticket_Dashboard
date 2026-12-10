import "server-only";
import { db } from "./db";
import {
  CONFIG_SLA_DEFAULT,
  normalizzaConfigSla,
  type ConfigSla,
} from "./sla";

const CHIAVE = "sla_config";

export async function getConfigSla(): Promise<ConfigSla> {
  try {
    const row = await db
      .prepare(`SELECT valore FROM impostazioni WHERE chiave = ?`)
      .get(CHIAVE);
    if (!row?.valore) return CONFIG_SLA_DEFAULT;
    return normalizzaConfigSla(JSON.parse(String(row.valore)));
  } catch {
    return CONFIG_SLA_DEFAULT;
  }
}

export async function salvaConfigSla(cfg: ConfigSla): Promise<ConfigSla> {
  const pulita = normalizzaConfigSla(cfg);
  await db
    .prepare(
      `INSERT INTO impostazioni (chiave, valore, data_aggiornamento)
       VALUES (@chiave, @valore, @ts)
       ON CONFLICT (chiave) DO UPDATE SET valore = @valore, data_aggiornamento = @ts`
    )
    .run({
      chiave: CHIAVE,
      valore: JSON.stringify(pulita),
      ts: new Date().toISOString(),
    });
  return pulita;
}
