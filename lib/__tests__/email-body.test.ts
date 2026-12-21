import test from "node:test";
import assert from "node:assert/strict";
import {
  analizzaCorpoEmail,
  estraiCorpoEmailLog,
  htmlToPlainText,
} from "../email-body";

test("htmlToPlainText preserva paragrafi e a capo ed esegue l'escape delle entità", () => {
  const testo = htmlToPlainText(
    "<style>p{color:red}</style><p>Prima riga &amp; <strong>grassetto</strong></p><p>Seconda<br>riga</p>"
  );
  assert.equal(testo, "Prima riga & grassetto\nSeconda\nriga");
});

test("analizzaCorpoEmail rimuove la citazione Gmail italiana", () => {
  const risultato = analizzaCorpoEmail(
    "Buongiorno, il problema persiste.\n\nIl giorno 12 dic 2025, alle ore 10:00, Mario Rossi <mario@example.com> ha scritto:\n> messaggio precedente\n> altra riga"
  );
  assert.equal(risultato.testo, "Buongiorno, il problema persiste.");
  assert.equal(risultato.haCitazioni, true);
  assert.match(risultato.citato ?? "", /Il giorno 12 dic 2025/);
  assert.match(risultato.citato ?? "", /> messaggio precedente/);
});

test("analizzaCorpoEmail rimuove la citazione inglese Gmail", () => {
  const risultato = analizzaCorpoEmail(
    "Thanks, I will check.\n\nOn Mon, 12 Dec 2025 at 10:00, Support <support@example.com> wrote:\n> previous text"
  );
  assert.equal(risultato.testo, "Thanks, I will check.");
  assert.equal(risultato.haCitazioni, true);
});

test("analizzaCorpoEmail riconosce le intestazioni Outlook", () => {
  const risultato = analizzaCorpoEmail(
    "Confermo la ricezione.\n\nDa: Mario Rossi <mario@example.com>\nInviato: lunedì 12 dicembre 2025 10:00\nA: Supporto <support@example.com>\nOggetto: Re: Ticket\n\nTesto precedente"
  );
  assert.equal(risultato.testo, "Confermo la ricezione.");
  assert.equal(risultato.haCitazioni, true);
  assert.match(risultato.citato ?? "", /^Da: Mario Rossi/);
});

test("analizzaCorpoEmail separa l'inoltro", () => {
  const risultato = analizzaCorpoEmail(
    "Ti inoltro la segnalazione del collega.\n\n---------- Forwarded message ---------\nDa: Collega <collega@example.com>\nOggetto: Errore\n\nNon riesco ad aprire Arca."
  );
  assert.equal(risultato.testo, "Ti inoltro la segnalazione del collega.");
  assert.equal(risultato.haCitazioni, true);
  assert.match(risultato.citato ?? "", /Non riesco ad aprire Arca/);
});

test("analizzaCorpoEmail rimuove le righe citate con >", () => {
  const risultato = analizzaCorpoEmail("Risposta nuova\n> testo vecchio\n> altro");
  assert.equal(risultato.testo, "Risposta nuova");
  assert.equal(risultato.haCitazioni, true);
});

test("analizzaCorpoEmail lascia intatto un messaggio senza citazioni", () => {
  const risultato = analizzaCorpoEmail("Ciao, potete controllare il magazzino?\nGrazie");
  assert.equal(risultato.testo, "Ciao, potete controllare il magazzino?\nGrazie");
  assert.equal(risultato.haCitazioni, false);
  assert.equal(risultato.citato, null);
});

test("estraiCorpoEmailLog usa corpo_testo quando disponibile", () => {
  const risultato = estraiCorpoEmailLog({
    tipo: "manuale",
    corpo: "<p>template</p>",
    corpo_testo: "Messaggio scritto dall'operatore\ncon due righe",
  });
  assert.equal(risultato.testo, "Messaggio scritto dall'operatore\ncon due righe");
  assert.equal(risultato.haCitazioni, false);
});

test("estraiCorpoEmailLog isola il messaggio dal template storico con pre-wrap", () => {
  const html = `
    <div style="padding:24px;max-width:600px">
      <h2>Oggetto</h2>
      <p>Gentile Cliente,</p>
      <div style="margin:0 0 16px;font-size:14px;line-height:1.6;white-space:pre-wrap">Buongiorno,<br>abbiamo risolto il problema.</div>
      <div>Segui l'avanzamento del ticket</div>
    </div>`;
  const risultato = estraiCorpoEmailLog({ tipo: "manuale", corpo: html });
  assert.equal(risultato.testo, "Buongiorno,\nabbiamo risolto il problema.");
});

test("estraiCorpoEmailLog preferisce il marker data-email-body", () => {
  const html = `
    <div>Support Desk</div>
    <div data-email-body="true">Testo <strong>pulito</strong></div>
    <div>Questa email e' stata inviata automaticamente dal sistema Support Desk.</div>`;
  const risultato = estraiCorpoEmailLog({ tipo: "nuova_nota", corpo: html });
  assert.equal(risultato.testo, "Testo pulito");
});

test("estraiCorpoEmailLog ripulisce il boilerplate come fallback", () => {
  const html = `
    <div>Support Desk</div>
    <div>Gestione Ticket</div>
    <p>Gentile Cliente,</p>
    <p>Il tuo ticket e' stato ricevuto.</p>
    <div>Segui l'avanzamento del ticket</div>
    <div>Questa email e' stata inviata automaticamente dal sistema Support Desk.</div>`;
  const risultato = estraiCorpoEmailLog({ tipo: "nuovo_ticket", corpo: html });
  assert.equal(risultato.testo, "Gentile Cliente,\n\nIl tuo ticket e' stato ricevuto.");
});
