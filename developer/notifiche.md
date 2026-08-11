# Sistema di notifiche

[Indice della guida](README.md)

Un Kubernetes CronJob chiama periodicamente l'endpoint `POST /api/admin/notify`, che controlla se ci sono elementi in attesa di approvazione e invia una email riassuntiva agli amministratori.

## Flusso

```
CronJob (k3s/notify/cronjob.yaml)
    │  ogni ora dalle 6:00 alle 21:00
    ▼
POST /api/admin/notify
    │  Authorization: Bearer $API_KEY
    │
    ▼
Server controlla (find, non ancora una scrittura):
  • Exercise con state=TO_APPROVE     e lastNotifiedAt < oggi
  • Exercise con state=PENDING_UPDATE e lastNotifiedAt < oggi
    │
    ├─ nessun nuovo elemento → risposta { sent: false }, nessuna email
    │
    └─ elementi nuovi → invia email via SMTP ai NOTIFY_RECIPIENTS
                      → SOLO se l'invio riesce, segna lastNotifiedAt=now
                        sui documenti trovati
```

**Ordine importante**: `lastNotifiedAt` viene aggiornato **dopo** l'invio riuscito, non prima. Se l'invio SMTP fallisce (endpoint risponde 500), nessun documento viene marcato: gli stessi elementi restano eleggibili al prossimo tentativo del CronJob, invece di sparire in silenzio dalla notifica del giorno perché già segnati come "notificati" senza che l'email sia mai partita.

Ogni run logga (con timestamp, utile per riconciliare con `kubectl logs` su un CronJob che gira più volte al giorno):
```
[notify] Trovati N elementi da notificare (esercizi nuovi=…, modifiche=…) | 2026-08-02T...
[notify] Email inviata a … — N elementi in attesa | 2026-08-02T...
```
Un errore SMTP (es. `ECONNREFUSED`) produce comunque il primo log (quindi si vede sempre *cosa* c'era da notificare) ma non il secondo, e la risposta è 500 anziché 200.

## Campo `lastNotifiedAt`

Presente su `Exercise`. Viene:
- **Impostato** a `now` dal server solo dopo che l'elemento è stato incluso in una notifica **inviata con successo**
- **Azzerato** (`$unset`) quando un esercizio torna in stato `APPROVED` (approvazione o rifiuto modifica), in modo che una modifica successiva nella stessa giornata venga re-notificata

## Schedule

`0 6,9,12,15,18,21 * * *` — ogni 3 ore dalle 6:00 alle 21:00.

Per cambiare la frequenza modificare il campo `schedule` in `k3s/notify/cronjob.yaml` e rilanciare il workflow **Infra** per l'ambiente interessato (un push su `main` non lo applica: è infrastruttura condivisa, non gestita da `build-deploy.yml`).

## Variabili e secret richiesti

Già documentati nella sezione [Secrets e Variables richiesti](ci-cd.md#secrets-e-variables-richiesti):
- Secret: `API_KEY`, `SMTP_PASS`
- Variable: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `NOTIFY_RECIPIENTS`, `LOGIN_SITE_URL`

> **Il link nella mail punta al sito WordPress, non all'app.** È
> `<LOGIN_SITE_URL>?k9_redirect=1`: chi ha già una sessione attiva sul sito
> ottiene il token e viene reindirizzato nell'app da autenticato, gli altri
> fanno login lì. Per questo `LOGIN_SITE_URL` è provisionata anche sul
> Deployment del server, non solo nella ConfigMap del client. Non si punta a una
> pagina interna (`/admin`): la destinazione la decide il redirect.

## Test con Bruno

La collection Bruno in `bruno/` permette di chiamare l'endpoint manualmente:

1. Apri Bruno e importa la cartella `bruno/`
2. Seleziona l'ambiente (`development` o `production`)
3. Inserisci il valore di `notifyApiKey` nella colonna **Secret** dell'ambiente (non viene salvato su disco)
4. Esegui la request **trigger notify** nel folder `notify/`

