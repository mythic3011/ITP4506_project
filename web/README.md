# Legend Motor desk

The React client lives in `../client` and is served by this process. HTML routes stay on `app.handle` for the prototype contract. The static site is `../prototype` (`page/`, `resources/`, and the root HTML). `PROTO_ROOT` defaults to that directory.

The showroom is built around the window sticker: paper plate, slate band, vermillion price. Display type is Fraunces. Interface type is Inter.

```bash
cd web
mise trust
pnpm install
pnpm db:migrate
pnpm dev
```

`pnpm dev` serves the React app and the API on port 8080. With `client/node_modules` present it uses Vite in this process. Otherwise it serves `client/dist`. `LEGEND_CLIENT=off` skips the client. `LEGEND_CLIENT=dist` forces the build. Defaults are port 8080, `web/data`, `../prototype`, and `127.0.0.1`.

`PORT`, `DATA_DIR`, `PROTO_ROOT`, and `HOST` come from the environment.

`pnpm check:auth` fails if `src/` compares a role with `===` or quotes a role name from `redirectUser`.

This sandbox could not lock a pnpm store (`ERR_PNPM_STORE_DIR_OPEN_OPERATION_LOCK`), so the installed tree came from `npm install` and `package-lock.json`. Prefer pnpm where the store is writable.

```bash
docker build -f web/Dockerfile .
```
