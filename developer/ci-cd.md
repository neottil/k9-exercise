# CI/CD pipeline

[Indice della guida](README.md)

Sette workflow con responsabilità separate. Per la logica di versioning che ci
sta sotto vedere [Versioning e tag Git](versioning-e-tag.md); per i pattern
architetturali completi, [`.github/README.md`](../.github/README.md).

| Workflow | Trigger | Scopo |
|---|---|---|
| `infra.yml` | Manuale | Provisiona/aggiorna l'infrastruttura condivisa (`k3s/`) per un Environment, incluso Headlamp (opzionale, input `install_headlamp`). Da lanciare una tantum per ambiente, prima del primo deploy applicativo. |
| `build-deploy.yml` | Push su `main`, `feature/*`, `fix/*`, o manuale (input `force_all`) | Builda le immagini Docker cambiate e le deploya in **staging**, in modo condizionale e indipendente per scope (client/server). Con `force_all` ribuilda e rideploya tutto, ignorando il diff — utile es. dopo aver ricreato il namespace da zero. |
| `deploy-client.yml` / `deploy-server.yml` | Solo `workflow_call` (riutilizzabile) | Applicano i manifest `<scope>/k8s/*`, verificano il rollout, aggiornano `k9-versions`. Chiamati sia da `build-deploy.yml` (staging) sia da `promote.yml` (produzione) — nessuna logica di deploy duplicata. |
| `tag.yml` | Manuale | Assegna la versione reale allo stato deployato su `main`, senza rebuild: tag Git, ri-tag Docker, GitHub Release. **Non deploya.** |
| `promote.yml` | Manuale, input `client_version`/`server_version` | Deploya in **produzione** la versione indicata richiamando `deploy-client.yml`/`deploy-server.yml`. **Non tagga né rilascia.** |
| `cleanup-build-tags.yml` | Manuale, o automatico dopo `tag.yml` | Ripulisce i tag Git e le immagini Docker dei build superati. |

> **Staging è un solo ambiente condiviso, non uno per branch.** `feature/*`/`fix/*`
> deployano davvero su staging (deploy automatico intenzionale, per testare senza
> passare da `main`), ma è lo stesso Deployment/VPS usato da `main` e da qualunque
> altro branch feature/fix in corso: chi pusha per ultimo sovrascrive quello che
> c'era prima, a prescindere dal branch. Non c'è isolamento per branch
> sull'ambiente reale — solo i tag Git (`<scope>-<branch>-<data>`) restano separati
> per branch. `tag.yml`/`promote.yml` (produzione) continuano a considerare
> **solo** i tag `<scope>-main-*`: un push da un branch feature non tocca mai,
> nemmeno indirettamente, cosa può essere promosso in produzione.

> **Riepilogo per-step**: ogni step che decide/calcola qualcosa di rilevante
> (versioni, se serve un rebuild, quale immagine verrà deployata e perché, esito
> del rollout) scrive subito il proprio pezzo nel Job Summary della run, non solo
> il job `summary` finale — così anche se un job successivo fallisce, il Summary
> mostra comunque tutto ciò che era stato deciso fino a quel punto. Vedi pattern 8
> in [`.github/README.md`](../.github/README.md).

```
push su main / feature/* / fix/*
    │
    ▼
versions            — per client e server: diff dall'ultimo tag <scope>-<branch>-*
    │                  (solo codice → rebuild; solo <scope>/k8s/ → deploy senza
    │                  rebuild; niente → il job di deploy non gira)
    ▼
build-client / build-server           ←─ condizionale, in parallelo
    │  docker/build-push-action → ghcr.io/<owner>/k9-{client,server}:<data>
    ▼
resolve-client-image / resolve-server-image
    │  determina quale tag deployare (quello appena buildato, o l'ultimo
    │  già deployato con successo se era solo un cambio manifest)
    ▼
deploy-client / deploy-server         ←─ chiama deploy-client.yml/deploy-server.yml
    │  (environment: staging) — render manifest, scp, ssh kubectl apply, rollout,
    │  patch ConfigMap k9-versions (ogni scope solo la propria chiave)
    ▼
register-client-tag / register-server-tag
    │  crea (sempre nuovo, mai spostato) il tag <scope>-main-<data>
    ▼
cleanup-registry     — tiene le 3 immagini più recenti per repository
    ▼
summary              — sempre (anche se step precedenti falliscono)
```

`tag.yml` (manuale, separato) legge `<scope>/package.json` al commit dell'ultimo tag
`<scope>-main-*`, assegna la versione reale, ri-tagga l'immagine Docker senza
rebuild e crea la GitHub Release. **Non deploya nulla.** `promote.yml` (manuale,
separato) riceve `client_version`/`server_version` come input, verifica che i tag
esistano, e deploya in produzione richiamando **gli stessi**
`deploy-client.yml`/`deploy-server.yml` usati in staging (con
`environment: production` e la versione come `image_tag`) — vedi sezione
[Versioning e tag Git](versioning-e-tag.md) sopra per i dettagli.

**Aggiornamento versioni**: la versione promuovibile è quella nel `package.json`
dello scope. Modificalo manualmente quando decidi cosa deve finire nella
prossima release, poi lancia `tag.yml` — non serve farlo ad ogni commit, solo
prima di un rilascio. Il deploy in produzione (`promote.yml`) è un passo
separato, da eseguire quando decidi di far girare quella versione.

**Dove si vedono le versioni deployate**: nella pagina **Info** dell'app. Il client
non interroga il backend per ottenerle: la ConfigMap `k9-versions` è montata come
volume nel pod del client e nginx la serve su `/versions/<CHIAVE>`
(`CLIENT_VERSION`, `SERVER_VERSION`, `INFRA_VERSION`), letta da
`client/src/config/versions.ts`. Così la pagina resta consultabile anche quando
KEDA ha scalato il server a zero, e i valori si aggiornano da soli — kubelet
propaga le modifiche alla ConfigMap nel volume — anche quando a deployare è uno
scope diverso dal client. In sviluppo locale quei file non esistono e la pagina
mostra `N/A`.

## Aggiornamento dipendenze e package-lock.json

I Dockerfile usano `npm ci` che installa **esattamente** le versioni nel `package-lock.json`. Il problema è che un lockfile generato su Windows non include i pacchetti nativi linux/amd64 (es. `@emnapi/core`, varianti esbuild per Linux), causando un errore di build in CI.

**Ogni volta che aggiorni le dipendenze** (`npm install <pacchetto>`, `npm audit fix`, ecc.) devi rigenerare il lockfile su Linux prima di committare:

```bash
# Da eseguire in WSL nella directory root del progetto
npm run lock:docker
```

Lo script (`scripts/docker-lock.sh`) avvia un container `node:24-alpine` per ciascun package (`client/`, `server/`) e rigenera il relativo `package-lock.json` con i pacchetti corretti per linux/amd64 usando `npm install --package-lock-only`: aggiorna **solo il lockfile**, senza toccare `node_modules`, quindi il dev su Windows continua a funzionare normalmente. Al termine committa i lockfile aggiornati.

> **Prerequisito**: Docker deve essere disponibile nella sessione WSL (`docker --version` deve rispondere). Se si usa Docker Desktop su Windows con integrazione WSL2, è sufficiente che Docker Desktop sia avviato.

## Secrets e Variables richiesti

Configurare in **GitHub → Settings → Secrets and variables → Actions**.

### Secrets

I secret sono configurati **per environment** (staging / production) in GitHub → Settings → Environments.

| Nome | Descrizione | Usato da |
|------|-------------|----------|
| `VPS_HOST` | IP del VPS | `infra`, `build-deploy`, `tag` |
| `VPS_SSH_KEY` | Chiave privata SSH (`~/.ssh/k9_deploy`) — non il `.pub` | `infra`, `build-deploy`, `tag` |
| `GHCR_PAT` | Personal Access Token GitHub con scope `read:packages` ¹ | `infra`, `build-deploy`, `tag` |
| `WORKFLOW_PAT` | Personal Access Token GitHub con scope `workflow` (repository secret, non per-environment) ⁵ | `tag` |
| `MONGODB_URI` | Stringa di connessione MongoDB Atlas | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `SESSION_SECRET` | Stringa random — `openssl rand -hex 32` | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `K9_JWT_SECRET` | Segreto condiviso con WordPress per firmare/verificare il JWT — `openssl rand -base64 32` ⁴ | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `API_KEY` | Token per autenticare il CronJob sulla route `/api/admin/notify` ² | `infra` |
| `SMTP_PASS` | Password SMTP / App Password Gmail ³ | `infra` |
| `MINIO_ROOT_PASSWORD` | Password root minIO — `openssl rand -hex 32` | `infra` |

> ¹ Serve al VPS per fare `imagePullSecrets` da GHCR. Crearlo in: profilo GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic) → `read:packages`.
>
> ² Generarlo con uno di questi comandi:
> ```bash
> # bash / macOS / Linux
> openssl rand -hex 32
> ```
> ```powershell
> # PowerShell / Windows
> node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
> ```
>
> ³ Gmail richiede un **App Password** (non la password dell'account). Abilitare prima la verifica in due passaggi, poi: Google Account → Sicurezza → Verifica in 2 passaggi → App password.
>
> ⁴ Deve coincidere esattamente con `K9_JWT_SECRET` definito in `wp-config.php`. Usare valori diversi per staging e production. Non riutilizzare lo stesso valore di `SESSION_SECRET`.
>
> ⁵ Necessario perché `tag.yml` tagga un commit "vecchio" (l'ultimo `<scope>-main-*` deployato, non la punta attuale di `main`): il `GITHUB_TOKEN` di default rifiuta il push di un tag se il contenuto di `.github/workflows/` in quel commit non è identico a quello dell'ultimo commit di un branch — condizione quasi certa una volta che i workflow evolvono nel tempo. Crearlo in: profilo GitHub → Settings → Developer settings → Personal access tokens → Tokens (classic o fine-grained scoped a questo repo) → permesso "Workflows: Read and write" (`workflow` per i classic token). **Non riusare `GHCR_PAT`** per questo: quel token finisce in un Secret Kubernetes persistito sul cluster (per l'`imagePullSecret`), mentre `WORKFLOW_PAT` deve restare confinato ai secret di GitHub Actions — dargli anche scope `workflow` esporrebbe la possibilità di modificare i workflow CI/CD a chiunque legga quel Secret k8s.

### Variables

| Nome | Valore esempio | Descrizione | Usato da |
|------|---------------|-------------|----------|
| `VPS_USER` | `deploy` | Utente SSH sul VPS (creato da cloud-init) | `infra`, `build-deploy`, `tag` |
| `DOMAIN` | `k9.tuodominio.com` | Dominio per ingress e KEDA HTTPScaledObject. Senza schema | `build-deploy`, `tag` (render di `client/k8s/ingress.yaml`, `server/k8s/{ingress,hso,deployment}.yaml`) |
| `LETSENCRYPT_EMAIL` | `tua@email.com` | Email per la registrazione ACME Let's Encrypt (riceve avvisi di scadenza) | `infra` (render di `k3s/cert-manager/clusterissuer.yaml`) |
| `ENABLE_WITH_OPERATION_FILTER` | `false` | Feature flag del filtro "con operatività", letto a runtime dal client ⁶ | `build-deploy` / `promote` (deploy-client) |
| `LOGIN_SITE_URL` | `https://www.k9crosstraining.com` | URL del sito esterno che genera il token di accesso (modalità `token`), letto a runtime dal client ⁶ e dal server (link nelle mail di notifica). Includere lo schema `https://` (se manca viene aggiunto automaticamente, sia lato client sia lato server) | `build-deploy` / `promote` (deploy-client **e** deploy-server) |
| `SMTP_HOST` | `smtp.gmail.com` | Host SMTP per le notifiche email | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `SMTP_PORT` | `587` | Porta SMTP | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `SMTP_USER` | `tuagmail@gmail.com` | Indirizzo email mittente | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `NOTIFY_RECIPIENTS` | `a@esempio.com,b@esempio.com` | Destinatari notifiche, separati da virgola | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `LOG_LEVEL` | `debug` | Attiva l'access log per-richiesta (metodo/path/status/durata) quando vale `debug`; default `info` (silenzioso) se assente. Impostarla solo sull'environment `staging`, mai su `production` | `build-deploy` (deploy-server), `tag` (deploy-production-server) |
| `MINIO_ROOT_USER` | | Utente root minIO (storage immagini) | `infra` |

> ⁶ **Configurazione del client risolta a runtime, non compilata nel bundle.** L'immagine Docker del client viene costruita **una sola volta** (in staging) e poi promossa in produzione **ri-taggando la stessa immagine senza rebuild** (vedi `tag.yml`). Se queste variabili fossero passate come build-arg `VITE_*`, Vite le compilerebbe nel bundle e la produzione mostrerebbe per sempre i valori di staging. Vengono invece scritte nella ConfigMap `k9-client-config` (`client/k8s/configmap.yaml`) da `deploy-client.yml`, con le Variables dell'ambiente di destinazione; la ConfigMap è montata come file servito da nginx su `/config/config.json` e letta all'avvio da `client/src/config/runtime.ts`, prima del primo render. In sviluppo locale quel file non esiste e si ricade sulle `VITE_*` del `.env` alla root del monorepo.

