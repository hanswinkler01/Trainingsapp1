# Multi-Stage: Stage 1 baut das Frontend (dist/), Stage 2 ist das schlanke Runtime-Image.
# Node 25: node:sqlite ist eingebaut (keine nativen Deps), TS wird per Type-Stripping direkt ausgeführt.

# ---- Stage 1: Build ----
FROM node:25-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

# ---- Stage 2: Runtime ----
FROM node:25-alpine AS runtime
ENV NODE_ENV=production
ENV PORT=3000
ENV FITNESS_DB=/data/fitness.db
WORKDIR /app

# Nur Runtime-Deps (express) — DevDeps (vite, typescript, …) bleiben draußen
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Server + shared Code (algorithm.js / config.ts) + gebautes Frontend
COPY --from=build /app/server ./server
COPY --from=build /app/shared ./shared
COPY --from=build /app/dist ./dist

# Persistentes Volume für die SQLite-Datenbank (fitness.db + WAL-Dateien)
RUN mkdir -p /data
VOLUME ["/data"]

EXPOSE 3000

# JWT_SECRET (Login-Sessions) kommt zur Laufzeit aus der Umgebung (docker-compose/.env) — nie ins Image backen!
CMD ["node", "server/index.ts"]
