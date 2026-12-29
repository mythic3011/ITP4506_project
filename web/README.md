# Node service and React desk

The service owns authentication, the API and local persistence. It serves the React desk from `../client` and keeps the HTML routes under `../prototype` available. The prototype's `resources/js/main.js` initializes shared controls; its retired SPA router is not part of the running desk.

## Run locally

From the repository root:

```sh
npm ci --prefix web
npm ci --prefix client
npm --prefix web run db:migrate
npm --prefix web run dev
```

The default address is `http://127.0.0.1:8080`. With client dependencies installed, development uses Vite in the service process. For a static client build, run `npm --prefix web run client:build` and set `LEGEND_CLIENT=dist` when starting the service. Set `LEGEND_CLIENT=off` to serve only the service and prototype routes.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | Listen address |
| `PORT` | `8080` | HTTP port |
| `DATA_DIR` | `web/data` | Local database directory |
| `PROTO_ROOT` | `prototype` | HTML prototype and catalog root |
| `LEGEND_CLIENT` | `auto` | Select Vite, the built client or no client |

For Docker, run `docker compose up --build` from the repository root. The Compose service listens on port 8080 inside the container. Set `PORT` to change the host port.

## Checks

```sh
npm --prefix web run check:auth
npm --prefix web run check:prototype
npm --prefix web test
npm --prefix web run client:build
```

See the [capture guide](../docs/capture.md) for sample data and photo readiness checks.
