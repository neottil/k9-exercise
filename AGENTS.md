# K9 Exercise

Catalogo degli esercizi di K9 Cross Training: consultazione con filtri, proposta
di nuovi esercizi e di modifiche, approvazione da parte di un admin. Due moduli
in un repository unico, senza monorepo tool: `client/` e `server/` hanno il
proprio `package.json` e le proprie dipendenze, e vengono versionati e deployati
in modo indipendente.

## Stack

- **Frontend**: React 19 + Vite 8, React Router 7, TypeScript 6. MUI 9 e
  **MUI X Data Grid 9** per la griglia degli esercizi; **TanStack Query 5** per
  ogni lettura dal server. Le traduzioni italiane della griglia arrivano dai
  locali ufficiali passati a `createTheme` in `client/src/components/App/theme.ts`.
- **Backend**: Node 24 + TypeScript, **Express 5** + **Mongoose 9**. Sessioni
  server-side (`express-session` + `connect-mongo`), upload in memoria con
  `multer`, SDK `minio`, `nodemailer`, `jsonwebtoken`.
- **Database**: MongoDB — Atlas negli ambienti deployati, in locale un container
  configurato come **replica set a singolo nodo**, perché il codice usa le
  transazioni.
- **Storage immagini**: **minIO** (S3-compatibile) in cluster. I binari non
  stanno su Mongo: a database si salva solo il riferimento.
- **Autenticazione**: l'app **non gestisce password**. Il sito WordPress
  istruttori firma un JWT con un segreto condiviso (`K9_JWT_SECRET`), il server
  lo verifica su `/api/auth/wp-callback` e apre una sessione.
- **Deploy**: k3s + Traefik + **KEDA HTTP Add-on** su VPS Hetzner, immagini su
  GHCR, sette workflow GitHub Actions (vedi `.github/README.md`).

## Workflow

Questo progetto **non ha una cartella `specs/`**: l'analisi di una feature sta
**nell'issue di GitHub**, nel corpo o nei commenti. Vale come la spec: è il posto
in cui si decide prima di scrivere codice, e in cui resta scritto perché.

### Flow (seguire SEMPRE in questo ordine)

1. **Analisi**: esiste un'issue con l'analisi concordata? Se no, la si scrive e
   si chiede conferma
2. **Accordo**: l'utente approva l'impostazione
3. **Implementazione**: solo dopo l'accordo
4. **Documentazione e versioni**: nello stesso passaggio, non dopo
5. **Test dell'utente**: finita l'implementazione **si ferma lì**. È l'utente a
   provare sui propri dati
6. **Chiusura**: a test superato, si chiude l'issue

### Regole (obbligatorie)

1. **GATE: niente implementazione senza analisi concordata**
   - Per una feature o un cambio di comportamento, prima si verifica se esiste
     un'issue con l'analisi. Se non c'è, la si propone e si attende conferma
   - **ECCEZIONE**: bug fix che non cambia il comportamento concordato
   - Prima di modificare qualcosa di esistente va verificato **chi altro lo
     usa**: un impatto su altre parti del sistema si espone all'utente *prima*,
     con un'alternativa quando esiste, non insieme al lavoro già fatto

2. **Scrivere le alternative scartate nel momento in cui lo sono**
   - Quando una proposta viene respinta — da chi analizza o dall'utente durante
     l'implementazione — va in un commento dell'issue, con il motivo. Subito: è
     in quel momento che il motivo è noto
   - Comprese, e soprattutto, le soluzioni che **funzionerebbero** ma rompono
     una coerenza del progetto. Sono le più facili da riproporre, perché
     guardate da sole non hanno niente che non torni
   - Il motivo è che questa è l'unica conoscenza che i file non catturano da
     soli: *come* funziona l'app sta nel codice e in `developer/`, *cosa è stato
     provato e scartato* non sta in nessun posto se non lo si scrive, e vive
     solo nella conversazione in cui è avvenuto. Finita quella, qualcuno lo
     riproporrà. La sezione "Decisioni già prese" più sotto esiste per questo

3. **GATE: non dichiarare finito senza il test dell'utente**
   - Con la suite verde il lavoro è *implementato*, non *finito*: i test dicono
     che il codice fa quel che è scritto, non che quel che è scritto serva
   - Durante il test l'impostazione **può ancora cambiare**: se la prova fa
     emergere un requisito sbagliato o scomodo si aggiorna l'analisi e si
     rimette mano al codice, **senza aprire un'issue nuova**
   - Nel messaggio finale si dice cosa è stato verificato e **cosa no**

4. **Allineare la documentazione nello stesso passaggio**
   - Dopo ogni modifica si ricontrollano **tutti** i documenti che la modifica
     ha reso falsi o incompleti, e si aggiornano subito. Non a fine lavoro, non
     "quando capita": nello stesso passaggio, o restano indietro

     | File | Copre |
     |---|---|
     | `README.md` | **manuale utente**: accesso, interfaccia, filtri, inserimento, flusso di approvazione, pannello admin, glossario dei campi |
     | `developer/README.md` | indice della guida tecnica: una riga per documento, con cosa contiene |
     | `developer/*.md` | un file per argomento: setup, struttura, database, test, versioning, CI/CD, infrastruttura, notifiche, storico e audit, lista esercizi, immagini, WordPress, pulizia registry |
     | `.github/README.md` | pattern architetturali dei workflow, panoramica, insidie note, workflow uno per uno |
     | `.env.example` | ogni variabile nuova, con il commento che spiega a cosa serve |
     | `AGENTS.md` | questo file: regole di lavoro e decisioni già prese |

   - **Due livelli, da non mescolare**: `README.md` parla a un istruttore che usa
     l'app, `developer/` a chi ci lavora. Un dettaglio di configurazione nel
     primo lo appesantisce senza servire a nessuno; una spiegazione del dominio
     nel secondo non la trova chi la cerca
   - Un file di `developer/` che supera le ~300 righe va diviso per argomento: il
     vecchio `DEVELOPER_README.md` era arrivato a 1510 righe, e a quel punto
     nessuno — persona o agente — lo legge più, lo cerca soltanto
   - **Il lavoro da fare sta nelle issue di GitHub, non in un file.** Niente
     sezioni "TODO" nei documenti e nessun `todo.md`: una lista dentro al
     repository non si chiude mai, perché nessuno la rilegge quando quelle cose
     vengono fatte
   - Non serve aggiornare per ciò che un lettore non nota mai (refactoring
     interno, formattazione, commenti). Serve per tutto ciò che cambia
     **comportamento osservabile**: comandi, variabili d'ambiente, endpoint,
     passi di avvio, struttura delle cartelle, vincoli nuovi
   - Un documento che descrive qualcosa che non esiste più è peggio di un
     documento mancante: il secondo manda a leggere il codice, il primo manda
     fuori strada

5. **Bump delle versioni dei soli moduli toccati**
   - `npm run version -- <client|server> <major|minor|patch>` — `minor` per una
     feature, `patch` per un fix, `major` per un cambiamento che rompe i client
   - **Il bump non crea né commit né tag**: lo script passa
     `--no-git-tag-version --no-commit-hooks`. I tag li crea **esclusivamente**
     il workflow `tag.yml`, a deploy avvenuto — un agente non ne crea mai
   - Un modulo non modificato **non** si alza: la sua versione finirebbe su un
     tag che riferisce un'immagine identica alla precedente
   - La versione nel `package.json` della radice non è di un modulo: è
     `INFRA_VERSION`, e la pubblica `infra.yml`

6. **Rigenerare i lockfile su Linux dopo ogni cambio di dipendenze**
   - `npm run lock:docker`, **da WSL**, dopo ogni `npm install` o `npm audit fix`
   - Un `package-lock.json` generato su Windows non contiene i pacchetti nativi
     linux/amd64, e la build in CI fallisce. È l'errore più facile da lasciare
     indietro, perché in locale tutto continua a funzionare

### Workflow in pratica

```
UTENTE: "Aggiungi la feature X"
AGENTE:
  1. Verifica se esiste un'issue con l'analisi di X
  2. Se NON esiste → proporre l'analisi → attendere conferma
  3. Verificare chi altro usa ciò che si sta per toccare → esporre gli impatti
  4. Implementare
  5. Allineare i documenti resi falsi dalla modifica (README, developer/, .env.example)
  6. Bump della versione dei soli moduli toccati
  7. Scrivere nell'issue le alternative scartate durante il lavoro
  8. Verificare (type check, lint, suite) e FERMARSI
  9. L'utente prova; se serve si corregge analisi e codice, senza nuova issue
 10. Dire cosa è stato verificato e cosa no, e cosa è stato lasciato aperto
```

### Struttura

```
k9-exercise/
├── README.md               # Manuale utente
├── AGENTS.md               # Questo file
├── developer/              # Guida tecnica, un file per argomento
│   └── README.md           # Indice: da qui si raggiunge tutto il resto
├── client/                 # React + Vite
│   ├── src/
│   │   ├── api/            # Un modulo per risorsa, fetch tipizzate
│   │   ├── components/     # View, Insert, Admin, ExerciseTable, filters, ...
│   │   ├── config/         # runtime.ts (config da /config/config.json), versions.ts
│   │   ├── contexts/       # Auth, Filters, Notification
│   │   ├── hooks/          # useDebouncedValue
│   │   └── interfaces/     # Tipi condivisi col server (a mano)
│   ├── public/             # Serviti alla radice: logo, PDF di condizioni e privacy
│   ├── nginx.conf          # Cache per /assets, /config, /versions; try_files per il router
│   └── k8s/                # Manifest del solo client
├── server/                 # Express + Mongoose
│   ├── src/
│   │   ├── app.ts          # createApp(): middleware e mount delle route
│   │   ├── index.ts        # Avvio, connessione con retry, ensureBucket
│   │   ├── routes/         # exercises, auth, audit, notify, adminImages
│   │   ├── models/         # Exercise, ExerciseChange, User + indici
│   │   ├── middleware/     # requireAuth, requireDbReady
│   │   ├── services/       # exerciseImages (validazione e upload)
│   │   ├── config/         # minio
│   │   └── utils/          # gridQuery (filtri della griglia), logger
│   ├── test/               # api/ (black-box) + unit/, helpers e globalSetup
│   └── k8s/                # Manifest del solo server, incluso hso.yaml (KEDA)
├── k3s/                    # Infrastruttura condivisa: namespace, minio, CronJob
│                           # notify e images-gc, cert-manager, traefik, interceptor KEDA
├── scripts/                # cloud-init, docker-lock, generate-wp-token, import-exercises
├── local/                  # docker-compose.yml: Mongo (replica set) + minIO
├── bruno/                  # Collezione di richieste API
└── .github/                # Workflow e README dei pattern CI/CD
```

### Comandi

| Comando | Descrizione |
|---|---|
| `docker compose -f local/docker-compose.yml up -d` | Mongo (replica set) + minIO in locale |
| `npm run dev` | Client e server insieme |
| `npm run dev:client` | Solo client (porta 5173) |
| `npm run dev:server` | Solo server (porta 3001) |
| `npm run build --prefix client` | **È il vero type check** del client (`tsc && vite build`) |
| `npm run lint --prefix client` | ESLint del client |
| `npm run build --prefix server` | Compila il server |
| `npm test --prefix server` | Suite Vitest — **richiede Docker** (Testcontainers) |
| `npm run lock:docker` | Rigenera i lockfile per linux/amd64 (da WSL) |
| `npm run version -- <client\|server> <major\|minor\|patch>` | Bump senza commit né tag |
| `node scripts/generate-wp-token.mjs` | Token di test per il login (vedi `developer/setup-locale.md`) |

### API

Tutte sotto `/api`. Le route di `exercises` e `audit` richiedono una sessione
(`requireAuth`); quelle `admin/notify` e `admin/gc-images` un `Bearer <API_KEY>`.

| Endpoint | Metodo | Descrizione |
|---|---|---|
| `/api/auth/me` | GET | Utente in sessione, più `firstAccess` |
| `/api/auth/wp-callback` | GET | Verifica il JWT di WordPress e apre la sessione |
| `/api/auth/accept-terms` | POST | Accettazione delle condizioni al primo accesso |
| `/api/auth/logout` | POST | Distrugge la sessione |
| `/api/exercises` | GET/POST | Lista paginata e filtrata lato server / creazione (`TO_APPROVE`) |
| `/api/exercises/types` | GET | Tipologie esistenti, per le select |
| `/api/exercises/pending` | GET | Card delle modifiche in attesa (payload minimo, admin) |
| `/api/exercises/pending/:id` | GET | Dettaglio completo per il diff (admin) |
| `/api/exercises/to-approve` | GET | Card dei nuovi esercizi da approvare (admin) |
| `/api/exercises/:id` | GET/PUT | Esercizio / modifica (crea una change se `APPROVED`) |
| `/api/exercises/:id/changes` | GET | Esercizio con la proposta applicata, più i collaboratori |
| `/api/exercises/:id/images/:imageId` | GET | Stream del binario da minIO |
| `/api/exercises/:id/approve` \| `/reject` | POST | Nuovo esercizio (admin) |
| `/api/exercises/:id/approve-change` \| `/reject-change` | POST | Proposta di modifica (admin) |
| `/api/admin/audit/created-by-user` | GET | Classifica degli esercizi creati |
| `/api/admin/audit/changes-by-user` | GET | Classifica delle modifiche |
| `/api/admin/notify` | POST | Mail di riepilogo agli admin (CronJob) |
| `/api/admin/gc-images` | POST | Garbage collection delle immagini orfane (CronJob) |
| `/health` | GET | Liveness e stato della connessione al database |

> La tabella è mantenuta per comodità ma può restare indietro. La fonte di
> verità sono i `router.*` in `server/src/routes/` e il mount in `app.ts`.

**Toccando un endpoint va allineata anche la collezione in `bruno/`**: è una
copia della stessa verità che nessun test verifica.

### Dominio

**Stati dell'esercizio**: `TO_APPROVE` (nuovo, in attesa) → `APPROVED` →
`PENDING_UPDATE` (ha una proposta aperta) → `APPROVED`; `REJECTED` resta nella
collection ma esce dai vincoli.

**Stati della change**: `PENDING` (proposta attiva), `SUPERSEDED` (scavalcata da
un'altra), `APPROVED`/`REJECTED`. `PENDING` + `SUPERSEDED` formano la **catena
aperta**: si risolve o si cancella **per intero**, mai un anello alla volta —
tutti i proponenti della catena risultano collaboratori.

**Unicità**: indice unique parziale su `{type, variant}` limitato agli stati vivi
e con collation italiana, quindi "Nose touch" e "nose touch" sono lo stesso
esercizio. La violazione arriva come `E11000` e gli handler la traducono in 409.

**Visibilità per livello**: un CTS vede tutto il catalogo, chiunque altro vede
solo gli esercizi `BSS`. È un'uguaglianza secca, resa possibile da
`instructorLevel` `required` con default `BSS`: un documento con livello assente
sarebbe invisibile a tutti tranne i CTS.

**Immagini**: massimo 3 per esercizio, e stanno fra i `CONTENT_FIELDS` — una
modifica alle immagini passa dall'approvazione come ogni altro contenuto.

**Diff**: `computeDiff` **salta i campi assenti dal payload**. Senza quel
controllo un client che ometta un campo manderebbe l'esercizio in
`PENDING_UPDATE` senza che nulla sia cambiato.

### Convenzioni del codice

- **Italiano** per nomi di dominio, commenti e messaggi rivolti all'utente. I
  commenti spiegano il *perché*, non il *cosa*.
- **Header di licenza su ogni nuovo file sorgente**: le due righe di copyright
  ELv2 in cima, come in tutti i `.ts`/`.tsx` esistenti. I file Markdown non lo
  portano.
- **Terminatori LF** (`.gitattributes` lo impone): uno script riscritto in CRLF
  rompe `bash` nel container.
- **Nessun `any`**, e il lint del client resta a zero errori — incluse le regole
  `react-hooks`.
- **Niente `setState` dentro a un `useEffect`**: le letture dal server passano da
  TanStack Query, e lo stato locale si azzera **rimontando** il componente con
  `key`, non sincronizzandolo con un effetto.
- **Paginazione, filtri e ordinamento li calcola il database** sull'intero
  risultato filtrato, mai il browser sulle righe caricate.
- **Filtri della griglia**: la traduzione sta solo in `server/src/utils/gridQuery.ts`,
  su whitelist (`FILTERABLE_COLUMNS`). Un campo o un operatore fuori whitelist
  si **scarta in silenzio con un `logger.warn`** — mai un 400: il client
  continua a funzionare, e il log dice cosa è stato ignorato.
- **Collation italiana coerente**: `IT_COLLATION` va passata a `find`,
  `countDocuments` **e** all'indice. Una query con collation non usa un indice
  che non ce l'ha, e viceversa.
- **Configurazione del client a runtime**: i valori che cambiano per ambiente si
  leggono da `/config/config.json` (ConfigMap), **non** da `VITE_*`. Vedi
  "Decisioni già prese".
- **Nessuna credenziale in chiaro nei file del repository.** Il `.env` della
  radice non si committa; gli script che si connettono a un database leggono
  l'URI da una variabile d'ambiente.

### Test

`server/test/` è l'unica suite del progetto (il client non ne ha):

- `test/api/` è **black-box via HTTP** con supertest: monta l'app con
  `createApp()` contro un **container Mongo effimero** (Testcontainers,
  `globalSetup.ts`), configurato come replica set perché il codice usa le
  transazioni. Serve **Docker attivo**.
- `test/unit/` copre la logica pura: `gridQuery` (soprattutto ciò che **non**
  deve passare: campi fuori whitelist, operatori non mappati, tentativi di
  iniezione) e i middleware.
- Il login nei test passa dal **flusso reale**: `loginAs` firma un JWT come
  farebbe WordPress e chiama `/wp-callback`.
- `globalSetup` attende la costruzione degli indici con `Model.init()`: senza,
  la prima scrittura in transazione va in `WriteConflict` contro la creazione
  implicita della collection.
- In CI la suite gira nel job `test` di `build-deploy.yml` e **blocca i deploy**.

### Chiudere quello che si è aperto

**Finite le prove si spegne ciò che si è acceso e si tolgono i dati che si sono
creati.** Non "se capita" e non "lo lascio su così puoi provare": chi riprende in
mano la macchina deve ritrovarla com'era.

- **Servizi**: ogni dev server avviato per provare va fermato. Le porte 5173 e
  3001 devono tornare libere, o restare occupate **solo** da processi che
  l'utente aveva già avviato per conto suo. Un'istanza dimenticata fa fallire il
  successivo `npm run dev` con un errore che sembra un guasto del progetto.
- **Container**: se è stato avviato `local/docker-compose.yml`, si spegne. I
  container dei test si rimuovono da sé, anche a suite fallita.
- **Dati**: gli esercizi creati a mano sul Mongo locale per provare si
  rimuovono. Le immagini caricate restano su minIO finché non passa il GC.
- **Mai puntare prove o script a un database deployato** senza che l'utente lo
  chieda esplicitamente. `scripts/import-exercises.mjs` scrive davvero: prima di
  eseguirlo si verifica contro quale URI sta per girare.
- **Quello che non si può togliere va detto.** Una mail di notifica inviata non
  si richiama: se una prova ne ha fatta partire una, si dichiara.

Nel messaggio finale si scrive **cosa è stato fermato e cosa è stato ripulito**,
così l'utente non deve controllare.

### Verifica prima di consegnare

| Cosa | Comando |
|---|---|
| Type check del client | `npm run build --prefix client` (non `tsc --noEmit`) |
| Lint del client | `npm run lint --prefix client` |
| Compilazione del server | `npm run build --prefix server` |
| Suite del server | `npm test --prefix server` (richiede Docker) |
| Lockfile, se sono cambiate le dipendenze | `npm run lock:docker` da WSL |

### Decisioni già prese (non riproporre senza un motivo nuovo)

- **`VITE_*` non va usata per i valori che cambiano fra staging e produzione.**
  L'immagine del client viene buildata **una sola volta** e promossa in
  produzione **ri-taggandola senza rebuild**: qualunque valore compilato nel
  bundle resterebbe per sempre quello di staging. Quei valori passano dalla
  ConfigMap `k9-client-config`, letta all'avvio da `client/src/config/runtime.ts`.
  Le `VITE_*` restano solo come fallback per lo sviluppo locale.
- **`replicas.min` dell'HSO resta 1: lo scale-to-zero è stato valutato e
  scartato.** Su un VPS a canone fisso non fa risparmiare nulla, i due CronJob
  chiamano il Service **scavalcando l'interceptor KEDA** (quindi non
  risveglierebbero il pod), e `/health` risponde 200 prima che Mongo sia
  connesso, quindi la prima richiesta a freddo prenderebbe un 503.
- **Il `ScaledObject` non si modifica a mano**: lo genera e riallinea l'operatore
  del KEDA HTTP Add-on a partire da `server/k8s/hso.yaml`. Si cambia l'HSO.
- **La migrazione da Express a Hono è stata valutata e scartata**: su Node il
  guadagno di performance è nullo, e il costo è la riscrittura del layer di
  sessione (`express-session` + `connect-mongo` non hanno equivalente) più i
  test API.
- **I destinatari delle notifiche restano in `to`, come array**, non in CCN:
  valutato e rifiutato dall'utente.
- **Gli indici non si creano con uno script**: sono dichiarati negli schema
  Mongoose e `autoIndex` li crea alla connessione.

### Git

- **Non committare** senza che l'utente lo chieda: rilegge il diff e fa le
  proprie prove prima. Niente push, niente tag, niente PR di propria iniziativa.
- Le modifiche ai file si applicano direttamente, senza chiedere autorizzazione
  volta per volta.
- I tag Git li creano **solo** i workflow (`build-deploy.yml` per quelli
  effimeri, `tag.yml` per le versioni reali).
