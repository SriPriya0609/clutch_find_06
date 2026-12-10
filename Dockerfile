# Google Cloud Run compatible container for The Lost & Found Detective
FROM node:22-alpine AS base
WORKDIR /app

COPY package.json bun.lock* package-lock.json* ./
RUN npm ci --omit=dev

COPY . .
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

CMD ["node", "server.ts"]
