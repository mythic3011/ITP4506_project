# Legend Motor

Legend Motor is a vehicle sales and insurance desk. The React client and Node service support browsing the showroom, saving vehicles, and managing orders and policies. The HTML prototype remains available alongside the desk.

![Vehicle detail with plans and test drive form](docs/media/vehicle-detail.png)

[Watch the showroom and wishlist demo](docs/media/showroom-demo.mp4) · [Captions](docs/media/showroom-demo.vtt) · [Order options screenshot](docs/media/order-options.png)

## Quick start

Use Node.js 24.20.0, as pinned in `web/mise.toml`.

```sh
npm ci --prefix web
npm ci --prefix client
npm --prefix web run db:migrate
npm --prefix web run dev
```

Open `http://127.0.0.1:8080`. The service seeds its local database on first use. Create a sample account through the registration page if needed. For an isolated database, set `DATA_DIR` to a new directory before starting the service.

## Navigate the project

| Area | Purpose |
| --- | --- |
| [React client](client/src/) | Showroom, wishlist, orders and insurance screens |
| [Node service](web/README.md) | API, authentication, configuration and checks |
| [HTML prototype](prototype/) | Original pages, catalog and shared controls |
| [Capture guide](docs/capture.md) | Record a repeatable demo with isolated sample data |
| [Assignment notes](docs/assignment.md) | Original module requirements and milestones |

For a container build, run `docker compose up --build` from the repository root. See the [service guide](web/README.md) for configuration and verification commands.
