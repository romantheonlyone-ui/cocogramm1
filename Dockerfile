# Cocogramm — облачный сервер.
# Render сам собирает Node-проект, поэтому Dockerfile нужен только для
# локальной проверки или другого хостинга (Railway, Fly.io, VPS).
FROM node:22-alpine

ENV NODE_ENV=production
ENV PORT=8787
ENV COCOGRAMM_DOWNLOADS=downloads

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY server ./server
COPY web ./web
COPY downloads ./downloads

EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8787/api/health || exit 1

CMD ["node", "server/index.js"]
