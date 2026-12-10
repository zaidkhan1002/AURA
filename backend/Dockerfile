FROM node:22-alpine AS builder
RUN apk add --no-cache openssl
WORKDIR /app
COPY package*.json ./
RUN npm ci --fetch-retries=5 --fetch-retry-maxtimeout=60000 --maxsockets=3
COPY tsconfig.json ./
COPY prisma ./prisma
RUN npx prisma generate --schema=prisma/schema.postgres.prisma
COPY src ./src
RUN npm run build

FROM node:22-alpine
RUN apk add --no-cache openssl
WORKDIR /app
ENV NODE_ENV=production
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY prisma ./prisma
RUN npx prisma generate --schema=prisma/schema.postgres.prisma
COPY --from=builder /app/dist ./dist
RUN mkdir -p /app/uploads /app/data
EXPOSE 4000
CMD ["sh", "-c", "npx prisma db push --schema=prisma/schema.postgres.prisma --skip-generate && npx tsx prisma/seed.ts && node dist/server.js"]
