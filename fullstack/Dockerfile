FROM node:24-bookworm-slim AS dependencies
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

FROM dependencies AS builder
COPY . .
ARG NEXT_PUBLIC_STREAMLIT_ORIGIN
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Separate job image: Prisma migration and initial seed, never exposed as a web service.
FROM builder AS migrate
CMD ["node", "node_modules/prisma/build/index.js", "migrate", "deploy"]

# The API runs without Next.js, its build output or the browser UI.
FROM dependencies AS api
COPY tsconfig.json ./
COPY src/api ./src/api
COPY src/backend ./src/backend
COPY src/lib ./src/lib
COPY data/historical-analytics.json ./data/historical-analytics.json
COPY public/fonts/report-sans.ttf ./public/fonts/report-sans.ttf
ENV NODE_ENV=production API_HOST=0.0.0.0 PORT=4000
USER node
EXPOSE 4000
CMD ["node", "--import", "tsx", "src/api/server.ts"]

FROM node:24-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
COPY --from=builder --chown=node:node /app/public ./public
USER node
EXPOSE 3000
CMD ["node", "server.js"]
