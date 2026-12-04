# Infrastruttura in produzione

[Indice della guida](README.md)

## Architettura

```
Browser
   │
   ▼
Traefik  (ingress controller incluso in k3s)
   │
   ├─ /api/*  ──▶  KEDA HTTP Interceptor
   │                      │  conta richieste in coda
   │                      │  scala automaticamente 1 → 4 pod
   │                      ▼
   │               k9-server pods (Express + Node.js)
   │                      │
   │                      ▼
   │               MongoDB Atlas
   │
   └─ /*     ──▶  k9-client pod (nginx — serve React SPA)
```

## Configurazione VPS (Hetzner Cloud)

### 1. Generazione chiave SSH

La stessa coppia di chiavi serve per due cose:
- La chiave **pubblica** → Hetzner (per autenticarti sul VPS)
- La chiave **privata** → GitHub Secret `VPS_SSH_KEY` (per permettere alla Action di fare SSH sul VPS)

**Su Windows** (PowerShell o Git Bash):

```powershell
# Lascia la passphrase vuota: la Action non può inserirla
ssh-keygen -t ed25519 -C "k9-deploy" -f "$env:USERPROFILE\.ssh\k9_deploy"

Get-Content "$env:USERPROFILE\.ssh\k9_deploy.pub"  # → Hetzner
Get-Content "$env:USERPROFILE\.ssh\k9_deploy"       # → GitHub Secret VPS_SSH_KEY
```

**Su macOS / Linux:**

```bash
ssh-keygen -t ed25519 -C "k9-deploy" -f ~/.ssh/k9_deploy

cat ~/.ssh/k9_deploy.pub   # → Hetzner
cat ~/.ssh/k9_deploy        # → GitHub Secret VPS_SSH_KEY
```

| File | Contenuto | Dove va |
|------|-----------|---------|
| `k9_deploy.pub` | Chiave pubblica | Hetzner → Security → SSH Keys |
| `k9_deploy` | Chiave privata | GitHub → Secrets → `VPS_SSH_KEY` |

> **Importante**: la chiave privata non va mai condivisa né committata nel repository.
> Lascia la passphrase vuota durante la generazione: la GitHub Action non può
> inserire password interattive.

### 2. Creazione VPS

1. Crea account su [hetzner.com/cloud](https://www.hetzner.com/cloud)
2. Aggiungi la chiave pubblica: **Security → SSH Keys → Add SSH Key**
   → incolla il contenuto di `k9_deploy.pub`
3. Crea un server:
   - **Location**: Nuremberg o Helsinki
   - **Image**: Ubuntu 24.04
   - **Type**: `CAX11` — ARM, 2 vCPU, 4 GB RAM, €4.15/mese *(consigliato)*
     oppure `CX22` — x86, 2 vCPU, 4 GB RAM, €4.85/mese
4. Annota l'IP del server
5. Crea un **Firewall** con solo queste regole inbound:

   | Porta | Protocollo | Sorgente | Scopo |
   |-------|------------|----------|-------|
   | 22 | TCP | Il tuo IP | SSH |
   | 80 | TCP | Any | HTTP |
   | 443 | TCP | Any | HTTPS |

6. **MongoDB Atlas — IP Access List**: aggiungi l'IP del VPS alla whitelist altrimenti il server non si connette al database:
   - [cloud.mongodb.com](https://cloud.mongodb.com) → **Network Access → Add IP Address**
   - Inserisci l'IP del VPS Hetzner → **Confirm**

### 3. Inizializzazione automatica con cloud-init

Hetzner permette di incollare uno script nel campo **"User data"** durante la creazione del server. Viene eseguito automaticamente al primo avvio.

Lo script si trova in [`scripts/cloud-init.sh`](../scripts/cloud-init.sh). Copiane il contenuto e incollalo nel campo "User data" su Hetzner.

**Cosa fa lo script:**

| Step | Operazione |
|------|-----------|
| 1 | Aggiornamento sistema + installazione `curl`, `gettext-base`, CLI `helm` (system-wide, in `/usr/local/bin`) |
| 2 | Creazione utente `deploy` (SSH e kubectl senza root) |
| 3 | Installazione k3s (Kubernetes + Traefik + CoreDNS) |
| 4 | Installazione KEDA (controller autoscaling) |
| 5 | Installazione KEDA HTTP Add-on (scaling su richieste HTTP) |
| 6 | Installazione cert-manager |

Headlamp (UI Kubernetes) **non** è installato da questo script: è opzionale e
parametrizzato tramite l'input `install_headlamp` del workflow **Infra** (vedi
sezione [CI/CD pipeline](ci-cd.md)).

Al termine scrive `/opt/k9/.init-complete` come marker e log in `/var/log/k9-init.log`.

**Verifica dopo il primo avvio** (attendi 3-5 minuti):

```bash
ssh root@<IP_VPS>
cat /opt/k9/.init-complete   # deve esistere
kubectl get nodes             # STATUS: Ready
kubectl get pods -A           # tutti i pod Running
```

### 4. Configurazione dominio

Aggiungi un record DNS sul tuo provider:

| Tipo | Nome | Valore |
|------|------|--------|
| `A` | `k9` (o il sottodominio preferito) | IP del VPS Hetzner |

Poi imposta la Variable `DOMAIN` su GitHub con il sottodominio completo (es. `k9.tuodominio.com`). Viene applicata da `deploy-client.yml`/`deploy-server.yml` (richiamati sia da `build-deploy.yml` in staging sia da `promote.yml` in produzione) tramite `envsubst` in `client/k8s/ingress.yaml` e `server/k8s/{ingress,hso}.yaml`.

### 5. HTTPS con cert-manager

cert-manager è già incluso in `cloud-init.sh` — viene installato automaticamente su nuovi VPS.

**Su un VPS già esistente** (senza cloud-init), installalo manualmente:

```bash
kubectl apply -f https://github.com/cert-manager/cert-manager/releases/download/v1.16.0/cert-manager.yaml
kubectl wait --for=condition=available deployment --all -n cert-manager --timeout=300s
```

Poi configura le GitHub Variables richieste:

| Variable | Valore |
|----------|--------|
| `LETSENCRYPT_EMAIL` | La tua email (riceve avvisi di scadenza da Let's Encrypt) |
| `COOKIE_SECURE` | `true` |

Il `ClusterIssuer` (`k3s/cert-manager/clusterissuer.yaml`) è infrastruttura condivisa: viene applicato da **`infra.yml`** (manuale), non da un push. Al primo deploy applicativo (`build-deploy.yml`), l'Ingress del client (unico dei due a portare l'annotation `cert-manager.io/cluster-issuer`, vedi commento in `client/k8s/ingress.yaml`) richiede il Certificate.

Il certificato viene emesso da cert-manager in ~1-2 minuti tramite sfida HTTP-01. Puoi monitorare:

```bash
kubectl get certificate -n k9         # Ready: True quando il cert è emesso
kubectl describe certificate k9-tls -n k9   # dettaglio eventi
```

### 6. Ordine di primo avvio per un nuovo ambiente

1. `cloud-init.sh` (manuale, User data Hetzner o SSH) — bootstrap VPS: k3s, KEDA, cert-manager.
2. Workflow **Infra** (manuale, Environment del nuovo ambiente) — namespace, ghcr-secret, ConfigMap `k9-versions`, minio, k9-notify-secret, traefik-config, ClusterIssuer, CronJob notify/images-gc, Headlamp (opzionale, input `install_headlamp`).
3. Push su `main` → **Build & Deploy** esegue il primo deploy di client e server in staging.
4. Quando pronto per il rilascio: workflow **Tag** (manuale) → assegna la versione reale (tag Git, ri-tag Docker, GitHub Release), senza deployare nulla.
5. Workflow **Promote** (manuale, input `client_version`/`server_version`) → deploya quella versione in produzione (richiede che anche l'Environment `production` abbia già eseguito il passo 2).

**HTTP → HTTPS redirect** (opzionale, dopo che il certificato è attivo):

Aggiorna `k3s/traefik-config.yaml` aggiungendo:
```yaml
    ports:
      web:
        redirectTo:
          port: websecure
```
Poi rilancia il workflow **Infra** per quell'ambiente (`k3s/` è applicato solo da lì, non da `build-deploy.yml`).

---

## Rollback

```bash
# Torna al deploy precedente
kubectl rollout undo deployment/k9-server -n k9
kubectl rollout undo deployment/k9-client -n k9

# Torna a una revisione specifica
kubectl rollout history deployment/k9-server -n k9
kubectl rollout undo deployment/k9-server -n k9 --to-revision=2

# Rollback a un'immagine specifica
kubectl set image deployment/k9-server \
  server=ghcr.io/<owner>/k9-server:1.0.0 -n k9
```

## Sospensione servizi

Per spegnere l'app su un ambiente (tutti i comandi vanno lanciati sulla VPS,
via SSH) senza perdere dati: database su Atlas, immagini sul volume di minIO e
sessioni su Mongo restano intatti.

> **Perché non basta `minReplicas: 0`.** Il `ScaledObject` del server non è
> scritto a mano: lo genera l'operatore del KEDA HTTP Add-on a partire
> dall'`HTTPScaledObject` (`server/k8s/hso.yaml`) e lo riallinea di continuo,
> quindi una modifica diretta viene riportata a `replicas.min: 1`. E anche con
> `min: 0` sull'HSO il server non sarebbe spento: KEDA lo scala a zero dopo
> `scaledownPeriod` senza traffico, ma la prima richiesta a `/api` lo
> risveglia. Per spegnerlo davvero va rimosso l'HSO.

### Sospendere

```bash
# 1. CronJob: senza server fallirebbero ad ogni esecuzione (notify ogni 3 ore)
kubectl patch cronjob k9-notify -n k9 -p '{"spec":{"suspend":true}}'
kubectl patch cronjob k9-images-gc -n k9 -p '{"spec":{"suspend":true}}'

# 2. Server: prima l'HSO (l'operatore rimuove anche il ScaledObject), poi le repliche
kubectl delete httpscaledobject k9-server -n k9
kubectl scale deployment k9-server -n k9 --replicas=0

# 3. Client: Deployment semplice, nessun autoscaler
kubectl scale deployment k9-client -n k9 --replicas=0

# 4. (Facoltativo) minIO — i dati restano sul PersistentVolume
kubectl scale statefulset minio -n k9 --replicas=0

# Verifica: deployment/statefulset a 0/0, nessun hso/scaledobject, cronjob SUSPEND=True
kubectl get deploy,statefulset,hso,scaledobject,cronjob -n k9
```

Mentre è sospesa, chi apre il sito riceve un errore da Traefik: non c'è una
pagina di manutenzione.

> **Attenzione: un deploy la riaccende.** Un push su `main`, `feature/*` o
> `fix/*` avvia `build-deploy.yml`, che riapplica `deployment.yaml`
> (`replicas: 1`) e `hso.yaml` sull'ambiente staging; `promote.yml` fa lo stesso
> in produzione. Se l'app deve restare spenta mentre si continua a sviluppare,
> disabilitare temporaneamente il workflow da GitHub → Actions. CronJob e minIO
> non vengono toccati dai deploy applicativi; una run di `infra.yml` invece
> riporta minIO a 1 replica (i CronJob restano sospesi).

### Riattivare

L'ordine è l'inverso: prima le dipendenze (minIO), poi server e client, infine
autoscaling e CronJob.

```bash
# 1. minIO (se era stato sospeso) — attendere che sia pronto
kubectl scale statefulset minio -n k9 --replicas=1
kubectl rollout status statefulset/minio -n k9

# 2. Server e client
kubectl scale deployment k9-server k9-client -n k9 --replicas=1
kubectl rollout status deployment/k9-server -n k9
kubectl rollout status deployment/k9-client -n k9

# 3. Autoscaling: l'HSO già renderizzato è rimasto sulla VPS dall'ultimo deploy
kubectl apply -f /opt/k9/k8s/server-hso.yaml

# 4. CronJob
kubectl patch cronjob k9-notify k9-images-gc -n k9 -p '{"spec":{"suspend":false}}'

# Verifica
kubectl get deploy,statefulset,hso,cronjob -n k9
curl -s https://<DOMAIN>/api/auth/me   # 401 "Non autenticato" = server raggiungibile
```

In alternativa ai passi 2 e 3, un deploy da GitHub (`build-deploy.yml` con
`force_all` su staging, `promote.yml` in produzione) riporta server, client e
HSO allo stato dei manifest. Non riattiva però CronJob e minIO, che servono
comunque con i passi 1 e 4. Una run di `infra.yml` riporta minIO a 1 replica, ma
**non** toglie la sospensione ai CronJob: i manifest non dichiarano `suspend`, e
`kubectl apply` non azzera un campo che non compare nel manifest. Il passo 4 va
sempre eseguito a mano.

> **Se `/opt/k9/k8s/server-hso.yaml` non c'è** (VPS ricreata, cartella pulita),
> il passo 3 non è eseguibile a mano: il file va renderizzato con `envsubst`
> dal workflow. Usare il deploy da GitHub.

## Headlamp Dashboard (accesso locale)

Opzionale — installato dal workflow **Infra** solo se `install_headlamp=true`
(default). Il token di accesso viene stampato nei log dello step "Applica
l'infrastruttura condivisa" di quella run (non ristampato se non cambia).

```bash
# 1. Sul VPS — avvia proxy (lascialo girare)
ssh -i ~/.ssh/k9_deploy deploy@<IP_VPS>
kubectl port-forward -n headlamp svc/my-headlamp --address='127.0.0.1' 8001:80 &

# 2. Sul tuo PC — apri tunnel SSH
ssh -i ~/.ssh/k9_deploy -L 8001:localhost:8001 -N deploy@<IP_VPS>

# 4. Browser
# http://localhost:8001
```

## Comandi kubectl utili

```bash
kubectl get pods -n k9
kubectl get hso -n k9                            # stato scaling KEDA
kubectl logs -f deployment/k9-server -n k9       # log server live
kubectl get events -n k9 --sort-by='.lastTimestamp'
kubectl describe hso k9-server -n k9             # eventi scaling dettaglio
```

