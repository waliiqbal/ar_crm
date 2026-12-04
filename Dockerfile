# One container: builds the React app and runs the Node.js server, which serves both the site and the API.
# docker build -t ar-crm .
# docker run -d --name ar-crm -p 4000:4000 --env-file backend/.env.production --restart unless-stopped ar-crm

FROM node:22-alpine AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# Empty = call the API on the same address as the site.
ENV VITE_API_URL=
RUN npm run build

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=4000 FRONTEND_DIR=/app/public
COPY backend/package*.json ./
RUN npm ci --omit=dev
COPY backend/src ./src
COPY backend/scripts ./scripts
COPY --from=web /web/dist ./public
USER node
EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/server.js"]
