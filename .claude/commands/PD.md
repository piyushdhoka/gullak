---
description: "PD = Push and Deploy (also Piyush Dhoka). Check, commit, push to GitHub main, deploy changed Supabase functions and the website, then verify it's live."
argument-hint: "[optional commit message]"
---

# PD: push and deploy Gullak

The user typed `/PD`, which is their go-ahead to commit, push to `main` and deploy, right now, without asking
again. Do the steps below in order and stop at the first failure: say what failed and fix it if the fix is
obvious and small; otherwise ask.

Commit message: use `$ARGUMENTS` if given; otherwise write one that says what changed, in the repo's style
(a short subject, then plain lines). Never add attribution lines.

## 1. Check
From the repo root:
- `npx vitest run`
- `npm run typecheck`
- `cd apps/mobile && npx expo lint`

All three must pass.

## 2. Commit
- Run `git status`. Stage everything except `.claude/launch.json` and anything secret (`.env*`, `*.pem`,
  keys, tokens).
- Never commit IPs, keys or capture keys; the repo is public.
- If nothing changed, skip to step 4: deploy what's on `main` already.

## 3. Push
- `git fetch origin`
- If `origin/main` has commits we don't, rebase onto it (`git rebase origin/main`), resolve conflicts keeping
  both sides' intent, and re-run step 1.
- Push: `git push origin HEAD:main`. Never force-push.

## 4. Deploy what changed
Compare against what was last deployed: the files changed in this push, or `git diff HEAD~1` when nothing new
was pushed.

**Supabase Edge Functions.** Deploy only if `supabase/functions/**` or `packages/core/src/**` changed:
- For each changed function (`ingest`, `ask`, `why`, `config`; a change in `packages/core` or `_shared` means
  every function that imports it), run:
  `npx -y supabase@latest functions deploy <name> --remote=rupjxysgksruhhlokbvx --use-api --yes --no-verify-jwt`
  (`ask` keeps JWT verification: deploy it without `--no-verify-jwt`).
- Never touch any other Supabase project.

**Database migrations.** Never apply these as part of PD. If `supabase/migrations/` has a new file, stop and ask
first, saying what it does.

**Website.** Deploy if anything under `apps/mobile/` other than `modules/**` and `android`-only code changed.
Run it in PowerShell:
- `$env:GULLAK_HOST`: the IP of `origin.gullak.sparkstudio.co.in`, looked up at run time
  (`[System.Net.Dns]::GetHostAddresses(...)`). Never written to a file.
- `$env:GULLAK_KEY`: the SSH key path from your memory (reference "gullak-deploy-key"). If you don't know it,
  ask the user.
- Then run `.\infra\deploy.ps1` from the repo root.

**Android APK.** Not part of PD: it needs a version bump, an EAS build and a GitHub release. If native code
changed (`modules/**`, `app.json` plugins or permissions), say so and suggest a release.

## 5. Verify
- `curl` `https://gullak.sparkstudio.co.in/` and the pages touched by the change: expect 200, and grep for one
  piece of new text.
- If `ingest` was deployed, POST to `https://gullak.sparkstudio.co.in/ingest/cap_0000` with a fake key:
  expect 401.

## 6. Report
In a few lines:
- the commit hash;
- what was deployed (functions, website), or "nothing to deploy";
- what was verified;
- anything left that needs a release or a migration.
