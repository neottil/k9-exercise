# Versioning e tag Git

[Indice della guida](README.md)

Client e server sono due **scope indipendenti**, ognuno con i propri manifest k8s
colocati nella propria cartella (`client/k8s/`, `server/k8s/`) e il proprio ciclo
di tag Git. Il versioning è disaccoppiato dal build: `build-deploy.yml` crea solo
tag **effimeri** di data. Assegnare la versione **reale** (semver) e farla girare
in produzione sono **due passaggi manuali separati** — `tag.yml` (assegna la
versione) e `promote.yml` (la deploya) — vedi sotto.

## Tag effimeri `<scope>-<branch>-<data>`

Ad ogni push su `main`, `feature/*` o `fix/*`, per ciascuno scope (`client`,
`server`) che ha subito modifiche, `build-deploy.yml` crea **sempre un tag
nuovo** `<scope>-<branch-slug>-<data>` (es. `client-main-20260703_2130`, o
`client-feature-40-anteprima-20260703_2130` per un push su
`feature/40-anteprima`) sul commit appena deployato con successo in staging —
mai uno spostato. Questo tag serve a due scopi:
- **baseline per il diff** della prossima run su quel branch (cosa è cambiato da
  allora sotto `<scope>/`)
- **riferimento** che `tag.yml` userà per sapere cosa promuovere

Stesso nome del tag Docker pushato su GHCR (`k9-client:main-20260703_2130`) — nessun
`run_id` o artifact da tenere sincronizzato, il nome del tag Git *è* il tag Docker.

- Se il codice dello scope è cambiato → build nuovo + tag Git nuovo.
- Se è cambiato **solo** `<scope>/k8s/` (manifest, non codice) → nessun rebuild
  (l'immagine resta quella già esistente), ma il tag Git è comunque **nuovo**: ogni
  deploy, anche solo-manifest, lascia una propria voce nello storico invece di
  sparire dentro il tag della run precedente. Il tag effimero è basato su
  data/ora quindi è comunque univoco, senza bisogno di bump di versione per
  questo — il bump serve solo più avanti, quando si vuole **promuovere** quel
  commit (vedi sotto).
- Se nessuno dei due → il job di deploy di quello scope non gira affatto, il
  Deployment k8s resta esattamente com'era.

Poiché ogni deploy crea un tag nuovo, i tag `<scope>-main-*` si accumulano nel
tempo: la pulizia è compito di `cleanup-build-tags.yml` (triggerato da `tag.yml`
dopo ogni promozione, o lanciabile a mano), che mantiene solo il più recente per
scope/branch.

## Assegnare la versione reale (`tag.yml`, manuale — SOLO versioning)

Quando si decide di rilasciare, si lancia manualmente il workflow **Tag**. Per
ciascuno scope: trova l'ultimo tag `<scope>-main-*`, e se il suo commit non è
già coperto da un tag `<scope>-vX.Y.Z`, legge la versione da
`<scope>/package.json` **a quel commit** (bump manuale del `package.json` prima
di lanciare Tag), crea il tag reale (mai spostato: se esiste già su un commit
diverso, il job si ferma con un errore — vedi la gotcha "insidie note" in
`.github/README.md`), e ri-tagga l'immagine Docker già esistente **senza
rebuild** (`docker buildx imagetools create`). Se uno scope è già stato
promosso in precedenza, viene saltato (nessuna modifica).

Una GitHub Release viene creata/aggiornata qui, sul tag reale — non ad ogni deploy
in staging. **Questo workflow non deploya nulla**: si ferma dopo aver taggato.

## Deploy in produzione (`promote.yml`, manuale — SOLO deploy)

Riceve `client_version`/`server_version` come **input espliciti** (uno solo,
entrambi, o rilanciato più volte con lo stesso valore per risincronizzare la
produzione dopo un deploy fallito). Verifica che il tag `<scope>-v<versione>`
esista davvero (fallisce subito con un errore chiaro altrimenti), poi deploya
tramite gli stessi workflow riutilizzabili usati da `build-deploy.yml`
(`deploy-client.yml`/`deploy-server.yml`, con `environment: production`).
**Questo workflow non tagga né crea Release**: si limita a far girare in
produzione la versione indicata.

Tag e Promote sono deliberatamente disaccoppiati nel tempo: puoi taggare `1.6.0`
oggi e promuoverla in produzione solo la settimana prossima, o ripetere
`promote.yml` più volte con la stessa versione senza dover ripassare da `tag.yml`.

## Pulizia (`cleanup-build-tags.yml`)

Elimina i tag `<scope>-<branch>-<data>` (Git + immagini Docker corrispondenti su
GHCR) superati, mantenendo sempre il più recente per (scope, branch) se
`preserve_latest=true` (default) — sicuro da lanciare anche su un branch ancora
attivo come `main`, dato che dopo la pulizia resta comunque un tag da cui
calcolare il prossimo diff. Triggerato automaticamente (fire-and-forget) a fine
di ogni `tag.yml` che promuove almeno uno scope. Non tocca mai i tag di versione
reale (`client-v*`/`server-v*`).

