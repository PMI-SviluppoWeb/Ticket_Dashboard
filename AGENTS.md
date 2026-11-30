# Istruzioni per gli agenti

## Documentazione Obsidian (obbligatoria)

Il progetto documenta Obsidian in `docs/` (vault agganciato a
`Documents\Obsidian Vault\Ticket Dashboard`).

Ogni volta che si scopre, applica o modifica qualcosa che va ricordato — una
procedura operativa, una configurazione, un'integrazione, un flusso, una scelta
architetturale — **crea o aggiorna subito la nota corrispondente** in `docs/`,
non rimandare a dopo.

Regole:

1. Scegli la cartella: `Operatività/`, `Integrazioni/`, `Flussi/`, `Aree/`,
   `Architettura/`.
2. Aggiungi il frontmatter con `verificato_al_commit: <git rev-parse --short HEAD>`.
3. Linka la nota da `docs/Ticket Dashboard.md` e/o dalla nota di area/flusso
   pertinente.
4. Esegui `npm run docs:stato` e correggi eventuali link rotti.
5. Non scrivere mai segreti (password, token, chiavi) nelle note.
6. Se cambiano codice o variabili d'ambiente, aggiorna anche le note di area,
   `Riferimenti/Variabili ambiente` e `Stato documentazione` con
   `npm run docs`.

Esempio già disponibile: `docs/Operatività/Proxmox e container.md`.
