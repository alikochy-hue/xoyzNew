FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY server server
COPY supabase supabase
COPY public public
USER node
EXPOSE 3000
CMD ["node", "server/index.js"]
