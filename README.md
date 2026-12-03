# InvoiceIngestor

Front-end simulator of an automated supplier-invoice pipeline for **Fernhallow Garden Centres** (a fictional client): nine garden centres, each with a cafe, receiving invoices as emailed PDFs, scanned post and supplier-portal downloads.

**Goal from the brief:** clean invoices should go through without a person retyping them.

## Run it

No install or build step. Open `index.html` in a browser (React 18 and `htm` load from a CDN, so you need an internet connection).

## How it works

1. **Inbox:** invoices arrive from the mailbox, scanned post or portals. You can also drag and drop files or upload them; they are given sample contents.
2. **Reading:** each page is turned into structured fields (supplier, invoice number, date, PO number, lines, net, VAT, total) with a confidence score per field. *In this simulator the values are pre-filled. In the real build a vision model would extract them.*
3. **Matching:** deterministic rules do a three-way match of invoice, purchase order and goods received. The AI only reads the invoice; the rules decide.
   - PO exists and belongs to the supplier
   - Not a duplicate (same supplier and invoice number)
   - Prices within a tolerance of the PO (default 2%)
   - Quantity billed is no more than delivered and not already billed
   - Net + VAT = total, and VAT is 0, 5 or 20%
   - Every field read above the confidence threshold (default 85%)
4. **Routing:** invoices that pass every check are posted straight through. Anything else goes to the *Needs a person* queue with plain-English reasons. The reviewer can approve, reject, ask the supplier, link a suggested PO or correct a misread total.

You can tune the tolerance and confidence thresholds live. The page also exports posted invoices as CSV for the accounts system and keeps an audit trail.

## Sample scenarios

| Invoice | Source | Outcome |
|---|---|---|
| Greenleaf GL-4471 | Email | Straight through |
| Severn Valley Dairy SVD-20931 | Email | Straight through (zero-rated VAT) |
| Ashby AB/11872 | Scan | Straight through |
| Marlow MGT-0932 | Email | Price 4.6% over PO |
| Hollins HCR-558 | Portal | Billed 20, delivered 16 |
| Greenleaf GL-4471 (resent) | Email | Duplicate |
| Bramble BPP-3310 | Scan | No PO number, matching PO suggested |
| Westcott WS-77120 | Scan | Total misread, low confidence |

## Next steps for a real build

- Connect the shared mailbox (Microsoft Graph or Gmail API) and a scan folder
- Use a vision model with a JSON schema for extraction
- Store POs and goods received in a database synced from the accounts system
- Post approved invoices through the accounts system's API, with cost centres per site and cafe
- Add user sign-in and an approval audit
