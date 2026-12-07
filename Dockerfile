FROM caddy:2.8.4-alpine
COPY . /srv
RUN mv /srv/Caddyfile /etc/caddy/Caddyfile && rm -f /srv/Dockerfile /srv/README.md /srv/vercel.json /srv/.dockerignore
