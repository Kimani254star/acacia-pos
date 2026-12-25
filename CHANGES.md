# Acacia POS changes (7 Dec 2026)

- Sign-in fix: removed the embedded landing page from acacia-books.vercel.app (404 DEPLOYMENT_NOT_FOUND) that covered the whole screen before sign-in. The sign-in form now shows straight away. The dead "Back to home" button and the dead Acacia Books link on the sign-in form were removed too (landing-gate.js is now a stub, index.html no longer has the iframe).
- POS Dashboard rebuilt in the same format as the CRM dashboard: greeting with your first name, Today / 7D / 30D / 90D range, Held sales and lime Start selling buttons, lime Sales card, Transactions, Avg. transaction and Low stock cards with trend lines, Sales chart (this period vs previous, hourly for Today), dark Payment methods panel with cash in drawer, Recent sales, Top products, Low-stock alerts, Shift and till, Quick actions.
- The Products grid (All / Low stock / Out of stock, search and product cards) no longer shows on the dashboard. Products are still on the Sell screen.
- Files changed: index.html, app.js (dashboard replaced inside the existing file), landing-gate.js, sw.js (cache version).
- Selling, Shift, Held sales, Today's sales, Settings and the other screens are untouched.

## Refunds, end-of-day report and barcode scanning (8 Dec 2026)
- **Refunds:** Sales (left menu) now opens any day (date box at the top) with a Refund button on each receipt. Pick how many of each item come back, how to pay back (Cash, M-Pesa, ...) and a reason. Stock goes back to the same warehouse, cash refunds come off the drawer, a refund slip prints, and the dashboard shows net sales. Refunds are saved in a new key, posRefunds. Credit or unpaid sales are blocked: issue a credit note in Acacia Books for those. Refunds need a connection.
- **End-of-day report:** the Shift screen shows sales, discounts, VAT, refunds, payments by method, expected cash and, on closing, counted cash and the difference. "Print shift report" any time; closing the shift prints the end-of-day report. Expected cash now includes cash refunds.
- **Barcode scanning:** a USB or Bluetooth scanner works anywhere on the Sell screen (it types into the search box and presses Enter). Items match by SKU or by a barcode / ean / upc / gtin / code field. A camera button (phone or tablet browsers that support it) scans too. A short beep confirms each item added.
- **Fix:** the sidebar highlight script crashed on every page load ("$ is not defined"); fixed.
- Files changed: app.js, index.html, sw.js (cache version).
- Not done: Acacia Books does not read posRefunds yet, so post a credit note there for the ledger (and eTIMS if the sale was fiscalised).

## Dashboard period filter
- The period pills on the dashboard are now a dropdown: This financial year, Last financial year, Year to date, This month, Last month, This quarter, Last quarter, Last 30 days, Last 90 days, Last 12 months, This week, Today, All time, Custom range. From/To dates beside it show the selected range; editing them switches to Custom range.
- Financial year starts in October (set window.ACX_FISCAL_START_MONTH to 1-12 to change it); quarters follow the financial year. The default view is unchanged.
- File changed: app.js.
