# InvoiceIngestor

Automated supplier-invoice intake for **Fernhallow Garden Centres** (a fictional client): nine garden centres, each with a cafe, receiving invoices as emailed PDFs, scanned post and supplier-portal downloads.

**Goal from the brief:** clean invoices should go through without a person retyping them.

React (Vite) front end plus a small Node/Express server that sends uploaded invoices to OpenAI for reading, and stores the files, the extracted JSON, purchase orders and decisions in Supabase. All keys stay on the server.

## Run it

Needs Node 18 or newer.

```bash
npm install
cp .env.example .env      # then put your OpenAI key in .env
npm run dev               # web on http://localhost:5173, API on :3001
```

On Windows, use `copy .env.example .env` instead of `cp`.

To run a production build:

```bash
npm run build
npm start                 # serves the app and API on http://localhost:3001
```

Without keys the app still runs: the 8 built-in sample invoices work, uploads show "could not be read" and nothing is saved.

## Storage (Supabase)

| What | Where |
|---|---|
| Original PDFs and images | Storage bucket `invoices` (private), at `YYYY/MM/<uuid>-<file name>` |
| What the AI read (full JSON), status, problems, decision, corrections, hand-typed entry | table `inv_invoices` |
| Purchase orders and their lines | tables `inv_purchase_orders`, `inv_po_lines` |
| Goods received (deliveries) | table `inv_goods_received` |
| Audit trail per invoice | table `inv_audit_log` |

Set up a new Supabase project by running `supabase/schema.sql`, then `supabase/seed.sql`, in the SQL editor. Put the project URL and the **service role** key in `.env`. Row Level Security is on with no public policies, so only the server can read or write; the browser never talks to Supabase directly. Original files are shown through signed links that expire after an hour. OpenAI is called with `store: false`, so the only copy of each result is in your database.

The 8 built-in demo invoices are not saved; uploads are, and they come back after a refresh.

## Try the upload

Upload a file from `samples/` with **Upload invoice**, or drag it onto the Inbox:

| File | Expected outcome |
|---|---|
| `greenleaf-GL-4502.pdf` | Straight through |
| `severn-dairy-SVD-21007.pdf` | Straight through (zero-rated VAT) |
| `ashby-scan-AB-11990.jpg` | Scanned image, straight through |
| `hollins-scan-HCR-602.jpg` / `.pdf` | Office-scanner look with a "received" stamp; the PDF is image-only (no text layer). Straight through |
| `marlow-MGT-1017.pdf` | Needs a person: trowel 10.5% above the PO price |

Regenerate them with `python scripts/make_samples.py`.

## How it works

1. **Inbox:** invoices arrive from the mailbox, scanned post, portals or upload.
2. **Reading:** `server/index.js` sends the PDF (`input_file`) or image (`input_image`) to the OpenAI Responses API with a strict JSON schema. It returns the supplier, invoice number, date, PO number, line items, net, VAT, total and a confidence score per field. The model is set by `OPENAI_MODEL` (default `gpt-5.4-mini`). The 8 built-in samples are pre-read.
3. **Matching:** `src/rules.js` does a three-way match of invoice, purchase order and goods received. The AI only reads the invoice; these deterministic rules decide.
   - PO exists and belongs to the supplier (supplier names are normalised, e.g. "Ltd" ignored)
   - Not a duplicate
   - Every line is on the PO (by product code, else by description)
   - Prices within a tolerance of the PO (default 2%)
   - Quantity billed is no more than delivered and not already billed
   - Net + VAT = total, and VAT is 0, 5 or 20%
   - Every field read above the confidence threshold (default 85%)
4. **If the AI can't read it:** the invoice is flagged "AI could not read it" and the reviewer can **try reading again** (the stored original is re-sent; this fixes timeouts and rate limits) or **enter it by hand** in a form next to the document. The form can copy lines from the PO to save typing, works out net, VAT and total, and the hand-typed invoice then goes through exactly the same checks. It is saved with `entered_by_hand = true` and the typed values in `manual_entry`. The same form lets a reviewer correct hard-to-read fields on any invoice. OpenAI calls time out after 90 seconds and are retried twice automatically first.
5. **Routing:** clean invoices are posted straight through. Anything else goes to *Needs a person* with plain-English reasons. The reviewer can approve, reject, ask the supplier, link a suggested PO or correct a misread total.

## Project layout

```
server/index.js        Express API: health, extract (OpenAI), POs, saved invoices
server/db.js           Supabase tables and Storage
supabase/              schema.sql and seed.sql
src/data.js            Purchase orders, deliveries and sample invoices
src/rules.js           Matching rules
src/useDesk.js         App state and processing loop (layout-independent)
src/components/        Header, Pipeline, Ledger, Detail, Paper, ManualEntry, Controls
samples/               Invoices to upload
scripts/make_samples.py
```

## Next steps for a real build

- Connect the shared mailbox (Microsoft Graph or Gmail API) and a scan folder
- Sync POs and goods received from the accounts system into the database
- Post approved invoices through the accounts system's API, with cost centres per site and cafe
- Add user sign-in and an approval audit
- Measure extraction accuracy on real invoices before trusting the confidence scores (they are the model's own estimate)
