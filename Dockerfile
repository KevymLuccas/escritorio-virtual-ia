# Escritório Virtual de IA — imagem única (API + WebSocket + escritório 3D já compilado)
FROM node:24-slim AS build
WORKDIR /app
COPY package.json ./
COPY shared ./shared
COPY client ./client
RUN npm --prefix client ci && npm --prefix client run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8787 DATA_DIR=/data
COPY package.json ./
COPY shared ./shared
COPY server/package.json server/package-lock.json ./server/
RUN npm --prefix server ci --omit=dev
COPY server/src ./server/src
COPY --from=build /app/client/dist ./client/dist
VOLUME /data
EXPOSE 8787
CMD ["node", "server/src/index.ts"]
