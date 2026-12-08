# Acacia POS changes (7 Dec 2026)

- Sign-in fix: removed the embedded landing page from acacia-books.vercel.app (404 DEPLOYMENT_NOT_FOUND) that covered the whole screen before sign-in. The sign-in form now shows straight away. The dead "Back to home" button and the dead Acacia Books link on the sign-in form were removed too (landing-gate.js is now a stub, index.html no longer has the iframe).
- POS Dashboard rebuilt in the same format as the CRM dashboard: greeting with your first name, Today / 7D / 30D / 90D range, Held sales and lime Start selling buttons, lime Sales card, Transactions, Avg. transaction and Low stock cards with trend lines, Sales chart (this period vs previous, hourly for Today), dark Payment methods panel with cash in drawer, Recent sales, Top products, Low-stock alerts, Shift and till, Quick actions.
- The Products grid (All / Low stock / Out of stock, search and product cards) no longer shows on the dashboard. Products are still on the Sell screen.
- Files changed: index.html, app.js (dashboard replaced inside the existing file), landing-gate.js, sw.js (cache version).
- Selling, Shift, Held sales, Today's sales, Settings and the other screens are untouched.
