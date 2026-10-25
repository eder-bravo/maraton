FROM node:22-alpine AS builder

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev

FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Crear usuario sin privilegios
RUN addgroup -g 10001 -S appgroup && \
    adduser -u 10001 -S appuser -G appgroup

COPY package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY src ./src
COPY public ./public

RUN chown -R 10001:10001 /app

USER 10001:10001
EXPOSE 3000

CMD ["node", "src/server.js"]
