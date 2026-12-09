# Security

Report potential issues privately to an authorized PKAGI site or Supabase administrator. Use the contact information on the official institute website after deployment. Include the affected route, expected behavior, observed behavior and a redacted account context. Avoid publishing credentials, private messages or student data. [Official PKAGI website](https://pkagi.in/)

## Controls

- Public clients use the Supabase publishable or anon key. PostgreSQL RLS and column-level grants enforce member ownership, account status and admin authorization. Public Auth metadata never grants roles. Approval requires verified email.
- Private message reads, writes and Realtime events require an accepted connection between active, unblocked participants. Admin permissions omit private-message access. Database operators with privileged infrastructure access can access stored records.
- User-authored content renders as text. Profile URLs are restricted at both the browser and database to HTTPS LinkedIn profile URLs. Hostinger deployment includes a restrictive CSP, HTTPS configuration guidance and other browser security headers.
- Avatar storage is private. The bucket enforces a 2 MB limit and an image MIME allowlist. RLS restricts writes to the member's single avatar path. The UI checks signatures and decodes and re-encodes uploads, and renders private downloads as rasterized object URLs. PostgreSQL applies per-account rate limits to posts, comments, likes, messages, connection requests, blocks, RSVPs and reports.
- Supabase manages PKCE sessions and tokens. Role and approval checks read database state, so old JWT claims cannot retain a removed application role. The audit log records approval decisions, blocks, reports, moderation actions and event and announcement changes. Supabase Auth logs supplement those application events.

## Residual risks and operating requirements

- Storage enforces declared MIME type and size. A direct authenticated Storage API client can mislabel its own upload, bypass browser-side decoding, and repeatedly overwrite its avatar. Private storage and raster-only rendering reduce exposure. A production policy that requires server-side byte validation, malware scanning or upload quotas needs a trusted upload service and removal of direct member uploads.
- Auth tokens persist in browser storage for the static SPA. A same-origin script execution defect could expose them. Restrict scripts with CSP, verify the deployed headers, and keep dependencies patched.
- The app uses connection-based access control. Database operators can read stored messages. Blocking or disconnecting deletes the connection and its messages, subject to infrastructure backups and retention.
- Google, production SMTP, project configuration, deployed headers, abuse thresholds, and backup recovery require verification in the intended deployment. Review the [test report](docs/TEST-REPORT.md) for executed checks and gaps.
