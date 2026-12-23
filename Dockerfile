FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
RUN npm ci
COPY . .
ENV TICKET_DESK_VPS_BUILD=1 NEXT_TELEMETRY_DISABLED=1
RUN ./node_modules/.bin/next build --webpack

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production HOSTNAME=127.0.0.1 PORT=8097 NEXT_TELEMETRY_DISABLED=1
RUN mkdir /data && chown node:node /data
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/drizzle ./drizzle
COPY --from=build --chown=node:node /app/deploy/vps/init-db.mjs ./init-db.mjs
USER node
CMD ["sh", "-c", "node init-db.mjs && exec node server.js"]
