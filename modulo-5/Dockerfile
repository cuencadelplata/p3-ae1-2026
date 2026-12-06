# -------------------------------------------------
# Stage 1: Build
# -------------------------------------------------
FROM node:22-alpine AS builder

WORKDIR /app
RUN apk add --no-cache openssl

# Copiar manifiestos primero (aprovecha cache de capas)
COPY package*.json ./
COPY prisma/ ./prisma/
RUN npm ci
RUN npx prisma generate

# Copiar fuentes y compilar TypeScript
COPY tsconfig.json ./
COPY src/ ./src/
RUN npm run build

# -------------------------------------------------
# Stage 2: Production
# -------------------------------------------------
FROM node:22-alpine AS production

WORKDIR /app
RUN apk add --no-cache openssl

ENV NODE_ENV=production

# Solo dependencias de produccion
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# El cliente generado requiere el schema durante el build; copiar su runtime
# generado porque Prisma CLI es una dependencia de desarrollo.
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/prisma ./prisma

# Copiar artefactos compilados + assets estaticos
COPY --from=builder /app/dist ./dist
COPY openapi/ ./openapi/
COPY public/  ./public/

EXPOSE 3005

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3005/health || exit 1

CMD ["node", "dist/index.js"]
