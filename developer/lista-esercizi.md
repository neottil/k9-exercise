# Lista esercizi: paginazione e filtri

[Indice della guida](README.md)

`GET /api/exercises` è paginata, filtrata e ordinata **lato server**. Il client
non riceve più l'intero catalogo: il DataGrid si limita alla UI e ogni
interazione (cambio pagina, filtro di colonna, ordinamento) diventa una query.

## Contratto

| Query param | Significato |
|---|---|
| `skip`, `limit` | Finestra di risultati. `limit` ha un massimo di 100 e un default di 25: il client non può chiedere tutto in un colpo solo |
| `sortField`, `sortDir` | Ordinamento, whitelist di campi. Fuori whitelist o assente → ordinamento di default |
| `filter` | `GridFilterModel` di MUI serializzato in JSON |
| `workingArea.*`, `bodyTarget.*` | Filtri del pannello StatBars, invariati |

Risposta: `{ rows, total }`. `total` è il numero di risultati che passano il
filtro (non della pagina) e serve al DataGrid per disegnare il footer; si paga
una `countDocuments` con lo **stesso** filtro accanto alla `find`.

## Traduzione del filter model

La traduzione vive in [gridQuery.ts](../server/src/utils/gridQuery.ts). Nulla che
arrivi dal client viene usato come chiave o come operatore Mongo: campi e
operatori escono da una whitelist statica, i numeri passano per `parseFloat`, le
stringhe usate in `$regex` sono messe in escape.

| Colonna | Tipo | Operatori |
|---|---|---|
| `type`, `variant` | testo | `contains`, `equals`, `isAnyOf` |
| `tools` | array | `contains`, `equals`, `isAnyOf` |
| `movementPlan` | array | `isAnyOf` |
| `difficultyLevel` | numero | `>=`, `=` |
| `instructorLevel` | enum BSS/CTS | `isAnyOf` |

`description`, `setup` e `images` non sono filtrabili; `workingArea`/`bodyTarget`
hanno i propri filtri dedicati. Sui campi array non serve codice specifico:
Mongo applica la condizione elemento per elemento, quindi `{ tools: "X" }`
matcha se l'array contiene `X`.

Un item con campo o operatore non riconosciuto viene **scartato in silenzio**,
mai rifiutato con 400: una versione futura di MUI che introducesse un operatore
nuovo non deve rompere la griglia.

> **Le etichette della griglia sono tradotte dal tema.** `itIT` di
> `@mui/x-data-grid/locales` (menu di colonna, pannello filtri, nomi degli
> operatori, footer) e `itIT` di `@mui/material/locale` (componenti core, tra
> cui la paginazione) sono passate come argomenti aggiuntivi a `createTheme` in
> [theme.ts](../client/src/components/App/theme.ts). Valgono per ogni DataGrid
> dell'app: non serve la prop `localeText` sulle singole griglie.

> **La whitelist va rispecchiata nella UI.** Gli operatori offerti da ogni
> colonna sono limitati in [columnsDef.tsx](../client/src/components/ExerciseTable/columnsDef.tsx)
> agli stessi della tabella sopra. Con `filterMode="server"` il DataGrid non
> applica più nulla da solo: lasciare gli operatori di default significherebbe
> offrire voci di menu ("inizia con", "non contiene") che non filtrano niente.

## Dettagli che rendono il meccanismo corretto

- **Una sola sorgente di verità sulla visibilità.** Un CTS vede tutto, chiunque
  altro vede solo `instructorLevel: "BSS"` — uguaglianza secca, resa possibile
  da `instructorLevel` `required` con default `BSS` sul model. Un utente non CTS
  non può filtrare per livello: l'item viene scartato lato server, non solo
  nascosto nella UI.
- **Tutte le condizioni convivono dentro un unico `$and`.** Comporle per spread
  sull'oggetto radice farebbe collidere le chiavi — un `$or` prodotto dal filter
  model sovrascriverebbe silenziosamente il `$or` di un'altra sorgente, incluso
  quello della visibilità per livello. È coperto da un test dedicato.
- **`skip`/`limit` richiedono un ordine totale.** L'ordinamento di default
  (`type`, `difficultyLevel`, `variant`) lo è già, grazie all'unique parziale su
  `{ type, variant }`. Gli ordinamenti scelti dall'utente no (`instructorLevel`
  ha due soli valori), quindi ricevono un tiebreaker su `_id`: senza, la stessa
  riga può comparire su due pagine e un'altra sparire. Il tiebreaker **non** va
  aggiunto al default, che perderebbe la copertura dell'indice.
- **La pagina si resetta a 0** ad ogni cambio di filtro o ordinamento
  ([FiltersContext](../client/src/contexts/FiltersContext.tsx)), altrimenti si resta
  su pagina 7 di un risultato che ora ne ha 2 e la griglia appare vuota.
- **Il filtro di colonna è ritardato di 400 ms**
  ([useDebouncedValue](../client/src/hooks/useDebouncedValue.ts)). Il filtro
  testuale si compone carattere per carattere: senza, ogni tasto sarebbe una
  query. Il debounce sta **solo** sul filter model — pagina, ordinamento e
  filtri Area/Body target nascono da un click e partono subito. Quello che si
  vede nella griglia resta aggiornato all'istante: a essere ritardato è il
  valore che entra nella query.
- **La griglia non si svuota cambiando pagina**: `placeholderData:
  keepPreviousData` tiene a schermo il risultato precedente finché non arriva il
  nuovo, e con esso `rowCount` — che non deve mai tornare indefinito, o il
  DataGrid resetterebbe la pagina.
- **Vince sempre l'ultima richiesta partita.** TanStack Query passa un
  `AbortSignal` alla `fetch`: cambiando filtro o pagina, la richiesta ancora in
  volo viene annullata invece di sovrascrivere un risultato più recente.
- **Ogni filtro scartato viene loggato a `warn`**, in ogni ambiente. È l'unica
  traccia che resta di un filtro impostato dall'utente che non ha avuto effetto:
  senza, un disallineamento tra whitelist e UI si manifesterebbe solo come "il
  filtro non funziona". Fa eccezione il filtro *incompleto* (operatore scelto,
  valore non ancora digitato): è uno stato normale della griglia e non viene
  loggato.

## Fetch lazy del pannello admin

Le due liste admin caricano il **payload minimo** delle card; il documento
completo arriva solo alla selezione.

| Endpoint | Cosa restituisce |
|---|---|
| `GET /pending` | `{ exercise: {id, type, variant}, change: {user, userUpdate, updatedAt}, contributors }` |
| `GET /pending/:id` | Stessa forma, documenti interi — `change.fields` isolato serve al diff campo per campo |
| `GET /to-approve` | `{id, type, variant, user, createdAt}` |
| `GET /:id` | Documento intero, per il form di revisione dei nuovi esercizi |

`GET /pending` costa **due query in tutto**, indipendentemente dal numero di
elementi: una per gli esercizi, una per le change di tutte le catene aperte
(`exerciseId: { $in: [...] }`), raggruppate poi in memoria. Una `findOne` per
esercizio sarebbe una N+1 proprio nell'endpoint che deve essere il più leggero.

> **`GET /pending/:id` può rispondere 404, ed è un caso previsto.** Con il fetch
> lazy la lista può essere più vecchia del database: un altro admin può aver
> approvato o rifiutato la stessa modifica nel frattempo. Il client tratta il
> 404 separatamente dagli errori — mostra "Questa modifica è già stata gestita
> da un altro amministratore" e toglie la card dalla lista.

> **`GET /:id/changes` non è riusabile per il diff**: restituisce l'esercizio
> già mergiato con le modifiche in attesa, mentre il pannello admin ha bisogno
> di `change.fields` separato per confrontare valore attuale e proposto.

