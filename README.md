# Tap the Bible website

The landing page for the Tap the Bible app: https://tapthebibleapp.com

Static files only (no build step). Deployed on Vercel.

© 2026 Alsuja Interactive LLC

## Hosting
Runs on Railway from this repo: the `Dockerfile` serves the files with Caddy (`Caddyfile`: clean URLs, 404 page, security headers, 1-week asset cache). Home address: https://www.tapthebibleapp.com (the bare domain forwards there).
