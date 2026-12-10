import assert from "node:assert/strict";
import { test } from "node:test";
import {
  flagVero,
  isClienteCf,
  isFornitoreSoloCf,
} from "../sync/filtri";

test("flagVero riconosce boolean, numeri e stringhe", () => {
  assert.equal(flagVero(true), true);
  assert.equal(flagVero(1), true);
  assert.equal(flagVero("1"), true);
  assert.equal(flagVero("true"), true);
  assert.equal(flagVero("S"), true);
  assert.equal(flagVero("si"), true);
  assert.equal(flagVero(false), false);
  assert.equal(flagVero(0), false);
  assert.equal(flagVero("0"), false);
  assert.equal(flagVero("false"), false);
  assert.equal(flagVero(null), false);
  assert.equal(flagVero(undefined), false);
});

test("solo il cliente viene importato", () => {
  assert.equal(isClienteCf({ cliente: true, fornitore: false }), true);
  assert.equal(isClienteCf({ cliente: false, fornitore: true }), false);
  assert.equal(isClienteCf({ cliente: false, fornitore: false }), false);
});

test("il fornitore puro viene escluso, il cliente che è anche fornitore resta cliente", () => {
  assert.equal(isFornitoreSoloCf({ cliente: false, fornitore: true }), true);
  assert.equal(isFornitoreSoloCf({ cliente: true, fornitore: true }), false);
  assert.equal(isFornitoreSoloCf({ cliente: true, fornitore: false }), false);
});
