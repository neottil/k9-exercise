# Indici del database

[Indice della guida](README.md)

Gli indici **non** si creano con uno script manuale: sono dichiarati negli schema Mongoose e vengono creati automaticamente alla connessione, grazie a `autoIndex` (attivo di default). Al primo avvio del server contro un database nuovo (o dopo aver aggiunto un indice), Mongoose esegue `createIndex` per ogni indice mancante; quelli già presenti vengono ignorati.

## Indici definiti

| Collection | Indice | Tipo | Dove | Serve a |
|---|---|---|---|---|
| `exercises` | `{ state: 1, lastNotifiedAt: 1 }` | composto | [Exercise.ts](../server/src/models/Exercise.ts) | Query admin `GET /pending` e `GET /to-approve` (prefisso `state`) e le `updateMany` del job notify (`state` + range su `lastNotifiedAt`) |
| `exercises` | `{ type: 1, variant: 1 }` | `unique` parziale, collation `it` | [Exercise.ts](../server/src/models/Exercise.ts) | Impedisce due esercizi con stessa tipologia + variante. `partialFilterExpression` su `state ∈ {TO_APPROVE, APPROVED, PENDING_UPDATE}`: i `REJECTED` sono esclusi e non bloccano la ri-creazione dello stesso combo. La collation rende il vincolo case/accent-insensitive: "Nose touch" e "nose touch" sono lo stesso esercizio |
| `exercises` | `{ type: 1, difficultyLevel: 1, variant: 1 }` | composto, collation `it` | [Exercise.ts](../server/src/models/Exercise.ts) | Ordinamento di default della lista paginata `GET /`: senza, ogni cambio pagina rifarebbe sort in memoria sull'intero risultato |
| `exercisechanges` | `{ exerciseId: 1 }` | `unique` parziale | [ExerciseChange.ts](../server/src/models/ExerciseChange.ts) | Tutte le lookup sul change doc (`findOne`/`findOneAndUpdate` per `exerciseId`). `partialFilterExpression` su `state: "PENDING"`: garantisce **una sola modifica in attesa** per esercizio, senza impedire che restino i documenti già risolti (storico, vedi sotto) |
| `k9_users` | `{ email: 1 }` | `unique` | [User.ts](../server/src/models/User.ts) | Login per email (creato implicitamente da `unique: true`) |
| tutte | `{ _id: 1 }` | default | — | Creato automaticamente da MongoDB |

## Note di progettazione

- **Unicità tipologia + variante.** L'indice `unique` parziale `{ type, variant }` è la garanzia *hard* contro i duplicati: è il DB a rifiutare la scrittura, indipendentemente da bug applicativi o race condition. Tutti gli handler che scrivono `type`/`variant` (`POST /`, `PUT /:id`, `POST /:id/approve`, `POST /:id/approve-change`) intercettano l'errore di chiave duplicata (`E11000`) e restituiscono un **409** con messaggio specifico invece di un 500 generico.

  *Caso limite — modifica di variante in attesa di approvazione.* Una modifica di `variant` resta nel change doc (`exercisechanges`) finché non viene approvata, quindi l'indice **non la vede**: controlla solo i valori salvati sull'esercizio. Se nel frattempo viene inserito un altro esercizio con lo stesso `type`+`variant`, il conflitto **non** emerge all'inserimento ma al momento dell'`approve-change`, quando il diff viene applicato: l'update fallisce con `E11000` e l'admin riceve un 409 con messaggio dedicato ("…inserito nel frattempo"). Questo copre anche il caso di due modifiche pending che puntano allo stesso combo. Scelta progettuale: l'errore emerge all'approvazione, non si fanno controlli cross-collection all'inserimento.

  > **Requisito versione**: `partialFilterExpression` con `$in` richiede MongoDB recente (Atlas ≥ 6.0). Se la creazione dell'indice fallisce all'avvio (errore loggato), verificare la versione del cluster.

- **`GET /` è indicizzata sull'ordinamento, non sul filtro.** Il predicato (`state ∈ {APPROVED, PENDING_UPDATE}`, più i filtri `$or: [{campo: null}, …]` su `workingArea.*`/`bodyTarget.*`) resta di fatto non indicizzabile e su **400-1000 esercizi** il `COLLSCAN` è sotto il millisecondo. Con la paginazione server-side cambia però il peso dell'*ordinamento*: ogni pagina rifà `sort` prima di `skip`, e un sort in memoria ha un tetto duro di 32 MB. Da qui l'indice `{ type, difficultyLevel, variant }`.

- **Collation e indici vanno in coppia.** Un indice con collation è usabile **solo** da query che dichiarano la stessa collation, e viceversa. `GET /` applica `IT_COLLATION` (esportata da [Exercise.ts](../server/src/models/Exercise.ts)) — è ciò che rende l'ordinamento alfabetico italiano e il filtro `equals` insensibili a maiuscole e accenti. Ordinando per una colonna diversa da quella di default (es. `variant` da sola) l'indice non copre più il sort e si torna in memoria: accettabile a questi volumi.

## Aggiungere o modificare un indice

1. Dichiararlo nello schema corrispondente in `server/src/models/` (`Schema.index({...})` oppure `unique: true` sul campo).
2. Riavviare il server: Mongoose crea il nuovo indice in automatico.

> **Cambiare le *opzioni* di un indice esistente non è automatico.** `autoIndex` crea solo gli indici mancanti: se un indice con lo stesso nome esiste già con opzioni diverse (è il caso di `{ type, variant }`, a cui è stata aggiunta la collation), `createIndex` fallisce con `IndexOptionsConflict` e l'errore viene solo loggato all'avvio — l'indice resta quello vecchio. Va eliminato a mano una volta per ambiente:
>
> ```js
> db.exercises.dropIndex("type_1_variant_1")
> ```
>
> Al riavvio successivo Mongoose lo ricrea con la collation corretta.

> **Indici `unique` su collection con dati esistenti**: se ci sono già documenti che violano il vincolo (es. `exerciseId` duplicati), la creazione dell'indice fallisce e l'errore viene loggato all'avvio. Bonificare i duplicati prima di introdurre un indice `unique`.

> **Produzione su dataset grandi**: `autoIndex` è comodo ma con collection molto grandi la creazione di un indice all'avvio può essere costosa. Alla scala attuale non è un problema; qualora lo diventasse, disabilitare `autoIndex` nella connessione e creare gli indici in una finestra di manutenzione.

