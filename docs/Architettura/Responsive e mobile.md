---
title: Responsive e mobile
aliases:
  - Responsive e mobile
  - Mobile
tags:
  - architettura/ui
verificato_al_commit: 33890b0
created: 2026-12-23
---

# Responsive e mobile

Regole e accorgimenti per l'uso dell'app da smartphone e tablet. L'impianto
resta desktop-first (rail di icone, griglie a 12 colonne sotto `xl`), ma sotto
i 768px la shell e le schermate principali sono adattate per evitare overflow,
tagli e zoom involontari.

## Regole globali

- **Altezza viewport dinamica**: il layout usa `h-screen h-dvh` (`app/layout.tsx`);
  le pagine pubbliche `min-h-dvh`; i modali `max-h-[92dvh]` su mobile e
  `sm:max-h-[88dvh]`. Evita che la barra URL del browser tagli il fondo.
- **Bottom tab bar e safe-area**: `components/AppShell.tsx` aggiunge
  `padding-bottom` pari a tab bar + `env(safe-area-inset-bottom)`; il menu
  "Altro" (`components/MobileTabBar.tsx`) e il Copilot flottante si alzano
  della stessa safe-area.
- **Input senza zoom iOS**: in `app/globals.css`, sotto i 768px,
  `input, select, textarea { font-size: 16px !important; }`. I campi sotto i
  16px fanno scattare l'auto-zoom di iOS al focus.
- **Testi lunghi**: le bolle e i contenuti preformattati usano
  `break-words` + `[overflow-wrap:anywhere]` per email, URL, log e file.
- **Colonne che non sfondano**: i grid/flex item che contengono testo
  arbitrario hanno `min-w-0`; altrimenti il min-content di una parola lunga
  allarga la traccia e crea scroll orizzontale.

## Dettaglio ticket su mobile

- `components/TicketPage.tsx`: colonna conversazione e rail hanno `min-w-0`,
  griglia `grid-cols-1` fino a `xl`, `overflow-x-hidden` come rete di sicurezza.
- `components/ticket/TicketHeader.tsx`: su < 640px restano in vista solo le
  azioni primarie (Prendi in carico / Rispondi); Assegna, Ignora mittente,
  Chiudi/Riapri, Elimina e Dettagli sistema stanno nel menu `⋯`. Le conferme in
  due passi restano sempre visibili.
- `components/ticket/TicketConversazione.tsx`:
  - bolle `min-w-0 max-w-[88%] break-words`;
  - righe email automatiche che troncano l'oggetto e nascondono la data su
    mobile;
  - composer rapido compatto; "Ingrandisci" apre su mobile un **foglio a
    schermo intero** montato in `createPortal` (dentro la card verrebbe
    ritagliato da `overflow-hidden`/`backdrop-filter`), con corpo scrollabile e
    footer che resta in basso;
  - thread con padding `p-3 sm:p-5`.

## Altre schermate

- Modali condivisi (`components/ui/Modal.tsx`): padding responsive, footer con
  safe-area.
- Popover notifiche (`components/NotificationBell.tsx`): montato in portal sul
  `body` con posizione `fixed` ancorata alla campanella (`z-[110]`), così non
  resta confinato nello stacking context del cockpit/barra e copre qualsiasi
  contenuto; larghezza massima 320px o viewport-16px.
- Inbox (`app/inbox`, `components/InboxDettaglio.tsx`): campi "aggancia ticket"
  a piena larghezza su mobile, dettaglio con padding ridotti.
- Calendario (`components/calendario/VistaSettimanaOraria.tsx`): la griglia
  settimanale scorre orizzontalmente dentro il proprio contenitore; il pannello
  agende è un drawer sotto `lg`.
- Tabelle (`RapportinoDettaglio`, clienti, admin, report, rapportini): sempre
  dentro un contenitore `overflow-x-auto`.
- Altezze massime dei pannelli: usare `dvh` invece di `vh`.

## Checklist di verifica

1. DevTools a 360x640 e 390x844: `document.documentElement.scrollWidth <= innerWidth`
   e `main.scrollWidth <= main.clientWidth`.
2. Dettaglio ticket: bolle con email/URL lunghi leggibili, nessun taglio;
   composer rapido visibile con tastiera aperta; "Ingrandisci" apre il foglio a
   schermo intero e il pulsante di invio resta raggiungibile.
3. Header ticket: solo azioni primarie + menu `⋯`; il menu non esce dallo schermo.
4. Focus su un campo: iOS non deve ingrandire la pagina.
5. Le pagine pubbliche (`/login`, `/registrati`, `/questionario`, `/traccia/...`)
   non hanno scroll orizzontale.

## Limiti noti

- Su Vercel non girano worker IMAP e filesystem persistente per `uploads/`:
  non è un tema responsive, ma va ricordato in fase di deploy.
