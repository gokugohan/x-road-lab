FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
COPY openapi ./openapi
COPY public ./public
# Style and API specification page of the producer apps ("dnrn" is
# services/dnrn-app, an additional build context in compose.yaml).
COPY --from=dnrn public/assets ./shared

USER node
# 8080: REST API for the Security Server (internal network only). 8081: page.
EXPOSE 8080 8081
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8080/health >/dev/null || exit 1
CMD ["node", "src/server.js"]
