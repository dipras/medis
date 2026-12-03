FROM node:24.21.0-bookworm-slim
WORKDIR /app
RUN apt-get update && apt-get install -y openssl ca-certificates && rm -rf /var/lib/apt/lists/*
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN DATABASE_URL=postgresql://build:build@localhost/build npm run db:generate && npm run build:api
RUN mkdir -p private/attachments && chown -R node:node /app/private
USER node
CMD ["sh", "-c", "npm run db:migrate && npm run start:api"]
