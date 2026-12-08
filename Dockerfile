# perf. post studio: editor + API + background removal in one Node container.
# HTTPS is handled by the shared Caddy on the Droplet (see DEPLOY.md).
# Debian slim, not Alpine: the background-removal engine (onnxruntime) needs glibc.

# ── 1. build the editor ───────────────────────────────────────────────────────
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY public ./public
COPY src ./src
RUN npm run build

# ── 2. production dependencies only ───────────────────────────────────────────
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ── 3. runtime ────────────────────────────────────────────────────────────────
FROM node:20-bookworm-slim
ENV NODE_ENV=production PORT=8080 USERS_FILE=/app/state/users.json NOTES_DIR=/app/state/notes
WORKDIR /app
COPY --from=deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node server ./server
COPY --chown=node:node data/stats ./data/stats
# accounts and note photos live here → mounted as a volume
RUN mkdir -p /app/state && chown node:node /app/state
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/auth/me').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "server/index.js"]
