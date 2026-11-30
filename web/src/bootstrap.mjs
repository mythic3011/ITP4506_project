import { loadConfig } from "./config.mjs";
import { loadLayout } from "./discover.mjs";
import { loadCatalog, quoteView } from "./catalog.mjs";
import { loadQuoteRules } from "./quote.mjs";
import { loadTradeIn } from "./tradein.mjs";
import { openDatabase, migrate, seed } from "./db.mjs";

export async function bootstrap(overrides = {}) {
  const config = loadConfig(overrides);
  const layout = loadLayout(config.protoRoot);
  const catalog = loadCatalog(config.protoRoot, layout);
  const rules = loadQuoteRules(config.protoRoot);
  const trade = loadTradeIn(config.protoRoot);
  const db = await openDatabase(config.dataDir);
  await migrate(db);
  await seed(db, catalog);
  const quotes = quoteView(catalog);
  return Object.freeze({ config, layout, catalog, rules, trade, db, quotes });
}
