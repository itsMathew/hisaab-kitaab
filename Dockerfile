FROM node:20-bookworm-slim

WORKDIR /app

# Install build tools in case native SQLite bindings need compilation
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package*.json ./
RUN npm install --build-from-source=better-sqlite3

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

RUN mkdir -p /app/data

EXPOSE 3000

CMD ["npm", "start"]
