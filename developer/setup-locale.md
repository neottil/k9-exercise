# Setup locale

[Indice della guida](README.md)

**Prerequisiti**: Node.js 24+, Docker

```bash
# 1. Copia le variabili d'ambiente
cp .env.example .env
# Modifica MONGODB_URI, SESSION_SECRET ecc. nel file .env

# 2. Avvia MongoDB (replica set) e minIO locali
docker compose -f local/docker-compose.yml up -d
# minIO: API http://localhost:9000 · console http://localhost:9001 (minioadmin/minioadmin)

# 3. Server (porta 3001)
cd server && npm install && npm run dev

# 4. Client (porta 5173) — in un altro terminale
cd client && npm install && npm run dev
```

## Testare il login

Il login è sempre e solo tramite token JWT emesso da un sito esterno (WordPress). Per simularlo localmente senza un sito WP reale:

**1. Configurare il `.env`:**

```env
K9_JWT_SECRET=dev-jwt-secret-change-in-prod
```

**2. Avviare server e client** come sopra (il client mostra la pagina "accedi da WordPress").

**3. Generare un token di test** modificando le variabili in cima allo script secondo lo scenario da simulare:

```bash
# scripts/generate-wp-token.mjs — configurare in cima al file:
# EMAIL = "test@esempio.com"
# ROLE  = "viewer"   oppure   "admin"

node scripts/generate-wp-token.mjs
```

Lo script stampa l'URL completo da aprire nel browser:

```
http://localhost:3001/api/auth/wp-callback?token=eyJhbGci...
```

Aprendo quell'URL con server e client in esecuzione, la sessione viene creata e l'app fa redirect a `/` come farebbe con un redirect reale da WordPress.

