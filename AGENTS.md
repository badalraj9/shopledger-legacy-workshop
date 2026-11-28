# ShopLedger

## Stack

ShopLedger is a Node.js app using CommonJS, Express 4, and `body-parser` for JSON requests. Express serves plain HTML, CSS, and browser JavaScript from `public/`. The app stores its data in `data/db.json`.

## Module map

| Path | Responsibility |
| --- | --- |
| `server.js`, `config.js` | Mount the API and printable invoice route, serve the browser UI, and define the port and shop settings. |
| `public/` | Point-of-sale cart, order register, khata desk, and inventory and GST audit views. |
| `routes/` | API handlers for products and coupons, orders and cancellations, customers and settlements, and reports, cart preview, and export. |
| `lib/orders.js`, `lib/inventory.js`, `lib/ledger.js`, `lib/dates.js` | Order records and cancellation, stock, customer credit, and date helpers. |
| `lib/pricing.js`, `lib/coupons.js`, `lib/tax.js` | Checkout totals, coupon rules, and GST. |
| `lib/invoice.js`, `lib/reports.js` | Printable invoices, dashboard summaries, and GST reconciliation. |
| `lib/store.js`, `data/db.json` | JSON persistence for products, orders, customers, settlements, and audit entries. |

## Commands

- `npm start` runs `node server.js`. The port comes from `PORT` and defaults to `3000`.
- `npm test` is a placeholder. It prints `Error: no test specified` and exits with status `1`.

## Rules

- Write **characterization tests** that capture current behavior before changing it.
- Change only the module the ticket is about.
- Tests must never read or write `data/db.json`. Use in-memory fixtures or temporary test files.
- Add no dependencies.
