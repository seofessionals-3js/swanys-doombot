FROM node:24-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg && rm -rf /var/lib/apt/lists/*
WORKDIR /bot
COPY package*.json ./
RUN npm ci --omit=dev --no-fund --no-audit
COPY . .
USER node
CMD ["node", "index.js"]
