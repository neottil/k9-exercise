# Integrazione con WordPress

[Indice della guida](README.md)

Permette di delegare l'autenticazione a WordPress: WP genera un JWT firmato e l'app Node lo valida per creare la sessione. È l'unica modalità di login supportata dall'app.

## Flusso

```
Utente → WordPress (login) → controlla k9_app_access
                                    │ accesso negato → pagina /no-access su WP
                                    │ accesso OK
                                    ▼
                             genera JWT (email + k9_app_role)
                             redirect /api/auth/wp-callback?token=...
                                    │
                                    ▼
                             App Node: valida JWT con segreto condiviso
                             crea sessione cookie { email, role }
                             redirect / (URL pulito)
                                    │
                                    ▼
                             App React: GET /api/auth/me → { email, role }
                             useAuth() disponibile in tutti i componenti
```

Il token nell'URL è **usa e getta**: serve solo per l'handshake iniziale (scadenza: 5 minuti).

---

## Variabili d'ambiente

Nel file `.env` alla root del monorepo:

```env
# Segreto condiviso tra WordPress e app — deve coincidere con wp-config.php
# Generare con: openssl rand -base64 32
K9_JWT_SECRET=stringa-lunga-e-casuale
```

---

## Parte 1 — Configurazione WordPress

### 1.1 Controllo accesso e ruoli tramite user meta

Per ogni utente WP che deve accedere all'app, impostare due campi meta (gestibili dalla pagina **Utenti → Modifica** grazie al codice del §1.4):

| Meta key | Valori | Significato |
|---|---|---|
| `k9_app_access` | `1` / `0` | L'utente può accedere all'app |
| `k9_app_role` | `viewer` / `admin` | Ruolo all'interno dell'app |
| `k9_instructor_level` | `BSS` / `CTS` | Livello istruttore: BSS = Balance Safe and Sound, CTS = Cross Trainer Specialist (default: `BSS`) |

Il ruolo WP (administrator, editor, subscriber…) è indipendente dal ruolo app.

### 1.2 Segreto condiviso in `wp-config.php`

Aprire `wp-config.php` (nella cartella principale di WordPress) e aggiungere queste due righe **prima** della riga `/* That's all, stop editing! */`:

```php
define( 'K9_JWT_SECRET', 'stringa-lunga-e-casuale-identica-a-quella-nel-env-app' );
define( 'K9_APP_URL',    'https://app.miodominio.com' );
```

### 1.3 Codice PHP — plugin Code Snippets (consigliato)

Non è richiesta nessuna libreria esterna: il JWT HS256 viene generato con `hash_hmac`, funzione nativa di PHP.

Installare il plugin gratuito **Code Snippets** da WordPress → Plugin → Aggiungi nuovo, poi creare **due snippet separati**.

**Snippet A — Redirect con JWT** (obbligatorio):

```php
// Genera JWT HS256 senza librerie esterne
function k9_jwt_encode( array $payload, string $secret ): string {
    $b64 = fn( $s ) => rtrim( strtr( base64_encode( $s ), '+/', '-_' ), '=' );
    $header = $b64( json_encode( [ 'alg' => 'HS256', 'typ' => 'JWT' ] ) );
    $body   = $b64( json_encode( $payload ) );
    $sig    = $b64( hash_hmac( 'sha256', "$header.$body", $secret, true ) );
    return "$header.$body.$sig";
}

// Redirect verso l'app con JWT
function k9_redirect_to_app() {
    if ( ! is_user_logged_in() ) {
        wp_redirect( wp_login_url( add_query_arg( 'k9_redirect', '1', home_url( '/' ) ) ) );
        exit;
    }

    $user = wp_get_current_user();

    $has_access = get_user_meta( $user->ID, 'k9_app_access', true );
    if ( ! $has_access ) {
        wp_redirect( home_url( '/no-access' ) );
        exit;
    }

    if ( ! defined( 'K9_JWT_SECRET' ) || ! defined( 'K9_APP_URL' ) ) {
        wp_die( 'K9_JWT_SECRET o K9_APP_URL non definiti in wp-config.php' );
    }

    $now   = time();
    $token = k9_jwt_encode( [
        'iat'              => $now,
        'exp'              => $now + 300,
        'email'            => $user->user_email,
        'username'         => $user->user_login,
        'role'             => get_user_meta( $user->ID, 'k9_app_role', true ) ?: 'viewer',
        'instructor_level' => get_user_meta( $user->ID, 'k9_instructor_level', true ) ?: 'BSS',
    ], K9_JWT_SECRET );

    wp_redirect( K9_APP_URL . '/api/auth/wp-callback?token=' . urlencode( $token ) );
    exit;
}

add_action( 'template_redirect', function () {
    if ( isset( $_GET['k9_redirect'] ) ) {
        k9_redirect_to_app();
    }
} );
```

**Snippet B — Campi K9 App nel profilo utente** (consigliato per gestire gli utenti dall'admin WP):

```php
// Campi K9 App nella pagina profilo utente (visibili solo agli admin WP)
add_action( 'show_user_profile', 'k9_user_profile_fields' );
add_action( 'edit_user_profile', 'k9_user_profile_fields' );

function k9_user_profile_fields( WP_User $user ) {
    if ( ! current_user_can( 'edit_users' ) ) return;
    $has_access       = get_user_meta( $user->ID, 'k9_app_access', true );
    $role             = get_user_meta( $user->ID, 'k9_app_role', true ) ?: 'viewer';
    $instructor_level = get_user_meta( $user->ID, 'k9_instructor_level', true ) ?: 'BSS';
    ?>
    <h3>K9 Exercise App — Accesso</h3>
    <table class="form-table">
        <tr>
            <th>Abilita accesso app</th>
            <td>
                <input type="checkbox" name="k9_app_access" value="1"
                    <?php checked( $has_access, '1' ); ?> />
            </td>
        </tr>
        <tr>
            <th>Ruolo</th>
            <td>
                <select name="k9_app_role">
                    <option value="viewer" <?php selected( $role, 'viewer' ); ?>>Viewer</option>
                    <option value="admin"  <?php selected( $role, 'admin'  ); ?>>Admin</option>
                </select>
            </td>
        </tr>
        <tr>
            <th>Livello istruttore</th>
            <td>
                <select name="k9_instructor_level">
                    <option value="BSS" <?php selected( $instructor_level, 'BSS' ); ?>>BSS</option>
                    <option value="CTS" <?php selected( $instructor_level, 'CTS' ); ?>>CTS</option>
                </select>
            </td>
        </tr>
    </table>
    <?php
}

add_action( 'personal_options_update',  'k9_save_user_profile_fields' );
add_action( 'edit_user_profile_update', 'k9_save_user_profile_fields' );

function k9_save_user_profile_fields( int $user_id ) {
    if ( ! current_user_can( 'edit_user', $user_id ) ) return;
    update_user_meta( $user_id, 'k9_app_access', isset( $_POST['k9_app_access'] ) ? '1' : '0' );
    $allowed_roles = [ 'viewer', 'admin' ];
    $role = sanitize_text_field( $_POST['k9_app_role'] ?? 'viewer' );
    update_user_meta( $user_id, 'k9_app_role', in_array( $role, $allowed_roles ) ? $role : 'viewer' );
    $allowed_levels = [ 'BSS', 'CTS' ];
    $level = sanitize_text_field( $_POST['k9_instructor_level'] ?? 'BSS' );
    update_user_meta( $user_id, 'k9_instructor_level', in_array( $level, $allowed_levels ) ? $level : 'BSS' );
}
```

### 1.4 Azioni di gruppo — Accesso e livello istruttore

Per gestire più utenti contemporaneamente dalla lista **Utenti → Tutti gli utenti**, aggiungere uno snippet in Code Snippets (snippet separato, esegui ovunque):

```php
// Aggiunge azioni di gruppo per accesso K9 App e livello istruttore
add_filter('bulk_actions-users', function($actions) {
    $actions['k9_enable_access']  = 'K9: Abilita accesso';
    $actions['k9_disable_access'] = 'K9: Disabilita accesso';
    $actions['k9_level_bss']      = 'K9: Livello → BSS';
    $actions['k9_level_cts']      = 'K9: Livello → CTS';
    return $actions;
});

add_filter('handle_bulk_actions-users', function($redirect_to, $action, $user_ids) {
    if ($action === 'k9_enable_access') {
        foreach ($user_ids as $uid) update_user_meta($uid, 'k9_app_access', '1');
        return add_query_arg('k9_bulk_updated', count($user_ids), $redirect_to);
    }
    if ($action === 'k9_disable_access') {
        foreach ($user_ids as $uid) update_user_meta($uid, 'k9_app_access', '0');
        return add_query_arg('k9_bulk_updated', count($user_ids), $redirect_to);
    }
    if ($action === 'k9_level_bss') {
        foreach ($user_ids as $uid) update_user_meta($uid, 'k9_instructor_level', 'BSS');
        return add_query_arg('k9_bulk_updated', count($user_ids), $redirect_to);
    }
    if ($action === 'k9_level_cts') {
        foreach ($user_ids as $uid) update_user_meta($uid, 'k9_instructor_level', 'CTS');
        return add_query_arg('k9_bulk_updated', count($user_ids), $redirect_to);
    }
    return $redirect_to;
}, 10, 3);

// Notifica di conferma dopo l'azione
add_action('admin_notices', function() {
    if (!empty($_REQUEST['k9_bulk_updated'])) {
        $n = intval($_REQUEST['k9_bulk_updated']);
        echo '<div class="notice notice-success is-dismissible"><p>' .
             esc_html(sprintf('%d utenti aggiornati.', $n)) .
             '</p></div>';
    }
});
```

Selezionare gli utenti dalla lista, scegliere l'azione dal menu a tendina "Azioni di gruppo" e cliccare **Applica**.

### 1.5 Link di accesso all'app

L'URL da esporre agli utenti (nel menu WP o in una pagina dedicata):

```
https://miodominio-wp.com/?k9_redirect=1
```

Chiunque clicchi questo link viene autenticato su WP (se non lo è già) e poi rediretto all'app con il JWT. Gli utenti senza `k9_app_access = 1` finiscono sulla pagina `/no-access`.

---

## Parte 2 — App Node.js (già implementato)

Le seguenti modifiche sono già presenti nel codice:

- `jsonwebtoken` installato come dipendenza del server
- Route `GET /api/auth/wp-callback` in `server/src/routes/auth.ts`: valida il JWT, crea `req.session.user = { email, role }` e fa redirect a `/`
- La pagina `/login` lato client mostra sempre il messaggio informativo "accedi da WordPress" (nessun form email+password)

---

## Parte 3 — Test dell'integrazione in locale

### 3.1 Script di generazione token

Lo script `scripts/generate-wp-token.mjs` simula il token che WordPress produrrebbe. Configurare le variabili in cima al file:

```js
const EMAIL           = "test@esempio.com";
const ROLE            = "viewer";   // "viewer" | "admin"
const EXPIRES_SECONDS = 300;
```

Eseguire:

```bash
node scripts/generate-wp-token.mjs
```

Output:

```
─────────────────────────────────────────────
  email  : test@esempio.com
  role   : viewer
  scade  : 14:35:22 (tra 300s)
─────────────────────────────────────────────

Token JWT:
eyJhbGci...

URL di test (apri nel browser con il server in esecuzione):
http://localhost:3001/api/auth/wp-callback?token=eyJhbGci...
```

Aprire l'URL nel browser: se il server è in esecuzione con `K9_JWT_SECRET` configurato, l'app crea la sessione e fa redirect a `/`.

### 3.2 Verifica manuale

```bash
K9_JWT_SECRET=test-secret node scripts/generate-wp-token.mjs
# Copiare l'URL e aprirlo nel browser
```

2. **Produzione**: verificare che il dominio WP e quello dell'app usino HTTPS — il token viaggia nell'URL.

3. **Scadenza**: il token ha `exp` a 5 minuti. Se il redirect impiega troppo, aumentare il valore in WP (`$issued_at + 300`).

---

## Sicurezza checklist

| Punto | Dettaglio |
|-------|-----------|
| **Segreto JWT lungo** | Minimo 32 caratteri — `openssl rand -base64 32` |
| **Scadenza token breve** | 5 minuti (`exp: now + 300`) sono sufficienti per il redirect |
| **HTTPS obbligatorio** | Il token viaggia nell'URL: senza HTTPS è intercettabile |
| **`SESSION_SECRET` ≠ `K9_JWT_SECRET`** | Segreti con scopi diversi, non riutilizzare lo stesso valore |
| **Accesso per utente** | Solo gli utenti WP con `k9_app_access = 1` ricevono il JWT |
| **Ruolo separato dal ruolo WP** | `k9_app_role` è indipendente da administrator/editor/subscriber |
| **Rimuovere `ADMIN_SEED_*` dal `.env`** | Dopo il primo avvio eliminare o commentare le variabili di seed |
| **Token one-time (opzionale)** | WP salva il token in DB e lo invalida dopo il primo uso |

