# Test

[Indice della guida](README.md)

Solo il server ha una suite di test (`server/test/`), runner [Vitest](https://vitest.dev/).

```bash
cd server
npm run test          # esegue la suite una volta (usato anche in CI)
npm run test:watch    # modalità watch, per lo sviluppo
npm run typecheck:test # type-check di src/ + test/ insieme (tsc -p tsconfig.test.json)
```

## Requisito: Docker

I test API (`server/test/api/`) avviano un vero container MongoDB via
[Testcontainers](https://node.testcontainers.org/) (`@testcontainers/mongodb`),
configurato come replica set a singolo nodo — necessario perché le route di
approvazione (`approve-change`, `reject-change`, `PUT /:id` su un esercizio
`APPROVED`) usano transazioni Mongo, che un `mongod` standalone non supporta.
**Serve Docker installato e in esecuzione.** Senza Docker, `npm run test`
fallisce all'avvio (il container non parte) — i test API non girano in un
ambiente senza Docker, inclusa questa entry se stai leggendo da una macchina
senza Docker Desktop. In compenso, funzionano identici sia in locale (una
volta installato Docker) sia in CI (GitHub Actions `ubuntu-latest` ha Docker
di default, nessun setup aggiuntivo richiesto).

I test unitari (`server/test/unit/`) non toccano il DB e girano sempre, anche
senza Docker.

## Struttura

```
server/test/
├── globalSetup.ts       # UN SOLO container Mongo per l'intera run (Vitest globalSetup)
├── helpers/
│   ├── db.ts             # connette mongoose a un DB dedicato per file di test, pulizia tra i test
│   ├── fixtures.ts        # createExercise()
│   └── authClient.ts      # loginAs(app, overrides) — vero login via GET /api/auth/wp-callback (JWT firmato con K9_JWT_SECRET)
├── unit/                  # requireAuth, requireDbReady, buildMongoFilter, computeDiff, traduzione GridFilterModel
└── api/                   # supertest contro createApp() — liste/paginazione/filtri, create+409, approve/reject, PUT+transazioni, storico modifiche, audit, auth
```

Un solo container Mongo per l'intera suite (avviato una volta in
`globalSetup.ts`), ma ogni **file** di test si connette a un database Mongo
dedicato (nome random) sullo stesso container: isolamento tra file senza
pagare il costo di avviare un container per file. `createApp()` (in
`server/src/app.ts`) è la stessa factory usata da `index.ts` in produzione,
parametrizzata sul `mongoUri` — i test non duplicano la configurazione
dell'app, la riusano con un database diverso.

## CI

`build-deploy.yml` esegue `test-server` prima di `build-server`, solo se lo
scope server è cambiato in quella run (`has_server`). Un test fallito blocca
`build-server` (e quindi il deploy) — non degrada silenziosamente a
riutilizzare l'immagine precedente: vedi il commento su `resolve-server-image`
nel workflow per il motivo (senza quel controllo esplicito, "build-server
skipped per test fallito" sarebbe indistinguibile da "build-server skipped
perché nessun codice è cambiato").

