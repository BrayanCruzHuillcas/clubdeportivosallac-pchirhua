FROM node:24-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends python3 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY . .
RUN bash scripts/build.sh && node scripts/validate-artifact.mjs && node tests/integration.mjs
FROM node:24-bookworm-slim
WORKDIR /app
COPY --from=build /app/dist /app/dist
COPY --from=build /app/standalone /app/standalone
COPY --from=build /app/drizzle /app/drizzle
COPY --from=build /app/package.json /app/package.json
RUN mkdir /data && chown node:node /data
USER node
ENV DATA_DIR=/data PORT=8000
EXPOSE 8000
CMD ["node","standalone/server.mjs"]
