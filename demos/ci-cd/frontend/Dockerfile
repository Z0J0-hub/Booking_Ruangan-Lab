FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS builder

WORKDIR /app
RUN chown node:node /app
USER node

COPY --chown=node:node package*.json ./

RUN npm ci --ignore-scripts --no-audit --no-fund

COPY --chown=node:node index.html vite.config.mjs ./
COPY --chown=node:node src ./src

RUN npm run build

FROM ghcr.io/nginx/nginx-unprivileged:1.30.8-alpine-slim@sha256:b0e2380aaf8e6e64528e8e3bd2ca580c358b510388395d65aead739a0eb56b7b AS production

USER 0
RUN apk add --no-cache --upgrade busybox=1.37.0-r32 busybox-binsh=1.37.0-r32 ssl_client=1.37.0-r32 zlib=1.4-r0

COPY --from=builder /app/dist /usr/share/nginx/html

COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY frontend/nginx-main.conf /etc/nginx/nginx.conf
USER 101:101

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -q --spider http://127.0.0.1:8080/health || exit 1

CMD ["nginx", "-g", "daemon off;"]
