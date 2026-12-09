# Hostinger deployment

## Prepare Supabase

1. Use the supplied project at `https://hqcufiryuhlirguheond.supabase.co`, or provision a separate staging project. Back up an existing database and inspect its migration history and public schema before applying this initial migration. The migration creates alumni tables and backfills membership records for existing Auth users.
2. Authenticate the Supabase CLI as a project operator. Link and inspect the proposed migrations before applying them.
   ```sh
   supabase link --project-ref hqcufiryuhlirguheond
   supabase db push --dry-run
   supabase db push
   ```
3. In Authentication, enable email confirmation, require a minimum of 12 password characters, configure SMTP with a verified sending domain, and configure Auth rate limits and a supported CAPTCHA provider if needed. If you enable CAPTCHA, integrate the provider widget and pass its token in Auth create-account, login and recovery calls before enabling enforcement. Keep session duration, MFA policy and Auth logging aligned with institutional requirements.
4. Set the Auth Site URL to the final HTTPS origin. Allow the precise `/login` and `/reset-password` redirects on that origin. The provided PKCE flow expects email links to be opened in the browser that initiated the request. Leave broad redirect wildcards out of the production list.
5. In Google Cloud, create a web OAuth client and authorize the callback URI displayed in the Supabase Google provider settings. Enter the Google client ID and secret in Supabase. Add authorized domains, complete consent-screen setup and test the resulting flow in staging.
6. Bootstrap the first administrator after the chosen account has verified its email. Run the following in the Supabase SQL Editor as a database operator after replacing the UUID. Check that it returns exactly one account. Every subsequent promotion to administrator requires a trusted database operator.

```sql
with promoted as (
  update public.members as m
  set role='admin', status='approved'
  from auth.users as u
  where m.id=u.id and u.email_confirmed_at is not null
    and u.id='00000000-0000-0000-0000-000000000000'::uuid
  returning m.id
)
insert into public.audit_log(action,subject)
select 'operator.admin_granted',id from promoted
returning subject;
```

## Build and upload

Set only `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.production.local` or in the build environment. Vite embeds these values in the bundle. Use an HTTPS URL and a publishable or legacy anon key. Service role keys belong in trusted server tooling.

```sh
npm ci
npm run lint
npm run build
```

If using a different Supabase origin, update both HTTPS and WSS entries in the CSP in `public/.htaccess` before building. Upload the contents of `dist/`, including the hidden `.htaccess`, to the configured Hostinger domain's document root, typically `public_html`. The supplied rewrite rules support direct visits and reloads on nested routes. Redirect HTTP to HTTPS at the host and enable HSTS once HTTPS and the hostname are stable. For a subdirectory or a server without Apache-compatible rewrite rules, adapt Vite's base, the router basename, absolute asset paths and redirect configuration together.

Keep a versioned copy of the previous frontend for rollback. Database rollback requires an explicit migration or restore plan compatible with user data written after deployment.

## Release verification

Check a direct load of `/login` and `/reset-password`, the HTTPS response headers, all three account roles and statuses, Google OAuth, real email confirmation and recovery, uploads, Realtime, and admin approval using dedicated staging accounts. Verify that the Supabase API returns no private messages for outsiders. Use the observed Hostinger response headers to confirm CSP and cache behavior. Configure database backup verification, uptime monitoring, SMTP monitoring, and log retention before opening enrollment.
