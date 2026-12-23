FROM oven/bun:1.4.2
WORKDIR /app

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY prisma ./prisma
COPY prisma.config.ts tsconfig.json ./
RUN DATABASE_URL=postgresql://localhost/build bunx --bun prisma generate

COPY src ./src
USER bun
EXPOSE 3000
CMD ["bun", "run", "src/index.ts"]
