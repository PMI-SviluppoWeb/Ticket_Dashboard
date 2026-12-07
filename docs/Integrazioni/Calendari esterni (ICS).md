---
title: Calendari esterni (ICS)
aliases:
  - Integrazione calendari esterni
  - Feed ICS
  - iCal
tags:
  - integrazione
  - calendario
verificato_al_commit: e9a865b
created: 2026-12-01
---

# Calendari esterni (ICS)

Integrazione **provider-agnostica** per far confluire nell'app i calendari di
tutti (commerciale, operatori) senza legarsi subito a un singolo provider.

## Perché il feed ICS

Il team usa un mix di account/calendari e la provenienza non è ancora censita
con certezza. Il feed iCal è il denominatore comune:

| Provider | Come ottenere l'URL iCal |
| --- | --- |
| Google Calendar | Impostazioni del calendario → *Indirizzo segreto in formato iCal* |
| Outlook / Microsoft 365 | Condivisione/pubblicazione del calendario come iCal |
| Apple Calendar | Condivisione pubblica del calendario |
| Altri | Qualsiasi URL che restituisca `BEGIN:VCALENDAR` |

Vantaggi: nessun consenso per-operatore, nessuna condivisione con un service
account, funziona anche con account personali. Limite: è **solo lettura** e a
polling (non push).

## Sicurezza

- L'URL iCal segreto **è una credenziale**: dà accesso in lettura a tutto il
  calendario.
- Viene salvato in `calendari_sorgente.feed_url_cifrato` con AES-256-GCM
  (`lib/cifratura.ts`), usando `ENCRYPTION_KEY`.
- Non viene **mai** restituito dalle API: la UI conosce solo `ha_feed`.
- La configurazione è riservata agli **admin**.

## Evoluzione

Lo stesso modello a "sorgenti" ospita anche Google:

- **fatto** — `google_service_account` con condivisione o domain-wide delegation
  (Workspace);
- **fatto** — `google_oauth` per-operatore (account personali, scope Calendar);
- **fatto** — `direzione = bidirezionale` (Fase 3): modifica/eliminazione degli
  eventi dall'app, propagate a Google.

Vedi [[Integrazioni/Google Calendar API (import)|Google Calendar API (import)]] per
le modalità Google. I feed ICS restano sempre in sola lettura.

Vedi [[Flussi/Import calendari|Import calendari]] per il flusso tecnico.

## Collegamenti

- [[Flussi/Import calendari|Import calendari]]
- [[Aree/Calendario|Calendario]]
- [[Architettura/Sicurezza e segreti|Sicurezza e segreti]]
- [[Riferimenti/Variabili ambiente|Variabili ambiente]]
