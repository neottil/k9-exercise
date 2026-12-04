# K9 Exercise — Developer Guide

Guida tecnica per chi lavora sul codice o deve rimettere in piedi
l'infrastruttura. Per la descrizione del progetto e il manuale d'uso vedere il
[README utente](../README.md); per i pattern architetturali dei workflow CI/CD,
[.github/README.md](../.github/README.md).

La guida è divisa per argomento: ogni file sta in piedi da solo, questo indice
serve a trovare il punto giusto.

## Iniziare a lavorare sul progetto

| Documento | Contenuto |
|---|---|
| [Setup locale](setup-locale.md) | Avviare MongoDB, minIO, server e client in locale; generare un token per testare il login |
| [Struttura progetto](struttura-progetto.md) | Albero delle cartelle e convenzioni di lettura dati lato client (TanStack Query, chiavi di cache, stato derivato) |
| [Test](test.md) | Vitest + Testcontainers, struttura della suite, requisito Docker, esecuzione in CI |

## Dati e logica applicativa

| Documento | Contenuto |
|---|---|
| [Indici del database](database.md) | Indici dichiarati negli schema Mongoose, collation italiana, come aggiungerne o modificarne uno |
| [Lista esercizi: paginazione e filtri](lista-esercizi.md) | Contratto di `GET /api/exercises`, traduzione del filter model del DataGrid, visibilità per livello istruttore, fetch lazy del pannello admin |
| [Storico modifiche e audit](storico-e-audit.md) | Stati di `ExerciseChange`, catena di proposte concorrenti, classifiche dell'audit |
| [Gestione immagini esercizi (minIO)](immagini.md) | Upload, storage S3-compatibile, garbage collection dei file orfani |
| [Sistema di notifiche](notifiche.md) | CronJob di notifica agli admin, campo `lastNotifiedAt`, schedule e secret |
| [Integrazione con WordPress](wordpress.md) | Login via JWT firmato dal sito esterno, configurazione lato WordPress, checklist di sicurezza |

## Rilascio e infrastruttura

| Documento | Contenuto |
|---|---|
| [Versioning e tag Git](versioning-e-tag.md) | Tag effimeri `<scope>-<branch>-<data>`, promozione a versione reale, pulizia dei tag di build |
| [CI/CD pipeline](ci-cd.md) | I workflow GitHub Actions, cosa fa ciascuno, secrets e variables richiesti |
| [Infrastruttura in produzione](infrastruttura.md) | k3s sulla VPS, configurazione, rollback, sospensione e riattivazione dei servizi, comandi kubectl utili, Headlamp |
| [Comandi pulizia registry git](pulizia-registry.md) | Rimozione manuale delle immagini GHCR rimaste senza tag |
