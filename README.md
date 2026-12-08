# Tap the Bible website

The landing page for the Tap the Bible app: https://tapthebibleapp.com

Static files only (no build step). Deployed on Vercel.

© 2026 Alsuja Interactive LLC

## Hosting
Runs on Railway from this repo: the `Dockerfile` serves the files with Caddy (`Caddyfile`: clean URLs, 404 page, security headers, 1-week asset cache). Home address: https://www.tapthebibleapp.com (the bare domain forwards there).

## App explanations service
`api/explain.mjs` is the Pro "explained" endpoint the app calls (`https://www.tapthebibleapp.com/api/explain`). It does nothing until `ANTHROPIC_API_KEY` and `REVENUECAT_SECRET_KEY` are set in the Vercel project's Environment Variables (Production), with `NODE_ENV=production`.
