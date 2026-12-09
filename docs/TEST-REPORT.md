# Verification report

9 December 2026

| Check | Result |
| --- | --- |
| TypeScript and Vite | Passed. Static production-mode build generated in `dist/` with SPA rewrites and header configuration. The preview build has no hosted Supabase configuration. A separate negative check confirmed the build rejects secret keys. |
| ESLint | Passed. |
| npm audit | Passed. Registry reported zero known dependency vulnerabilities at scan time. |
| Semgrep | Passed. JavaScript and TypeScript registry packs ran 74 rules across 10 TypeScript sources, including the Vite config with zero findings. |
| Gitleaks | Passed. Staged source and Git history scanned with no secrets reported. |
| Playwright public | Passed. Landing navigation, responsive mobile width, dark mode persistence and unauthenticated member/admin redirects. |
| Playwright with intercepted API | Passed. Alumnus admin-route rejection and user markup rendered as text. The browser test used an intercepted Supabase API. |
| Native PostgreSQL 17 | Passed. Migration applied with disposable Supabase-shaped Auth and Storage tables. SQL assertions covered pending and anonymous users, metadata and role escalation, author spoofing, unsafe URLs, message access including admin isolation, avatar ownership and blocking, write quotas, directory opt-out, community interactions, RSVPs, notifications, analytics and audit entries. |
| Full local Supabase integration | Blocked. Three Playwright integration tests were skipped. The Supabase database image pull stalled and exhausted the environment's available storage during retry. |
| Hosted Supabase | Migration `20261209075310_network` applied. Verified RLS on 14 tables, 33 public-schema policies, the Auth signup trigger, the private avatar bucket, and Realtime publication for messages and notifications. Verified the member read and admin RPC deny checks without an admin identity. Email confirmation is enabled. Google OAuth, SMTP delivery and end-to-end live flows remain unverified. |
| Hostinger | Deployment and deployed headers remain unverified. |
| Visual mockup conformance | Unverified. The approved mockup was unavailable. The implemented responsive layout uses the officially supplied logo and campus photography. |

## Reproduce

```sh
npm ci
npm run lint
npm run build
npm audit
npx playwright install chromium
npm test
```

To repeat the SQL assertions with PostgreSQL 17, concatenate `tests/postgres-bootstrap.sql`, the migration, and `tests/postgres-policies.sql` in that order and pass the stream into `psql -X -v ON_ERROR_STOP=1` as the owner of a disposable database. For the full integration suite, follow the local test setup in the README. Google OAuth, hosted SMTP, Supabase network behavior, cross-browser checks, Hostinger headers and live deployment still need staging evidence. The file validation limits are documented in SECURITY.md.
