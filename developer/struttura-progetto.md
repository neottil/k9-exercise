# Struttura progetto

[Indice della guida](README.md)

```
k9-exercise/
├── client/             # React + Vite (SPA)
│   ├── src/
│   │   ├── components/ # Componenti UI (Admin, AppBar, ExerciseTable, Insert, View…)
│   │   ├── hooks/      # Hook riusabili (useDebouncedValue)
│   │   ├── config/
│   │   │   ├── runtime.ts  # Config per-ambiente letta a runtime (non nel bundle)
│   │   │   └── versions.ts # Versioni deployate lette da /versions/ (ConfigMap k9-versions)
│   │   └── ...
│   └── k8s/            # Manifest k8s specifici del client (colocati col codice)
│       ├── deployment.yaml
│       ├── service.yaml
│       ├── configmap.yaml # Config per-ambiente servita su /config/config.json
│       └── ingress.yaml   # Path "/", porta l'annotation cert-manager (TLS)
├── server/             # Express + TypeScript
│   ├── src/
│   │   ├── models/     # Schema Mongoose (Exercise, ExerciseChange, User)
│   │   │               # Exercise ha il campo lastNotifiedAt (Date)
│   │   ├── routes/     # API REST: exercises (incl. /to-approve, /approve-new, /reject-new), auth, notify
│   │   └── middleware/ # requireAuth, requireDbReady
│   └── k8s/            # Manifest k8s specifici del server (colocati col codice)
│       ├── deployment.yaml
│       ├── service.yaml
│       ├── hso.yaml       # HTTPScaledObject KEDA
│       └── ingress.yaml   # Path "/api", nessuna annotation cert-manager (vedi sotto)
├── k3s/                # Infrastruttura condivisa — applicata SOLO da infra.yml
│   ├── namespace.yaml
│   ├── traefik-config.yaml
│   ├── keda-interceptor-svc.yaml
│   ├── cert-manager/
│   │   └── clusterissuer.yaml
│   ├── minio/          # StatefulSet + Service (storage immagini esercizi)
│   ├── notify/         # CronJob notifiche (curlimages/curl)
│   └── images-gc/      # CronJob garbage collection immagini
├── developer/          # Questa guida, un file per argomento (indice in README.md)
├── bruno/              # Collezione Bruno per test API
│   ├── environments/   # development.bru, production.bru
│   └── notify/         # trigger notify.bru
├── scripts/
│   ├── cloud-init.sh   # Inizializzazione VPS (k3s, KEDA, dashboard) — manuale
│   └── docker-lock.sh  # Rigenera package-lock.json su linux/amd64
├── local/
│   └── docker-compose.yml  # MongoDB locale con replica set
└── .github/
    ├── README.md                 # Pattern architetturali dei workflow CI/CD
    └── workflows/
        ├── infra.yml              # Manuale: provisiona k3s/ per un ambiente
        ├── build-deploy.yml       # Push su main: build+deploy condizionale client/server
        ├── deploy-client.yml      # Riutilizzabile (workflow_call): deploy client
        ├── deploy-server.yml      # Riutilizzabile (workflow_call): deploy server
        ├── tag.yml                # Manuale: promozione a versione reale (SOLO versioning)
        ├── promote.yml            # Manuale: deploy in produzione (SOLO deploy, input espliciti)
        └── cleanup-build-tags.yml # Manuale/auto: pulizia tag di build superati
```

## Lettura dati lato client

Ogni lettura dal server passa da **TanStack Query** (`useQuery`), le scritture da
`useMutation`. Il `QueryClient` è configurato in
[main.tsx](../client/src/main.tsx): `retry: false` (gli errori che vediamo sono
401/403/404, riprovarli ritarderebbe solo il messaggio all'utente),
`refetchOnWindowFocus: false`, `staleTime` 30 s.

Non è una scelta estetica: sostituisce il terzetto `data`/`loading`/`error`
scritto a mano dentro un `useEffect`, che la regola
`react-hooks/set-state-in-effect` segnala come antipattern, e porta con sé
cancellazione delle richieste obsolete, deduplica e cache. Le funzioni in
`src/api/` restano i soli punti che conoscono gli endpoint: `queryFn` le chiama,
non fa `fetch` per conto proprio.

Convenzione sulle chiavi: `["exercises", …]`, `["pending", "list" | "detail", id]`,
`["to-approve", "list" | "detail", id]`. Dopo una scrittura si invalida il
prefisso (`invalidateQueries({ queryKey: ["pending", "list"] })`), non si
manipola la cache a mano.

> **Restano due effetti "legittimi"**, entrambi commentati sul posto: il timer di
> [useDebouncedValue](../client/src/hooks/useDebouncedValue.ts) e il ciclo di vita
> degli object URL in
> [ImagesModal](../client/src/components/ExerciseTable/ImagesModal.tsx) — lì si
> creano e revocano risorse del browser, che è esattamente il caso d'uso per cui
> `useEffect` esiste. In nessuno dei due la `setState` è chiamata in modo
> sincrono nel corpo dell'effetto.

> **Stato locale derivato da dati del server**: non si sincronizza con un
> effetto, si monta il componente con `key` e si inizializza `useState` con una
> funzione. È il pattern usato da `ExerciseEditor` (form precompilato),
> `ExerciseDiff` (selezione dei campi da approvare) e `ImagesCarousel`.

