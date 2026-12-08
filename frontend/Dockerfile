FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
COPY scripts ./scripts
RUN npm ci && cp package-lock.json node_modules/.lock-sync

COPY . .

EXPOSE 3000

CMD ["sh", "-c", "cmp -s package-lock.json node_modules/.lock-sync || (npm ci && cp package-lock.json node_modules/.lock-sync); exec npm run dev -- --hostname 0.0.0.0"]
