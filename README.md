# InvoiceIngestor

Automated supplier-invoice intake for **Fernhallow Garden Centres** (a fictional client): nine garden centres, each with a cafe, receiving invoices as emailed PDFs, scanned post and supplier-portal downloads.

**Goal from the brief:** clean invoices should go through without a person retyping them.

React (Vite) front end plus a small Node/Express server that sends uploaded invoices to OpenAI for reading. The API key stays on the server.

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

Without a key the app still runs: the 8 built-in sample invoices work, but uploads show "could not be read".

## Try the upload

Upload a file from `samples/` with **Upload invoice**, or drag it onto the Inbox:

| File | Expected outcome |
|---|---|
| `greenleaf-GL-4502.pdf` | Straight through |
| `severn-dairy-SVD-21007.pdf` | Straight through (zero-rated VAT) |
| `ashby-scan-AB-11990.jpg` | Scanned image, straight through |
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
4. **Routing:** clean invoices are posted straight through. Anything else goes to *Needs a person* with plain-English reasons. The reviewer can approve, reject, ask the supplier, link a suggested PO or correct a misread total.

## Project layout

```
server/index.js        Express API: /api/health, /api/extract (OpenAI)
src/data.js            Purchase orders, deliveries and sample invoices
src/rules.js           Matching rules
src/useDesk.js         App state and processing loop (layout-independent)
src/components/        Header, Pipeline, Ledger, Detail, Paper, Controls
samples/               Invoices to upload
scripts/make_samples.py
```

## Next steps for a real build

- Connect the shared mailbox (Microsoft Graph or Gmail API) and a scan folder
- Store POs and goods received in a database synced from the accounts system
- Post approved invoices through the accounts system's API, with cost centres per site and cafe
- Add user sign-in and an approval audit
- Measure extraction accuracy on real invoices before trusting the confidence scores (they are the model's own estimate)
