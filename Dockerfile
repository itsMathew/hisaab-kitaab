FROM node:20-bookworm-slim

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src
COPY public ./public
RUN npm run build

RUN mkdir -p /app/data

EXPOSE 3000

CMD ["npm", "start"]
