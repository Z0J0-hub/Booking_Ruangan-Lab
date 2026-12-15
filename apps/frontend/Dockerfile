FROM node:24-alpine@sha256:116b800c3754b440ee0aa3ed2f20f5bf3d99a554bfd9adeea09ea8017f6e85f5 AS builder

WORKDIR /app
RUN chown node:node /app
USER node

COPY --chown=node:node apps/frontend/package*.json ./

RUN npm ci --no-audit --no-fund

COPY --chown=node:node apps/frontend/index.html apps/frontend/vite.config.ts apps/frontend/tsconfig*.json apps/frontend/tailwind.config.js apps/frontend/postcss.config.js ./
COPY --chown=node:node apps/frontend/src ./src

ARG VITE_SUPABASE_URL
ARG VITE_SUPABASE_ANON_KEY
RUN node -e "if (!process.env.VITE_SUPABASE_URL || !process.env.VITE_SUPABASE_ANON_KEY) process.exit(1)"

RUN npm run build

FROM ghcr.io/nginx/nginx-unprivileged:1.30.9-alpine-slim@sha256:169b069632fc542f6cee7a4bc7df2c50c27364faa26df14a0fbff44ea2092607 AS production
USER 0:0
RUN apk add --no-cache --upgrade busybox=1.37.0-r32 busybox-binsh=1.37.0-r32 ssl_client=1.37.0-r32

COPY --from=builder /app/dist /usr/share/nginx/html

COPY apps/frontend/nginx/nginx.conf /etc/nginx/conf.d/default.conf
COPY apps/frontend/nginx/nginx-main.conf /etc/nginx/nginx.conf
COPY apps/frontend/nginx/nginx-gateway.conf /etc/nginx/nginx-gateway.conf
COPY apps/frontend/start-policy.sh /usr/local/bin/start-policy.sh
USER 101:101

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
    CMD wget -q --spider http://127.0.0.1:8080/health || exit 1

ENTRYPOINT ["sh", "/usr/local/bin/start-policy.sh"]
CMD ["nginx", "-g", "daemon off;"]
