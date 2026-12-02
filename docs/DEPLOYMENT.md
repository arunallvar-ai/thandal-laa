# Deployment

## Supabase (done)
Project `clflpcyguowihheorwct` (Mumbai). Migrations 0001-0008 applied in order. To rebuild elsewhere: `supabase link --project-ref <ref>` then `supabase db push`.

Auth settings to review in the Supabase dashboard: Site URL and redirect URLs (add the Vercel domain + `/auth/callback`), e-mail confirmation (on by default), password strength / leaked-password protection, and a **Phone provider** (e.g. Twilio) for borrower OTP.

## Vercel (project linked to GitHub; production build READY on commit 15904ae)
Project `thandal-laa` exists with environment variable names `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (production/preview/development). Node 22.x. Vercel Authentication is on (previews need a Vercel login; turn it off for the public production domain when ready).

Steps remaining:
1. Connect GitHub to claude.ai, create repo `thandal-laa`, push this folder to `main`.
2. Vercel dashboard → Project → Settings → Git → Connect the repo (or `vercel git connect`). A push to `main` then deploys to production; other branches create previews.
3. Read the first build log; fix any type/lint error it reports (this is the first real build of the app).
4. Add the production domain to Supabase Auth redirect URLs.
5. Smoke test: sign up, create agency, approve rules, register borrower, create loan, record collection, switch to Tamil.

## CI
`.github/workflows/ci.yml` runs `npm ci`, unit tests, typecheck, lint and build on every push/PR. It needs no secrets (dummy public values are used for the build).
