import { createApp } from "../src/server.mjs";

const app = await createApp();
await app.close();
