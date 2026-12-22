# The notavibe.dev site image: frontend/ served by nginx, with the app paths proxied to the app.
# Build from the repo root AFTER the same steps the Pages deploy runs (cache-bust, sitemap), so the
# image serves the same bytes as Pages:
#   SHA=$(git rev-parse HEAD) node .github/scripts/cache-bust.js && node .github/scripts/generate-sitemap.js
#   docker buildx build --platform linux/arm64 -f site/Dockerfile .
# There is no RUN step, so building linux/arm64 on an amd64 runner needs no emulation.
FROM nginxinc/nginx-unprivileged:1.29-alpine@sha256:0c79d56aee561a1d81c63f00eee5fb5fe29279560cdc55e91425133104c7fbe6

LABEL org.opencontainers.image.source="https://github.com/NotAVibe-dev/web" \
      org.opencontainers.image.description="notavibe.dev: the static site plus the proxy to the app"

# Read by envsubst at start (the image's /docker-entrypoint.d/20-envsubst-on-templates.sh).
# ORIGIN_TOKEN has no default and is never baked in: it comes from the app-origin-token Secret at run
# time. Without it nginx refuses to start (unknown variable), so a pod can't come up and send the app
# requests it would 404 anyway.
ENV APP_UPSTREAM=web:8080 \
    APEX_HOST=notavibe.dev \
    PUBLIC_HOST=app.notavibe.dev

COPY site/nginx/default.conf.template site/nginx/app-proxy.inc.template /etc/nginx/templates/
COPY site/nginx/site.inc /etc/nginx/snippets/site.inc
COPY frontend/ /usr/share/nginx/html/

EXPOSE 8080
# The base image already runs as the unprivileged nginx user (uid 101).
