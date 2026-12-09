# PKAGI Alumni Network

Reconnect. Grow. Give Back.

A React, Vite and TypeScript alumni portal for Padmashree Krutartha Acharya Group of Institutions. Supabase provides authentication, PostgreSQL, private avatar storage and Realtime. The frontend builds into static files that Hostinger can serve from a dedicated HTTPS domain or subdomain.

## Development

Use Node.js 22.12+ or 24, npm, Docker and the Supabase CLI.

```sh
npm ci
supabase start
cp .env.example .env.local
npm run dev -- --host 127.0.0.1 --port 3000
```

Fill `.env.local` using the local Supabase API URL and publishable or anonymous key. Enable Google in the Supabase project to use the Google sign-in button. Local email verification and password reset use the test inbox on port 54324. To review the landing page alone, leave the Supabase variables empty.

| Location | Responsibility |
| --- | --- |
| `src/public.tsx` | Landing page and account entry points |
| `src/app.tsx`, `src/session.ts` | Session state, route protection and dashboard |
| `src/people.tsx` | Profiles, directory, connections, privacy and account controls |
| `src/community.tsx` | Posts, comments, likes, private messages, events and announcements |
| `src/admin.tsx` | Approval workflow, reports, membership analytics and audit log |
| `src/ui.tsx`, `src/styles.css` | Reusable forms, navigation and responsive light/dark design |
| `supabase/migrations` | Schema, grants, RLS, functions, storage and publication |
| `tests` | Public browser checks and disposable Supabase integration tests |

## Verification

```sh
npm run lint
npm run build
npm audit
npx playwright install chromium
npm test
```

For integration tests, supply the local URL and publishable key as environment variables. Set `PKAGI_TEST_SERVICE_KEY` to the disposable local service role key in the shell running Playwright. The integration suite rejects non-local URLs. Use a fresh local database because tests create, exercise and remove users and records. Set `PKAGI_CHROMIUM` if you use an installed Chromium binary.

- [Hostinger and Supabase deployment](docs/DEPLOYMENT.md)
- [Customization and maintenance](docs/CUSTOMIZATION.md)
- [Verification report](docs/TEST-REPORT.md)
- [Security model and reporting](SECURITY.md)
- [Changelog](CHANGELOG.md)
