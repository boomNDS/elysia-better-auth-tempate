FROM oven/bun:1.4.2 AS base
WORKDIR /app
COPY package.json bun.lock ./

FROM base AS migrate
RUN bun install --frozen-lockfile
COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
RUN DATABASE_URL=postgresql://localhost/build bunx --bun prisma generate
CMD ["bunx", "--bun", "prisma", "migrate", "deploy"]

FROM base AS dependencies
RUN bun install --production --omit peer --frozen-lockfile --ignore-scripts \
    && test ! -d node_modules/prisma && test ! -d node_modules/typescript

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=dependencies /app/node_modules ./node_modules
COPY --from=migrate /app/node_modules/.prisma ./node_modules/.prisma
COPY prisma/migrations ./prisma/migrations
COPY tsconfig.json ./
COPY src ./src
USER bun
EXPOSE 3000
CMD ["bun", "src/index.ts"]
