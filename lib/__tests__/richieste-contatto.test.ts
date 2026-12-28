import assert from "node:assert/strict";
import test from "node:test";
import {
  eTicketGenericoLegacy,
  statoRichiestaContattoValido,
  telefonoHref,
} from "../richieste-contatto-core";

const generico = {
  canale: "telefono",
  cliente: "Generico",
  contatto: "Generico",
  modulo_software: "Generico",
  sommario_problema: "Generico",
  descrizione_dettagliata: "Generico",
};

test("riconosce il ticket del fallback Retell con tutti i campi Generico", () => {
  assert.equal(eTicketGenericoLegacy(generico), true);
  assert.equal(
    eTicketGenericoLegacy({ ...generico, cliente: " Generico ", canale: "TELEFONO" }),
    true
  );
});

test("non riconosce come generico un ticket reale con modulo Generico", () => {
  assert.equal(
    eTicketGenericoLegacy({
      ...generico,
      cliente: "Mario Rossi",
      sommario_problema: "Non riesco ad accedere",
    }),
    false
  );
  assert.equal(eTicketGenericoLegacy({ ...generico, canale: "email" }), false);
});

test("telefonoHref costruisce un link tel valido o null", () => {
  assert.equal(telefonoHref("+39 333 123 4567"), "tel:+393331234567");
  assert.equal(telefonoHref("3331234567"), "tel:3331234567");
  assert.equal(telefonoHref(""), null);
  assert.equal(telefonoHref(null), null);
  assert.equal(telefonoHref("n/d"), null);
});

test("valida solo gli stati ammessi delle richieste di contatto", () => {
  assert.equal(statoRichiestaContattoValido("DA_GESTIRE"), true);
  assert.equal(statoRichiestaContattoValido("GESTITA"), true);
  assert.equal(statoRichiestaContattoValido("CHIUSA"), false);
  assert.equal(statoRichiestaContattoValido(null), false);
});
