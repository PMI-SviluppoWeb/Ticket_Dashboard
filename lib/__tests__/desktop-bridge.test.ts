import assert from "node:assert/strict";
import test from "node:test";
import { notificheDaMostrare, type NotificaDesktop } from "../desktop-bridge";

function notifica(id: string, letta = false): NotificaDesktop {
  return {
    id,
    titolo: `Titolo ${id}`,
    messaggio: `Messaggio ${id}`,
    ticket_id: null,
    letta,
  };
}

test("primo caricamento: nessun toast e tutte le notifiche viste", () => {
  const esito = notificheDaMostrare(null, [notifica("a"), notifica("b", true)]);
  assert.deepEqual(esito.daMostrare, []);
  assert.deepEqual(Array.from(esito.viste).sort(), ["a", "b"]);
});

test("notifica nuova non letta da mostrare", () => {
  const esito = notificheDaMostrare(new Set(["a"]), [notifica("b"), notifica("a")]);
  assert.deepEqual(
    esito.daMostrare.map((n) => n.id),
    ["b"]
  );
  assert.deepEqual(Array.from(esito.viste).sort(), ["a", "b"]);
});

test("notifica gia' vista non viene duplicata", () => {
  const esito = notificheDaMostrare(new Set(["a", "b"]), [notifica("a"), notifica("b")]);
  assert.deepEqual(esito.daMostrare, []);
});

test("notifica nuova ma gia' letta non produce toast", () => {
  const esito = notificheDaMostrare(new Set(["a"]), [notifica("b", true)]);
  assert.deepEqual(esito.daMostrare, []);
  assert.equal(esito.viste.has("b"), true);
});

test("piu' notifiche nuove non lette", () => {
  const esito = notificheDaMostrare(new Set(["a"]), [
    notifica("b"),
    notifica("c"),
    notifica("a"),
  ]);
  assert.deepEqual(
    esito.daMostrare.map((n) => n.id),
    ["b", "c"]
  );
});

test("gli id precedenti restano in memoria", () => {
  const esito = notificheDaMostrare(new Set(["vecchia"]), [notifica("nuova")]);
  assert.deepEqual(Array.from(esito.viste).sort(), ["nuova", "vecchia"]);
});
