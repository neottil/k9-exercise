# Gestione immagini esercizi (minIO)

[Indice della guida](README.md)

Ogni esercizio può avere fino a **3 immagini**. I binari **non** stanno su
MongoDB: vivono su un pod **minIO** (S3-compatibile) e a DB si salva solo il
riferimento (array `images[]` nel documento Exercise).

## Architettura

```
Client ──(multipart: exercise JSON + file)──▶ POST/PUT /api/exercises
   │                                              │ comprime già lato client (WebP)
   │                                              ▼
   │                                  Server: valida (mime/size/max 3)
   │                                          → upload su minIO
   │                                          → salva images[] (key) a DB
   │
   └──(modale a carosello)──▶ GET /api/exercises/:id/images/:imageId
                                  └─ Server fa da proxy/stream verso minIO
```

- **Salvataggio e recupero passano sempre dal server**: minIO non è esposto al
  client (Service ClusterIP interno).
- **Immagini come content field**: le modifiche alle immagini su esercizi
  `APPROVED` passano per l'approvazione admin come ogni altro contenuto (sono in
  `CONTENT_FIELDS`, il riferimento sta nel change doc finché non è approvato).
- **Nessuna transazione minIO↔Mongo**: in caso di upload riuscito ma salvataggio
  fallito i file restano orfani e li raccoglie il job di GC (sotto).

## Endpoint

| Metodo | Path | Note |
|--------|------|------|
| `POST` | `/api/exercises` | multipart: campo `exercise` (JSON) + file `images` |
| `PUT`  | `/api/exercises/:id` | come sopra; `exercise.images` = immagini da mantenere |
| `GET`  | `/api/exercises/:id/images/:imageId` | stream del binario (proxy minIO, con cache) |
| `POST` | `/api/admin/gc-images` | garbage collection orfani (Bearer `API_KEY`) |

## Job di garbage collection

CronJob `k3s/images-gc/cronjob.yaml` ogni **domenica alle 3:00** (`0 3 * * 0`)
chiama `POST /api/admin/gc-images`. Cancella da minIO gli oggetti non referenziati
né dagli esercizi né dai change doc in attesa, **più vecchi di 2h** (grace period).
Due guardie di sicurezza:
- **errore di query DB** → l'handler va in catch e non cancella nulla;
- **cancellazione di massa anomala** → tetto di 50 oggetti per run, oltre il
  quale si abortisce (risposta 409) e si logga.

## Avviare il GC manualmente in locale

```bash
curl -s -X POST http://localhost:3001/api/admin/gc-images \
  -H "Authorization: Bearer <API_KEY dal .env>"
```

Risposta attesa (con o senza orfani):

```json
{ "scanned": 12, "referenced": 9, "deleted": 3 }
```

Risposta `409` se il numero di orfani supera il tetto di 50 per run (misura di sicurezza anti-cancellazione massiva):

```json
{ "error": "Troppi orfani da cancellare: abort per sicurezza", "candidates": 87 }
```

## Infrastruttura e variabili

Manifest in `k3s/minio/` (StatefulSet single-node con `volumeClaimTemplates` 20Gi,
service ClusterIP + headless). Lo StatefulSet è già predisposto per lo scaling:
ogni replica avrebbe il proprio PVC (`storage-minio-N`) e un DNS stabile.

minIO **non scala con HPA/KEDA**: `replicas` resta 1. Passare al distributed mode
(HA) **non è un semplice `replicas: 4`**: serve anche cambiare gli `args` alla
forma distribuita (`server http://minio-{0...3}.minio-headless…/data`) e
**migrare i dati**, perché il layout single-node non è convertibile on-disk in
erasure-coded. Lo StatefulSet evita però di cambiare Kind in futuro.

Secret `minio-secret` (`MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`) creato dal
workflow **Infra** (non da `build-deploy.yml`). Il server legge:
- `MINIO_ENDPOINT`, `MINIO_PORT`, `MINIO_USE_SSL`, `MINIO_BUCKET`, `MINIO_ACCESS_KEY` (valori in chiaro)
- `MINIO_SECRET_KEY` (dal secret)

GitHub Secrets da impostare: `MINIO_ROOT_USER`, `MINIO_ROOT_PASSWORD`.

## Console minIO in locale

Il `docker compose -f local/docker-compose.yml up -d` avvia anche minIO
(API `:9000`, console web `:9001`, credenziali `minioadmin`/`minioadmin`).

## Console minIO in produzione (tunnel SSH)

La console non è esposta in Ingress. Per accederci dal browser locale:

```bash
# 1. Sul VPS: forward del pod MinIO verso localhost del VPS
kubectl port-forward -n k9 statefulset/minio 9001:9001 &

# 2. Dal tuo PC: tunnel SSH che fa arrivare il port-forward in locale
ssh -i ~/.ssh/k9_deploy -L 9001:localhost:9001 -N deploy@<IP_VPS>
```

Apri poi `http://localhost:9001` nel browser.

> **Attenzione — inizializzazione credenziali**: MinIO scrive le credenziali
> (`MINIO_ROOT_USER` / `MINIO_ROOT_PASSWORD`) sul PersistentVolume **al primo
> avvio**. I riavvii successivi leggono dal disco, ignorando le env var.
> Se il pod è stato avviato prima che il secret `minio-secret` fosse popolato
> correttamente (es. GitHub Secret non ancora configurato), MinIO usa i valori
> di quel primo avvio (default `minioadmin`/`minioadmin` se le env erano vuote).
> Per riallineare le credenziali occorre eliminare il PVC e lasciare che MinIO
> si reinizializzi con i valori corretti del secret.

