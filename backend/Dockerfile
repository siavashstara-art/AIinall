FROM oven/bun:1-alpine AS builder
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

COPY backend/prisma ./backend/prisma
RUN bunx prisma generate --schema=backend/prisma/schema.prisma

COPY backend/tsconfig.json ./backend/tsconfig.json
COPY backend/src ./backend/src
RUN bunx tsc -p backend/tsconfig.json

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

RUN addgroup -S tavana && adduser -S tavana -G tavana

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/backend/prisma ./backend/prisma
COPY --from=builder /app/backend/dist ./backend/dist

USER tavana
EXPOSE 4000

CMD ["node", "backend/dist/server.js"]
