# Secrets & Security Handling

## Critical Rule

**Never prefix server-side secrets with `VITE_`.**

Vite statically replaces `import.meta.env.VITE_*` variables at **build time** (`vite build`). These values are baked into the client JavaScript bundle and ship to every user's phone. Anyone can inspect the built `dist/assets/*.js` files and read them.

Server-side secrets must be set in the **Supabase Dashboard** (Edge Functions → select function → Environment Variables), never in `.env` or `.env.example` with a `VITE_` prefix.

---

## Secret Classification

### Client-Side (VITE_* — baked into client bundle, visible to users)

| Variable | Risk if exposed | Mitigation |
|----------|-----------------|------------|
| `VITE_SUPABASE_URL` | Low | Public project URL; limited by RLS policies |
| `VITE_SUPABASE_ANON_KEY` | Low | Anon key; limited by RLS policies |
| `VITE_EVENT_DATE` | Low | Event date string |
| `VITE_ENABLE_PUSH` | Low | Boolean feature flag |
| `VITE_TICKETS_LIVE` | Low | Boolean feature flag |
| `VITE_USE_MOCK` | Low | Boolean feature flag (demo mode) |

These are intended to be in the client bundle. They control feature flags and connect to Supabase with the restricted anon key.

### Server-Side (Edge Function env — NEVER in client bundle)

| Variable | Risk if exposed | Where to set |
|----------|-----------------|--------------|
| `SUPABASE_SERVICE_ROLE_KEY` | **CRITICAL** — full database admin bypasses RLS | Supabase Dashboard → Edge Functions → each function → Env Vars |
| `MOD_CONSOLE_PASSCODE` | High — organizer panel access | Supabase Dashboard → Edge Functions → mod-api → Env Vars |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | High — FCM push access to all devices | Supabase Dashboard → Edge Functions → send-push-broadcast → Env Vars |
| `CMS_SYNC_SECRET` | Medium — CMS sync authorization | Supabase Dashboard → Edge Functions → sync-cms → Env Vars |
| `OPTIMIZE_MEDIA_URL` | Low — URL of optimize-media edge function | Supabase Dashboard → Edge Functions → optimize-media → Env Vars; also Google Sheets script properties |

## How to Set Server-Side Secrets

1. Go to your Supabase project dashboard
2. Navigate to **Edge Functions**
3. Select the function (e.g., `mod-api`, `send-push-broadcast`, `sync-cms`, `optimize-media`)
4. Click **Environment Variables**
5. Add each variable with its value
6. Redeploy the function

### Example (mod-api)
```
Name: MOD_CONSOLE_PASSCODE
Value: tedx2026-prod-secret
```

### Example (send-push-broadcast)
```
Name: FIREBASE_SERVICE_ACCOUNT_JSON
Value: {
  "type": "service_account",
  "project_id": "your-project",
  "private_key_id": "...",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  ...
}
```

## Secret Rotation Procedure

If a secret is compromised:

1. **SUPABASE_SERVICE_ROLE_KEY**: Generate new key in Supabase Project Settings → API. Update in all edge functions. Old key is revoked immediately.
2. **MOD_CONSOLE_PASSCODE**: Change in Edge Functions → mod-api → Environment Variables. Redeploy mod-api. Notify organizers of new passcode.
3. **FIREBASE_SERVICE_ACCOUNT_JSON**: Generate new key in Firebase Console → Project Settings → Service Accounts. Update in Edge Functions → send-push-broadcast → Environment Variables. Redeploy.
4. **CMS_SYNC_SECRET**: Change in Edge Functions → sync-cms → Environment Variables. Update Google Sheets Apps Script to match.
5. **OPTIMIZE_MEDIA_URL**: Change in Edge Functions → optimize-media → Environment Variables. Update Google Sheets script properties to match.

## Passcode Security (Mod Screen)

- **Offline/demo mode**: Passcodes `tedx2026` or `admin` are hardcoded in `src/services/mod.ts`. These only work when `isConfiguredWithProductionSupabase()` returns `false`.
- **Production mode**: Passcode is verified against `MOD_CONSOLE_PASSCODE` in the `mod-api` edge function. The client sends `x-mod-passcode` header; the edge function compares server-side.
- **Session storage**: Verified passcode stored in `sessionStorage` (`tedx_mod_passcode`), cleared on tab close.
- **Reviewer bypass**: Ticket screen OTP `123456` with reviewer email `reviewer@tedx-review.test` — requires BOTH email AND token.

## Reviewer Credentials (Apple Store Review)

| Purpose | Email | OTP/Passcode |
|---------|-------|--------------|
| Ticket unlock | `reviewer@tedx-review.test` or `demo@tedx.test` | `123456` |
| Mod Screen (offline) | — | `tedx2026` or `admin` |

These are for App Store review only. In production (Supabase configured), `app_config.demo_mode` should be set to `'false'` to hide demo shortcuts.

## .gitignore (Critical)

`.env` must **never** be committed. A `.gitignore` file exists in the project root with:

```
.env
.env.local
.env.*.local
node_modules/
dist/
ios/
android/.gradle/
android/app/build/
*.log
.DS_Store
.idea/
.vscode/
*.swp
*.swo
```

If you initialize git, ensure `.gitignore` is committed **before** creating `.env`.

## Audit Checklist for New Maintainers

- [ ] `.env` exists locally with real values (not committed)
- [ ] `.env.example` has placeholder values (committed)
- [ ] No `VITE_*` prefixed secrets in client code
- [ ] `SUPABASE_SERVICE_ROLE_KEY` set in edge function env, not `.env`
- [ ] `MOD_CONSOLE_PASSCODE` set in mod-api edge function env
- [ ] `FIREBASE_SERVICE_ACCOUNT_JSON` set in send-push-broadcast env
- [ ] `CMS_SYNC_SECRET` set in sync-cms & optimize-media env
- [ ] `OPTIMIZE_MEDIA_URL` set in optimize-media env & Google Sheets script properties
- [ ] `google-services.json` in `android/app/` (if push enabled)
- [ ] `VITE_ENABLE_PUSH=false` until Firebase configured
