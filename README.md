# InvoiceIngestor (demo)

A working demo of automated supplier-invoice intake for **Fernhallow Garden Centres**, a fictional group of nine garden centres, each with a cafe. Invoices arrive as emailed PDFs, scanned post and supplier-portal downloads.

**Goal from the brief:** clean invoices should go through without a person retyping them.

This is a **self-contained demo**: a React app that runs entirely in your browser. No AI service, database or server is connected, no keys are needed, and nothing you do leaves your machine.

## Run it

Needs Node 20 or newer.

```bash
npm install
npm run dev        # opens on http://localhost:5173
```

Or build it: `npm run build`, then `npm run preview`.

## What to try

1. **Process inbox:** watch 8 invoices move through *read → matched → posted or needs a person*. The pipeline strip at the top counts each stage.
2. **Click an exception** in the table to see why it stopped, then approve, reject or open it.
3. **Open invoice** shows the document, what was read, the line-by-line match of invoice, order and delivery, and every check.
4. **Upload invoice:** explains how AI reading would work, then lets you "upload" a sample from `public/samples/`. The reading is simulated with the result a model would return. `hollins-scan-HCR-602.jpg` fails on the first read to show the fallback: **Try reading again**, or **Enter by hand**.
5. **Rules the client can tune:** change the price tolerance or confidence threshold and every invoice is re-checked at once. Try 5%, and the Marlow invoice passes.

## How it works

1. **Inbox:** invoices from the mailbox, scanned post, portals or upload.
2. **Reading:** each document becomes structured fields (supplier, invoice number, date, PO number, line items, net, VAT, total) with a confidence score per field.
3. **Matching:** `src/rules.js` does a **three-way match** of invoice, purchase order and goods received. The AI only reads; these deterministic rules decide, so every decision can be explained and audited.
   - PO exists and belongs to the supplier (supplier names are normalised, e.g. "Ltd" ignored)
   - Not a duplicate
   - Every line is on the PO (by product code, else by description)
   - Prices within a tolerance of the PO (default 2%)
   - Quantity billed is no more than delivered and not already billed
   - Net + VAT = total, and VAT is 0, 5 or 20%
   - Every field read above the confidence threshold (default 85%)
4. **Fallback:** if a document can't be read, a reviewer can retry or type it in next to the original. Hand-typed invoices go through the same checks.
5. **Routing:** clean invoices post straight through. Everything else goes to *Needs a person* with plain-English reasons and actions (approve, reject, ask the supplier, link a suggested PO, correct a misread total).

Posted invoices export as CSV for the accounts system, and an audit trail records every step.

## Taking it live (not included)

The live design, kept out of this demo on purpose so nothing external is connected:

- **AI reading:** a small server sends each PDF or image to a vision model (e.g. the OpenAI Responses API) with a strict JSON schema, and gets back the fields and confidence scores used here. The API key stays on the server, and responses aren't stored by the provider.
- **Storage:** original files in private object storage; extracted JSON, purchase orders, deliveries, decisions and audit log in Postgres (e.g. Supabase), with server-only access.
- **Intake:** connect the shared accounts mailbox (Microsoft Graph or Gmail API) and a scan folder.
- **Accounts system:** sync POs and goods received in; post approved invoices out through its API, with cost centres per site and cafe.
- **Security:** sign-in for reviewers, spend limits and rate limits on the AI, and no real supplier data in test environments.
- **Accuracy:** measure extraction on a sample of real invoices before trusting the confidence scores, which are the model's own estimate.

## Project layout

```
src/data.js              Purchase orders, deliveries, demo invoices and simulated AI readings
src/rules.js             Matching rules
src/useDesk.js           App state and processing loop (independent of the layout)
src/components/          Header, Pipeline, Ledger, Detail, Paper, ManualEntry, UploadDialog, Controls
public/samples/          Sample invoice documents
scripts/make_samples.py  Regenerates the sample documents (Python, reportlab, pillow, poppler)
```
