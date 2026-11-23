FROM node:24.20.0-bookworm-slim AS client
WORKDIR /src
COPY client/package.json client/package-lock.json ./
RUN npm install --no-audit --no-fund
COPY client/index.html client/vite.config.js ./
COPY client/src ./src
RUN npx vite build

FROM node:24.20.0-bookworm-slim
WORKDIR /app
COPY web/package.json web/package-lock.json ./web/
RUN npm install --prefix web --omit=dev --no-audit --no-fund
COPY prototype ./prototype
COPY web/src ./web/src
COPY web/public ./web/public
COPY web/scripts ./web/scripts
COPY --from=client /src/dist ./client/dist
WORKDIR /app/web
ENV HOST=0.0.0.0
ENV PORT=8080
ENV PROTO_ROOT=/app/prototype
ENV DATA_DIR=/app/web/data
ENV LEGEND_CLIENT=dist
EXPOSE 8080
CMD ["node", "src/server.mjs"]
