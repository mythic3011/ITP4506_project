# Code Audit — Legend Motor Project

Date: 2026-11-30
Scope: `web/` (server + JSON API + tests), `client/` (React desk), `prototype/` (static prototype pages), `web/scripts/`.
No source files were modified by this audit.

## 1. Coverage and method

| Scan | Tool | Result |
|---|---|---|
| JavaScript units | Babel AST (`@babel/parser`), all `.js/.jsx/.mjs` | 250 files, 2,675 functions parsed and measured |
| Clone detection | Normalized-line windows (6-line) + maximal-block matching + 8-line shingle Jaccard | 460 files incl. HTML/CSS/JSON/SVG |
| Complexity | AST: function length, cyclomatic complexity (branches + logical/optional operators), control-nesting depth, parameters | Table below |
| Manual review | Every flagged unit read at source; duplicate clusters verified | Findings in §3–§5 |

All 250 JS units were AST-parsed; every unit with a finding (long function, CC ≥ 15, nesting ≥ 3, loop/DOM/timer flags, clone match) was read manually. HTML/CSS/JSON were scanned by the clone detector only, not semantically reviewed line by line.

### Per-area AST summary

| Area | Files | Functions | Max CC | Max length | Functions > 80 lines |
|---|---|---|---|---|---|
| `web/src` | 14 | 465 | **232** | **968** | 5 |
| `client/src` | 5 | 140 | 19 | 164 | 4 |
| `prototype/page` | 99 | 997 | 22 | 257 | 9 |
| `prototype/resources` | 126 | 1,029 | 44 | 525 | 17 |
| `web/scripts` | 2 | 3 | 1 | 4 | 0 |
| `web/test` | 2 | 38 | 13 | 56 | 0 |

`web/src/server.mjs` alone is the outlier: it holds both the HTTP plumbing and 39 route handlers in one closure.

## 2. AST-refined findings

### Longest functions

| Lines | CC | Depth | Unit | Location |
|---|---|---|---|---|
| 968 | 251 | 5 | `createApp` | `web/src/server.mjs:179` |
| 525 | 103 | 3 | DOMContentLoaded IIFE | `prototype/resources/js/viewVehicles.js:1` |
| 310 | 59 | 3 | DOMContentLoaded IIFE | `prototype/resources/js/registration.js:1` |
| 265 | 20 | 1 | DOMContentLoaded IIFE | `prototype/resources/js/Sales/CustomerDashboard.js:2` |
| 257 | 31 | 2 | DOMContentLoaded IIFE | `prototype/page/Customer/Sales/js/views/view-vehicles-page.js:1` |
| 251 | 7 | 1 | DOMContentLoaded IIFE | `prototype/resources/js/script.js:4` |
| 250 | 90 | 1 | `renderVehicle` | `prototype/resources/js/VehicleDetail.js:84` |
| 235 | 54 | 3 | DOMContentLoaded IIFE | `prototype/resources/js/pages/profile-setting-page.js:1` |
| 164 | 19 | 2 | `PolicyPage` | `client/src/pages.jsx:724` |
| 126 | 77 | 2 | `handleJson` | `web/src/json-api.mjs:191` |

Interpretation: CC values above ~15 are hard to test exhaustively. `createApp` and `handleJson` are the only units above 100 CC in live code; `renderVehicle` (CC 90) and the 500-line DOMContentLoaded IIFEs are prototype-only.

### Deepest control nesting

No function exceeds nesting depth 5. Values ≥ 3 are concentrated in the anonymous init IIFEs (`viewVehicles.js`, `registration.js`, `profile-setting-page.js`) and in `createApp`'s request handler. Nesting is not the main problem; *unit size and hidden closure state* are.

### Init-like units

| Lines | CC | Unit | Location |
|---|---|---|---|
| 968 | 251 | `createApp` | `web/src/server.mjs:179` |
| 126 | 77 | `handleJson` (dispatch chain) | `web/src/json-api.mjs:191` |
| 102 | 25 | `loadCatalogUncached` | `web/src/catalog.mjs:155` |
| 84 | 22 | `initEventHandlers` | `prototype/resources/js/pages/admin/vehicles.js:50` |
| 65 | 18 | `attachEventListeners` | `prototype/page/Admin/js/Sales/modules/OrderSummary.js:12` |
| 38 | 10 | `initializeMain` | `prototype/resources/js/main.js:21` |
| 14 | 3 | `ChatManager.initialize` | `prototype/page/Staff/Insurance/source/chatBox.js:9` |
| 6 | 2 | `App` boot effect | `client/src/app.jsx:26` |

### 2.1 AST refinement — parameters and module-scope effects

Additional AST measures over the same 250 units:

| Measure | Result | Reading |
|---|---|---|
| Maximum parameter count | 6 | No parameter-list offender; no function needs an options object. |
| Functions > 80 lines | 35 | Concentrated in the anonymous DOMContentLoaded IIFEs and `createApp`. |
| Functions with CC ≥ 15 | 30 | 26 are prototype units; 2 are `createApp` and `handleJson`; 2 are React pages (`PolicyPage`, `VehiclePage`). |
| Files with module-scope side effects | **73** | Statements execute at import time. In `prototype/` this is mostly intentional (`<script>`-style pages); in `web/src` the only case is the `isMain` guard (`server.mjs:1208-1213`), which is correct. The risk is prototype pages that cannot be imported without side effects, blocking unit tests. |

The complete per-unit measurements are in Appendix A.

## 3. Initialization complexity — diagnosis and simplification method

### 3.1 `createApp` (`web/src/server.mjs:179-1147`)

**What it is.** One async factory that (a) loads config, layout, catalog, quote rules, trade-in rules, opens and migrates the database, and seeds it (lines 180–188), then (b) declares 39 nested functions — 35 route handlers plus `currentUser`, `handle`, and `dispatch` — each capturing `db`, `layout`, `catalog`, `rules`, `trade`, `quotes`, `token`, and `url` from the closure.

**Why it is too complex.**

1. **Two responsibilities in one unit.** Bootstrap (8 sequential steps) and request handling (39 handlers) share one function body; the bootstrap cannot be tested without the handlers and vice versa.
2. **Hidden dependency graph.** A handler's real dependencies are invisible in its signature (`landing(ctx)`, `placeOrder(ctx, body)`); nothing prevents a handler from reaching any service or the database.
3. **Route knowledge is spread across three places.** `routeTable` (`server.mjs:37`, 35 entries) drives form dispatch, while `handleJson` (`json-api.mjs:191-316`, CC 77) re-implements the same routes as an `if (method === ... && pathname === ...)` chain with its own capability checks via `need()` (`json-api.mjs:128`). Every new route must be added twice and kept in sync.
4. **`currentUser` writes on every request** — it deletes expired sessions (`server.mjs:194`) before reading, so each authenticated request performs a write.
5. **`handle` mixes transport and policy** — CSRF, static CSS, `/healthz`, `/api` routing, session lookup, form dispatch, and response rendering in one 126-line function (`server.mjs:216`).

**Simplification method (phase-based bootstrap + route registry).**

Step 1 — extract bootstrap to `web/src/bootstrap.mjs`:

```js
export async function bootstrap(overrides = {}) {
  const config = loadConfig(overrides);
  const layout = loadLayout(config.protoRoot);
  const catalog = loadCatalog(config.protoRoot, layout);
  const rules = loadQuoteRules(config.protoRoot);
  const trade = loadTradeIn(config.protoRoot);
  const db = await openDatabase(config.dataDir);
  await migrate(db);
  await seed(db, catalog);
  return Object.freeze({ config, layout, catalog, rules, trade, db, quotes: quoteView(catalog) });
}
```

Step 2 — one route registry for both transports:

```js
// web/src/routes.mjs
export const ROUTES = [
  { method: "GET",  path: "/api/showroom",      cap: "showroom",        json: showroom,        form: showroomPage },
  { method: "POST", path: "/api/checkout",      cap: "checkout",        json: placeOrderJson,  form: placeOrderForm },
  { method: "GET",  path: "/api/policies/:id",  cap: ["policies", "managePolicies"], json: policyJson, form: policyPage },
  // ...
];
export function compileRoutes(routes) { /* pattern() + names, as today */ }
```

Step 3 — handlers become ordinary modules that take dependencies explicitly:

```js
// web/src/handlers/sales.mjs
export async function placeOrder(deps, ctx, body) { ... }
```

Move the 35 handlers into `handlers/auth.mjs`, `handlers/sales.mjs`, `handlers/insurance.mjs`, `handlers/admin.mjs`, grouped by domain. Each module is testable with a fake `deps`; no closures over server state.

Step 4 — split `handle` into named stages:

```
handle(req, res) =
  parseRequest(req)        // url, method, cookies, csrf token
  → readBody(req)          // only for POST; MAX_BODY enforced (json-api.mjs:16)
  → authenticate(deps, req) // currentUser, once
  → matchRoute(compiled, method, pathname)
  → authorize(user, route.cap)   // single implementation replaces need() + allowed()
  → route.json?/route.form?(deps, ctx, args)
  → respond(res, result)
```

Step 5 — lazy/opportunistic session cleanup. Keep a `lastSweep` timestamp on the app; delete expired sessions at most once per minute instead of on every request.

**Acceptance criteria.**

- `createApp` (or its replacement) is under 80 lines and contains no nested function declarations.
- `web/src/server.mjs` contains HTTP plumbing only; no `selectFrom`/`insertInto`.
- A route is declared once and reachable from both `/api/*` and form pages.
- `node web/scripts/check-auth.mjs` still passes (it reads `routeTable`; keep that export name or update the script in the same change).
- Each handler module ≤ 200 lines; every function CC ≤ 15.

`loadCatalogUncached` (`catalog.mjs:155`) is already memoized by `loadCatalog` via `catalogCache` (`catalog.mjs:258-264`) — keep that pattern for any new expensive bootstrap step.

### 3.2 Prototype initialization

The dominant pattern is an anonymous `document.addEventListener("DOMContentLoaded", ...)` IIFE that fetches data, builds the whole page, and attaches listeners in one unit (e.g. `viewVehicles.js:1-525`, `registration.js:1-310`, `profile-setting-page.js:1-235`). Combined with `initializeMain` (`main.js:21`), which relies on implicit globals (`languageMap`, `logout`), the init path is hard to reason about.

Method:

1. Split each page into `load()` → `render(state)` → `bind(state)`; return a `destroy()` that removes listeners and clears timers.
2. Pass dependencies as parameters to `initializeMain({ languageMap, logout, storage })` instead of reading globals.
3. Replace inline `onclick` attributes with delegated listeners on a container.
4. Keep one entry point per page that awaits `load()` and then calls `render`/`bind`; nothing else runs at module scope.

### 3.3 Chat initialization (also an algorithmic bug)

`ChatManager.initialize` (`chatBox.js:9-13`) calls `createChatInterface`, `loadMessages`, `attachEventListeners`. But `renderMessages` (`:128-147`) calls `attachEventListeners` **and starts a new 1 s interval every render**, and every interval calls `loadMessages` → `renderMessages` → another interval. Method:

```js
initialize() {
  this.createChatInterface();
  this.attachEventListeners();          // once, on persistent nodes
  this.loadMessages();
  this.timer = setInterval(() => this.loadMessages(), 1000);
}
renderMessages() { /* innerHTML only; no listeners, no timers */ }
destroy() { clearInterval(this.timer); this.timer = null; }
```

Present in both `prototype/page/Staff/Insurance/source/chatBox.js` and `prototype/page/Customer/Insurance/source/chatBox.js`.

### 3.4 React boot (`client/src/app.jsx:26-48`)

Already small: `reload()` fetches `/api/bootstrap`, stores CSRF and desk, `useEffect` runs once. Improvements are minor — add an `AbortController` for unmount safety and an explicit `boot` state (`loading | ready | error`) instead of deriving from `desk === null` plus a separate `bootError`.

### 3.5 `listen` and client host (`web/src/server.mjs:1180-1214`, `web/src/client-host.mjs`)

`listen` is a 35-line composition of `http.createServer`, a `deskOnly` filter, `openClient`, and a promise-wrapped `server.listen`. It is acceptable, with two simplifications: (1) hoist the `deskOnly` decision into the route registry so the middleware order is data-driven; (2) return an object `{ server, close }` instead of a bare server so Vite's `close` handler and the HTTP listener have one lifecycle owner. `staticClient` and `devClient` are already isolated behind one `openClient` seam — keep that boundary.

## 4. Algorithmic complexity audit

### High (server, client-influenced input)

| Location | Complexity | Problem | Fix |
|---|---|---|---|
| `web/src/json-api.mjs:519-523`, `web/src/server.mjs:759-763` | O(p·u) | Linear `catalogUpgrades.find(...)` per posted upgrade; `p` is client-controlled | Build a `Map` keyed `group:name` once |
| `web/src/json-api.mjs:717-733`, `web/src/server.mjs:950-964` | O(P·C) | All claims fetched, then `filter` per policy inside `rows.map` | Group claims by `policy_id` once, or SQL `where policy_id in (...)` |

No N+1 queries: every `await ctx.db` in both server modules is a top-level statement per handler.

### High (prototype, exponential)

`chatBox.js:128-147` — a new 1 s interval per render, each interval triggering another render: **O(2ᵗ)** timers and listener growth, plus a full localStorage parse and `innerHTML` rebuild per tick. Fix per §3.3.

### Medium (client, bounded by list size)

| Location | Complexity | Problem |
|---|---|---|
| `prototype/resources/js/pages/admin/analytics.js:104-106` | O(n²) | `Math.max(...map)` recomputed inside the rendering map |
| `prototype/resources/js/components/admin/PopularModels.js:2-11` | O(o·v) | `vehicles.find(...)` per order (component appears unreferenced) |
| `prototype/resources/js/viewVehicles.js:168-190` | O(n·k) per render | Group-by via `categories.forEach(c => items.filter(...))`, re-run per keystroke with no debounce (`:81-86`) |
| `prototype/{page/Admin,page/Staff}/js/utils/FilterManager.js:31-40` | O(cards × queries) per keystroke | Two `querySelector` + text reads per card, no debounce |
| `prototype/page/Customer/Sales/js/order-record.js:148-159` and Admin/Staff copies | same | Per-card `querySelector` per keystroke |
| `prototype/resources/js/pages/vehicles.js:37,45-63`; `pages/admin/orders.js:52,70-80` | O(n) per keystroke + full rebuild | Functions named `debounceSearch` are not debounced (`components/Search.js:26-36` already provides one) |
| `prototype/resources/js/DiscountCodeManager.js:334-344,364-365`; `prototype/resources/js/Sales/ui.js:82-105,232-247` | O(n) scan + per-row `querySelector` | Two copies of the same class |

### Low / notes

- `prototype/resources/js/utils/analytics.js:2-9` — four passes and spread-min/max; one `reduce` suffices.
- `prototype/resources/js/utils/filters.js:22-31`, `utils.js:22-29` — O(n·k) filter; fine for constant keys.
- `web/src/server.mjs:225` — `/site.css` read from disk per request; cache at startup.
- `web/src/server.mjs:266` — linear route scan over 35 compiled routes; negligible, and the registry refactor keeps it.

### Verified safe

- Request bodies capped at 100 KB (`json-api.mjs:16-29`).
- No N+1, no unbounded buffering, no catastrophic regex, no `while(true)`.
- Client effects: all 12 `useEffect`s declare dependencies and do not refetch per render.
- Timers other than `chatBox` are cleared (`countdown.js`, `module/error.js`, `error/403.js`).
- `walk`/`textOf` recursion is linear and runs only on trusted startup inputs.

## 5. Repeating code

### Exact duplicate files (tracked code)

- ×4 `formatters.js` — `Admin/js/utils`, `Staff/Sales/js/utils`, `Staff/Sales/js/views`, `Customer/Sales/js/utils`.
- ×3 `VehicleService.js` and `DiscountService.js` across `Admin`, `Staff/Sales`, `Customer/Sales`.
- ×2 `OrderRecordService.js`, `TradeInCalculatorService.js`, `DocumentUploadService.js`, `FilterManager.js`, `validation.js`, `ModalManager.js`, `ImagePreviewManager.js`, `TabManager.js`, `NotificationManager.js`, `OrderModel.js`.
- ×2 CSS sets: `Admin/css/nav.css` ≡ `Staff/Insurance/css/nav.css`; `Admin/css/userAccountManagement.css` ≡ `Staff/Insurance/css/index.css`; 14 CSS groups total.
- `Staff/Sales/DiscountCodeManagementSystem copy.html` ≡ `DiscountCodeManagementSystem.html` (682 lines, byte-identical).

### Largest near-duplicate blocks

| Lines | Pair |
|---|---|
| 494 | `DiscountCodeManagementSystem copy.html` ↔ `DiscountCodeManagementSystem.html` |
| 307 | `Customer/Insurance/checkOrder.html:1278` ↔ `Staff/Insurance/editOrder.html:1281` |
| 277 | `Admin/js/staff/views/StaffOrderView.js:3` ↔ `Staff/Sales/js/views/StaffOrderView.js:3` |
| 268/255/234/230 | `Customer/Insurance/orderDetail.html`, `checkOrder.html` ↔ Staff counterparts |
| 222/199/174 | `Admin/styles/staff/*.css` ↔ `Staff/Sales/styles/*.css` |
| 163 × 8 files | Shared block across `resources/css/{Item,VehiclePage,editItem,genreport,order,orderPage,orderinfo,old/addItem}.css` |
| 912 total | `prototype/error/*` ↔ `prototype/resources/docker/nginx/error/*` |

Duplicated line volume by pair: `resources/css` internal 6,004; Customer↔Staff Insurance 3,352; Customer Sales internal 2,292; Customer↔Staff Sales 1,602; error↔nginx 912; Admin services↔Staff services 718.

### Duplicate function bodies

443 groups of identical function bodies across files (includes trivial callbacks). The meaningful clusters are the service/util files listed above.

### Server duplication

34 function names exist in both `web/src/json-api.mjs` and `web/src/server.mjs`: `placeOrder` (`:501` / `:747`), `policies` (`:713` / `:946`), `discountOpen` (`:146` / `:359`), `vehicleOf` (`:71` / `:162`), plus `orders`, `wishlist`, `inventory`, `accounts`, `statistics`, `signIn`, `register`, `saveProfile`, etc. Bodies differ mainly in response shape, so domain logic is copied per transport — and so are the two complexity bugs above.

### Not duplication

- `client/src/*` has no near-duplicate units.
- `vehicles.json` vs `vehicles2.json`: 10 records each, **0 identical** — different datasets.
- `web/data/` (38 MB, 247 duplicate binary groups) is gitignored runtime database output, not code.

## 6. Priority plan

| Priority | Change | Why |
|---|---|---|
| P0 | Fix `chatBox.js` interval/listener growth in both copies | Only exponential defect; tab becomes unusable |
| P0 | Upgrade lookup `Map`; claims grouped by `policy_id` (both modules) | Client-amplifiable server cost |
| P1 | Route registry + bootstrap extraction + `handle` split | Removes the two duplicated handler sets and the 968-line unit; prerequisite for safe P0 edits |
| P1 | Debounce the prototype search/filter paths; hoist `analytics.js` max | Per-keystroke work on every list page |
| P2 | Delete/replace `copy.html`; collapse service/util clones into shared modules | Removes ~1.5k redundant lines and the risk of divergent fixes |
| P2 | Consolidate CSS shared block and error pages | ~7k duplicated CSS lines, 912-line error page set |
| P3 | Cache `/site.css`, split `currentUser` session sweep | Per-request constant work/write |

# Appendix A — Unit review register

Every JavaScript unit in the repository, AST-measured. `side` = module-scope statements with runtime effect (imports/declarations excluded); `long` = functions > 80 lines; `cc≥15` = functions at/above cyclomatic 15.


### client/src

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `client/src/api.js` | 3 | 4 | 13 | 2 | 2 | 0 | 0 | 1 |
| `client/src/app.jsx` | 5 | 3 | 69 | 1 | 1 | 0 | 0 | 0 |
| `client/src/main.jsx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| `client/src/pages.jsx` | 114 | 19 | 164 | 3 | 2 | 4 | 2 | 0 |
| `client/src/ui.jsx` | 18 | 6 | 45 | 3 | 1 | 0 | 0 | 2 |

### client/vite.config.js

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `client/vite.config.js` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

### prototype/error

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `prototype/error/resources/js/403.js` | 3 | 4 | 17 | 2 | 0 | 0 | 0 | 1 |

### prototype/page

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `prototype/page/Admin/js/api.js` | 1 | 2 | 10 | 1 | 0 | 0 | 0 | 0 |
| `prototype/page/Admin/js/auth.js` | 3 | 5 | 13 | 3 | 3 | 0 | 0 | 0 |
| `prototype/page/Admin/js/controllers/DiscountController.js` | 3 | 2 | 10 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/customer/models/OrderModel.js` | 5 | 1 | 12 | 0 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/customer/models/OrderRecordModel.js` | 6 | 2 | 12 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/customer/order-confirmation.js` | 7 | 2 | 14 | 1 | 1 | 0 | 0 | 1 |
| `prototype/page/Admin/js/customer/order-record.js` | 33 | 6 | 24 | 3 | 2 | 0 | 0 | 1 |
| `prototype/page/Admin/js/customer/views/OrderDetailsView.js` | 11 | 3 | 19 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/customer/views/OrderRecordView.js` | 9 | 3 | 65 | 2 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/main.js` | 5 | 2 | 38 | 1 | 1 | 0 | 0 | 1 |
| `prototype/page/Admin/js/models/DiscountCode.js` | 3 | 6 | 23 | 2 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/Checkout.js` | 19 | 13 | 56 | 3 | 2 | 0 | 0 | 1 |
| `prototype/page/Admin/js/Sales/modules/AddressManager.js` | 10 | 2 | 18 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/DiscountManager.js` | 7 | 3 | 21 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/FinancingManager.js` | 10 | 2 | 17 | 1 | 3 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/LicensingManager.js` | 8 | 3 | 8 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/NotificationManager.js` | 3 | 1 | 11 | 0 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/OrderSummary.js` | 8 | 4 | 68 | 2 | 6 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/TabManager.js` | 9 | 5 | 23 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/Sales/modules/TradeInManager.js` | 8 | 3 | 22 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/DiscountService.js` | 5 | 4 | 17 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/DocumentUploadService.js` | 4 | 2 | 21 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/InvoiceService.js` | 4 | 5 | 17 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/LicensingService.js` | 7 | 7 | 40 | 2 | 3 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/MockOrderService.js` | 1 | 1 | 132 | 0 | 0 | 1 | 0 | 0 |
| `prototype/page/Admin/js/services/MockStatisticsService.js` | 7 | 3 | 39 | 2 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/OrderRecordService.js` | 7 | 4 | 18 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/OrderService.js` | 14 | 8 | 27 | 4 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/PaymentService.js` | 12 | 8 | 38 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/StaffOrderService.js` | 21 | 7 | 31 | 3 | 3 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/StatisticsService.js` | 8 | 2 | 34 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/TradeInCalculatorService.js` | 5 | 2 | 12 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/services/VehicleService.js` | 9 | 2 | 11 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/staff/discount-management.js` | 32 | 6 | 33 | 2 | 3 | 0 | 0 | 1 |
| `prototype/page/Admin/js/staff/inventory-management.js` | 22 | 3 | 31 | 2 | 1 | 0 | 0 | 1 |
| `prototype/page/Admin/js/staff/models/StaffOrderModel.js` | 14 | 12 | 20 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/staff/order-management.js` | 43 | 7 | 30 | 3 | 2 | 0 | 0 | 1 |
| `prototype/page/Admin/js/staff/statistics-nav.js` | 10 | 5 | 70 | 1 | 1 | 0 | 0 | 1 |
| `prototype/page/Admin/js/staff/statistics.js` | 17 | 2 | 27 | 1 | 1 | 0 | 0 | 1 |
| `prototype/page/Admin/js/staff/views/StaffOrderView.js` | 17 | 6 | 94 | 2 | 3 | 1 | 0 | 0 |
| `prototype/page/Admin/js/staff/views/StatisticsView.js` | 8 | 1 | 11 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/ui.js` | 2 | 1 | 6 | 0 | 3 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/ChartManager.js` | 15 | 4 | 76 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/dateUtils.js` | 3 | 1 | 6 | 0 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/FilterManager.js` | 12 | 9 | 19 | 4 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/formatters.js` | 2 | 1 | 10 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/ImagePreviewManager.js` | 10 | 2 | 14 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/ModalManager.js` | 5 | 2 | 7 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/TabManager.js` | 13 | 5 | 30 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Admin/js/utils/validation.js` | 2 | 4 | 15 | 2 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Insurance/js/views/progress-page.js` | 25 | 9 | 120 | 8 | 2 | 2 | 0 | 9 |
| `prototype/page/Customer/Insurance/source/chatBox.js` | 19 | 4 | 29 | 2 | 1 | 0 | 0 | 1 |
| `prototype/page/Customer/Sales/js/components/VehicleCard.js` | 1 | 1 | 12 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/config/constants.js` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/features/countdown.js` | 2 | 2 | 24 | 1 | 0 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/features/vehicles.js` | 2 | 1 | 7 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/main.js` | 1 | 1 | 4 | 0 | 0 | 0 | 0 | 1 |
| `prototype/page/Customer/Sales/js/models/OrderModel.js` | 5 | 1 | 12 | 0 | 2 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/models/OrderRecordModel.js` | 6 | 8 | 17 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/order-confirmation.js` | 4 | 2 | 15 | 1 | 1 | 0 | 0 | 1 |
| `prototype/page/Customer/Sales/js/order-record.js` | 31 | 6 | 21 | 3 | 2 | 0 | 0 | 1 |
| `prototype/page/Customer/Sales/js/services/DiscountService.js` | 5 | 4 | 17 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/services/DocumentUploadService.js` | 4 | 2 | 21 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/services/OrderRecordService.js` | 7 | 4 | 18 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/services/OrderService.js` | 14 | 8 | 27 | 4 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/services/VehicleService.js` | 9 | 2 | 11 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/ui.js` | 2 | 2 | 10 | 1 | 3 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/utils/dom.js` | 4 | 3 | 6 | 1 | 3 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/utils/formatters.js` | 2 | 1 | 10 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/utils/time.js` | 2 | 1 | 12 | 0 | 4 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/views/OrderDetailsView.js` | 14 | 3 | 19 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/views/OrderRecordView.js` | 13 | 3 | 65 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Customer/Sales/js/views/view-vehicles-page.js` | 23 | 22 | 257 | 2 | 3 | 2 | 1 | 1 |
| `prototype/page/Staff/Insurance/js/views/orders-index-page.js` | 10 | 6 | 45 | 4 | 2 | 0 | 0 | 1 |
| `prototype/page/Staff/Insurance/source/chatBox.js` | 19 | 4 | 29 | 2 | 1 | 0 | 0 | 1 |
| `prototype/page/Staff/Sales/js/inventory-management.js` | 21 | 3 | 31 | 2 | 1 | 0 | 0 | 1 |
| `prototype/page/Staff/Sales/js/models/StaffOrderModel.js` | 10 | 3 | 13 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/order-management.js` | 64 | 7 | 45 | 3 | 2 | 0 | 0 | 1 |
| `prototype/page/Staff/Sales/js/services/DiscountService.js` | 5 | 4 | 17 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/DocumentUploadService.js` | 4 | 2 | 21 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/InvoiceService.js` | 4 | 5 | 17 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/LicensingService.js` | 7 | 7 | 40 | 2 | 3 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/MockOrderService.js` | 1 | 1 | 193 | 0 | 0 | 1 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/OrderRecordService.js` | 7 | 4 | 18 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/OrderService.js` | 16 | 12 | 27 | 4 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/PaymentService.js` | 12 | 8 | 38 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/StaffOrderService.js` | 21 | 7 | 132 | 2 | 3 | 1 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/TradeInCalculatorService.js` | 5 | 2 | 12 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/services/VehicleService.js` | 9 | 2 | 11 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/TabManager.js` | 13 | 5 | 30 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/ui.js` | 3 | 1 | 12 | 0 | 3 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/utils/FilterManager.js` | 12 | 9 | 19 | 4 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/utils/formatters.js` | 2 | 1 | 10 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/utils/ImagePreviewManager.js` | 10 | 2 | 14 | 1 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/utils/ModalManager.js` | 5 | 2 | 7 | 1 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/utils/TabManager.js` | 22 | 5 | 34 | 2 | 2 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/utils/validation.js` | 2 | 4 | 15 | 2 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/views/formatters.js` | 2 | 1 | 10 | 0 | 1 | 0 | 0 | 0 |
| `prototype/page/Staff/Sales/js/views/StaffOrderView.js` | 17 | 6 | 94 | 2 | 3 | 1 | 0 | 0 |

### prototype/resources

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `prototype/resources/js/addItem.js` | 12 | 3 | 37 | 2 | 1 | 0 | 0 | 1 |
| `prototype/resources/js/app.js` | 1 | 1 | 3 | 0 | 0 | 0 | 0 | 1 |
| `prototype/resources/js/components/admin/AnalyticsCard.js` | 1 | 1 | 8 | 0 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/CustomerInfo.js` | 1 | 2 | 13 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/OrderActions.js` | 1 | 1 | 12 | 0 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/OrderFilters.js` | 1 | 1 | 29 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/OrderList.js` | 5 | 5 | 47 | 2 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/OrderProgress.js` | 3 | 4 | 18 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/OrderStats.js` | 1 | 1 | 18 | 0 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/PaymentInfo.js` | 1 | 2 | 13 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/orders/VehicleInfo.js` | 1 | 2 | 13 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/PopularModels.js` | 5 | 6 | 27 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/RevenueTrends.js` | 4 | 5 | 28 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/SalesOverview.js` | 3 | 2 | 22 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/admin/StatusDistribution.js` | 3 | 3 | 23 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/cards/ProductCard.js` | 2 | 8 | 54 | 2 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/cards/StatCard.js` | 1 | 4 | 39 | 2 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/dashboard/AdminDashboard.js` | 1 | 1 | 48 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/dashboard/CustomerDashboard.js` | 1 | 1 | 39 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/dashboard/DashboardCard.js` | 1 | 2 | 16 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/dashboard/DashboardIcons.js` | 1 | 2 | 35 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/forms/FormCheckbox.js` | 1 | 2 | 14 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/forms/FormInput.js` | 6 | 3 | 28 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/forms/Modal.js` | 6 | 2 | 23 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/forms/Tabs.js` | 2 | 2 | 17 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/icons/index.js` | 1 | 7 | 12 | 3 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/layout/PageLayout.js` | 4 | 8 | 33 | 3 | 1 | 0 | 0 | 1 |
| `prototype/resources/js/components/Navigation.js` | 1 | 3 | 110 | 1 | 2 | 1 | 0 | 0 |
| `prototype/resources/js/components/Navigation/buttons/BackButton.js` | 1 | 1 | 9 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/buttons/HomeButton.js` | 1 | 1 | 10 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/buttons/NotificationButton.js` | 1 | 1 | 11 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/index.js` | 1 | 1 | 3 | 0 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/links/AdminLinks.js` | 1 | 1 | 37 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/links/CustomerLinks.js` | 1 | 1 | 27 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/Navbar.js` | 2 | 2 | 29 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/NavigationHandlers.js` | 9 | 2 | 47 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/NavLinks.js` | 2 | 3 | 16 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/Navigation/UserMenu.js` | 1 | 2 | 38 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/orders/OrderStatus.js` | 1 | 3 | 21 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/registration/CustomerForm.js` | 1 | 1 | 72 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/registration/handlers.js` | 4 | 1 | 24 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/registration/handlers/customerHandler.js` | 1 | 5 | 38 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/registration/handlers/staffHandler.js` | 1 | 5 | 39 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/registration/StaffForm.js` | 1 | 1 | 80 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/registration/TermsModal.js` | 1 | 1 | 27 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/Search.js` | 4 | 1 | 18 | 0 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/ThemeSwitcher.js` | 4 | 2 | 24 | 1 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/components/vehicles/VehicleCard.js` | 1 | 1 | 53 | 0 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/components/vehicles/VehicleFilters.js` | 1 | 1 | 30 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/customer.js` | 3 | 6 | 55 | 3 | 1 | 0 | 0 | 1 |
| `prototype/resources/js/DiscountCodeManager.js` | 43 | 7 | 34 | 2 | 3 | 0 | 0 | 0 |
| `prototype/resources/js/forget-password.js` | 11 | 12 | 133 | 2 | 1 | 1 | 0 | 1 |
| `prototype/resources/js/index.js` | 8 | 13 | 136 | 3 | 1 | 2 | 0 | 1 |
| `prototype/resources/js/insurance_script.js` | 12 | 21 | 73 | 1 | 1 | 0 | 1 | 1 |
| `prototype/resources/js/login.js` | 6 | 20 | 80 | 4 | 1 | 0 | 1 | 1 |
| `prototype/resources/js/main.js` | 6 | 4 | 38 | 2 | 1 | 0 | 0 | 1 |
| `prototype/resources/js/ManageItem.js` | 34 | 16 | 66 | 4 | 3 | 0 | 2 | 1 |
| `prototype/resources/js/ManageOrder.js` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/module/api.js` | 2 | 5 | 26 | 2 | 3 | 0 | 0 | 0 |
| `prototype/resources/js/module/cart.js` | 26 | 3 | 78 | 2 | 2 | 0 | 0 | 5 |
| `prototype/resources/js/module/darkMode.js` | 2 | 4 | 6 | 3 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/module/error.js` | 6 | 3 | 17 | 1 | 0 | 0 | 0 | 1 |
| `prototype/resources/js/module/language.js` | 1 | 3 | 9 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/module/OrderActions.js` | 14 | 3 | 18 | 2 | 3 | 0 | 0 | 1 |
| `prototype/resources/js/navbar/horizon_menu_bar.js` | 3 | 1 | 11 | 0 | 0 | 0 | 0 | 1 |
| `prototype/resources/js/order.js` | 22 | 8 | 43 | 2 | 3 | 0 | 0 | 5 |
| `prototype/resources/js/OrderAction.js` | 36 | 7 | 41 | 2 | 3 | 0 | 0 | 1 |
| `prototype/resources/js/OrderDetails.js` | 16 | 9 | 164 | 2 | 3 | 1 | 0 | 1 |
| `prototype/resources/js/pages/admin/analytics.js` | 8 | 2 | 43 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/pages/admin/inquiries.js` | 9 | 5 | 54 | 3 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/pages/admin/orders.js` | 6 | 1 | 47 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/pages/admin/vehicles.js` | 20 | 12 | 84 | 4 | 1 | 1 | 0 | 0 |
| `prototype/resources/js/pages/dashboard.js` | 9 | 3 | 15 | 1 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/pages/error.js` | 4 | 4 | 25 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/pages/history.js` | 5 | 4 | 72 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/pages/insurance.js` | 5 | 2 | 65 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/pages/login.js` | 8 | 5 | 80 | 2 | 3 | 0 | 0 | 0 |
| `prototype/resources/js/pages/logout-page.js` | 2 | 3 | 13 | 2 | 0 | 0 | 0 | 1 |
| `prototype/resources/js/pages/profile-page.js` | 2 | 16 | 32 | 2 | 0 | 0 | 1 | 2 |
| `prototype/resources/js/pages/profile-setting-page.js` | 13 | 43 | 235 | 2 | 3 | 2 | 1 | 1 |
| `prototype/resources/js/pages/purchase-request.js` | 4 | 4 | 83 | 1 | 1 | 1 | 0 | 0 |
| `prototype/resources/js/pages/register.js` | 1 | 1 | 33 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/pages/vehicles.js` | 12 | 5 | 28 | 2 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/profile.js` | 7 | 4 | 25 | 2 | 1 | 0 | 0 | 2 |
| `prototype/resources/js/profileSetting.js` | 7 | 7 | 47 | 2 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/registration.js` | 18 | 44 | 310 | 3 | 3 | 1 | 2 | 1 |
| `prototype/resources/js/RequestDetails.js` | 49 | 20 | 83 | 2 | 2 | 1 | 2 | 5 |
| `prototype/resources/js/router.js` | 9 | 3 | 13 | 1 | 1 | 0 | 0 | 2 |
| `prototype/resources/js/Sales/api.js` | 6 | 3 | 18 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/Checkout.js` | 27 | 13 | 56 | 4 | 2 | 0 | 0 | 1 |
| `prototype/resources/js/Sales/CustomerDashboard.js` | 22 | 14 | 265 | 1 | 4 | 1 | 0 | 1 |
| `prototype/resources/js/Sales/CustomerNavigation.js` | 10 | 4 | 56 | 1 | 1 | 0 | 0 | 1 |
| `prototype/resources/js/Sales/CustomerWishlist.js` | 12 | 2 | 31 | 1 | 2 | 0 | 0 | 1 |
| `prototype/resources/js/Sales/DiscountCodeManagerTT.js` | 9 | 6 | 23 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/AddressManager.js` | 11 | 2 | 13 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/DiscountController.js` | 13 | 6 | 23 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/DiscountManager.js` | 7 | 5 | 26 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/FinancingManager.js` | 15 | 5 | 13 | 4 | 3 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/LicensingManager.js` | 9 | 3 | 8 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/NotificationManager.js` | 3 | 1 | 11 | 0 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/OrderSummary.js` | 9 | 8 | 73 | 2 | 6 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/TabManager.js` | 9 | 5 | 23 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/modules/TradeInManager.js` | 9 | 7 | 22 | 5 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/Sales/Notifications.js` | 17 | 8 | 47 | 3 | 2 | 0 | 0 | 2 |
| `prototype/resources/js/Sales/StaffNavigation.js` | 10 | 4 | 54 | 1 | 1 | 0 | 0 | 1 |
| `prototype/resources/js/Sales/ui.js` | 43 | 11 | 83 | 4 | 3 | 1 | 0 | 0 |
| `prototype/resources/js/Sales/ViewVehicles.js` | 13 | 5 | 106 | 2 | 2 | 1 | 0 | 2 |
| `prototype/resources/js/Sales/Wishlist.js` | 20 | 6 | 49 | 4 | 2 | 0 | 0 | 1 |
| `prototype/resources/js/SalesManager.js` | 3 | 3 | 11 | 2 | 0 | 0 | 0 | 1 |
| `prototype/resources/js/script.js` | 18 | 7 | 251 | 1 | 2 | 1 | 0 | 2 |
| `prototype/resources/js/utils.js` | 34 | 8 | 10 | 3 | 4 | 0 | 0 | 0 |
| `prototype/resources/js/utils/analytics.js` | 8 | 2 | 11 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/utils/debounce.js` | 6 | 2 | 13 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/utils/email.js` | 1 | 1 | 6 | 0 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/utils/errorHandler.js` | 6 | 4 | 21 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/utils/fetchJson.js` | 1 | 3 | 12 | 1 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/utils/filters.js` | 9 | 2 | 10 | 1 | 4 | 0 | 0 | 0 |
| `prototype/resources/js/utils/formatters.js` | 4 | 2 | 11 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/utils/generators.js` | 3 | 1 | 6 | 0 | 0 | 0 | 0 | 0 |
| `prototype/resources/js/utils/notifications.js` | 4 | 1 | 30 | 0 | 2 | 0 | 0 | 1 |
| `prototype/resources/js/utils/security.js` | 4 | 3 | 7 | 2 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/utils/sorting.js` | 6 | 2 | 9 | 1 | 3 | 0 | 0 | 0 |
| `prototype/resources/js/utils/storage.js` | 4 | 3 | 9 | 1 | 2 | 0 | 0 | 0 |
| `prototype/resources/js/utils/validation.js` | 4 | 8 | 11 | 3 | 1 | 0 | 0 | 0 |
| `prototype/resources/js/VehicleDetail.js` | 30 | 5 | 250 | 3 | 3 | 1 | 0 | 8 |
| `prototype/resources/js/viewVehicles.js` | 50 | 40 | 525 | 3 | 3 | 1 | 1 | 1 |

### web/scripts

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `web/scripts/check-auth.mjs` | 3 | 1 | 4 | 0 | 1 | 0 | 0 | 5 |
| `web/scripts/migrate.mjs` | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 2 |

### web/src

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `web/src/auth.mjs` | 9 | 5 | 8 | 2 | 2 | 0 | 0 | 2 |
| `web/src/catalog.mjs` | 47 | 16 | 102 | 3 | 3 | 1 | 2 | 1 |
| `web/src/client-host.mjs` | 17 | 10 | 44 | 3 | 3 | 0 | 0 | 1 |
| `web/src/config.mjs` | 1 | 9 | 13 | 2 | 1 | 0 | 0 | 1 |
| `web/src/db.mjs` | 67 | 6 | 74 | 1 | 3 | 0 | 0 | 0 |
| `web/src/dialect.mjs` | 16 | 3 | 33 | 1 | 1 | 0 | 0 | 0 |
| `web/src/discover.mjs` | 26 | 24 | 57 | 5 | 3 | 0 | 1 | 1 |
| `web/src/html.mjs` | 15 | 13 | 27 | 2 | 3 | 0 | 0 | 0 |
| `web/src/json-api.mjs` | 90 | 77 | 126 | 5 | 3 | 2 | 5 | 2 |
| `web/src/pricing.mjs` | 2 | 8 | 18 | 2 | 3 | 0 | 0 | 0 |
| `web/src/quote.mjs` | 36 | 16 | 59 | 5 | 3 | 0 | 1 | 1 |
| `web/src/server.mjs` | 120 | 232 | 968 | 5 | 4 | 2 | 7 | 5 |
| `web/src/tradein.mjs` | 15 | 13 | 28 | 4 | 3 | 0 | 0 | 1 |
| `web/src/walk.mjs` | 4 | 7 | 17 | 4 | 2 | 0 | 0 | 0 |

### web/test

| File | funcs | maxCC | maxLen | depth | params | long | cc≥15 | side |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `web/test/api.test.mjs` | 15 | 13 | 56 | 3 | 4 | 0 | 0 | 2 |
| `web/test/desk.test.mjs` | 23 | 8 | 47 | 2 | 4 | 0 | 0 | 9 |

Totals: 250 files, 2675 functions, 35 functions > 80 lines, 30 functions with CC ≥ 15.

# Appendix B — Non-JavaScript units

Reviewed by the clone detector and structural scan (not line-by-line semantics). Findings are in §5.

| Area | HTML | CSS | JSON | SVG | Review result |
|---|---:|---:|---:|---:|---|
| `prototype/` | 48 | 117 | 10 | 27 | Heavy duplication: 8-file 163-line CSS block, `copy.html`, Admin/Staff/Customer page clones, error pages duplicated into the nginx directory |
| `client/` | 1 | 1 | 2 (package manifests) | 0 | No duplicate blocks; `index.html` is the Vite shell |
| `web/` | 0 | 1 (`public/site.css`) | 2 (package manifests) | 0 | No duplication; CSS served per request (`server.mjs:225`) |

`prototype/resources/json/vehicles.json` and `vehicles2.json` hold different 10-record datasets (0 identical records). Binary image copies exist (`compare_of_car_insurance.webp` under both `image/` and `json/`) and are not code.
