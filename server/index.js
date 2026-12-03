// Small API server. It keeps the OpenAI key off the browser and turns an
// uploaded invoice (PDF or image) into structured JSON.
import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import OpenAI from 'openai';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, loadPurchaseOrders, saveUpload, saveExtraction, saveReadError, saveOutcome, listInvoices, getInvoice, downloadFile } from './db.js';

const PORT = process.env.PORT || 3001;
const MODEL = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
const hasKey = !!process.env.OPENAI_API_KEY;
const client = hasKey ? new OpenAI({ timeout: 90_000, maxRetries: 2 }) : null;

const app = express();
app.use(express.json({ limit: '100kb' }));
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });

// What we want back from the model. Strict JSON schema, so the shape is guaranteed.
const num = { type: 'number' };
const conf = { type: 'number', description: 'Your confidence from 0 to 1 that this value is read correctly' };
const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['supplier_name', 'invoice_number', 'invoice_date', 'po_number', 'currency', 'lines', 'net', 'vat_rate', 'vat', 'total', 'confidence'],
  properties: {
    supplier_name: { type: 'string', description: 'The company that issued the invoice (not the customer)' },
    invoice_number: { type: 'string' },
    invoice_date: { type: 'string', description: 'As printed, e.g. 26 Nov 2026' },
    po_number: { type: ['string', 'null'], description: "The customer's purchase order reference, e.g. PO-10231. Null if none is printed." },
    currency: { type: 'string', description: 'ISO code, e.g. GBP' },
    lines: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false,
        required: ['description', 'product_code', 'quantity', 'unit_price'],
        properties: {
          description: { type: 'string' },
          product_code: { type: ['string', 'null'] },
          quantity: num,
          unit_price: { type: 'number', description: 'Price per unit excluding VAT' },
        },
      },
    },
    net: { type: 'number', description: 'Total excluding VAT' },
    vat_rate: { type: 'number', description: 'VAT percentage, e.g. 20 or 0' },
    vat: num,
    total: { type: 'number', description: 'Total including VAT, as printed' },
    confidence: {
      type: 'object', additionalProperties: false,
      required: ['supplier', 'invoice_number', 'invoice_date', 'po_number', 'net', 'vat', 'total'],
      properties: { supplier: conf, invoice_number: conf, invoice_date: conf, po_number: conf, net: conf, vat: conf, total: conf },
    },
  },
};

const PROMPT = `You are reading a supplier invoice addressed to Fernhallow Garden Centres.
Extract the fields exactly as printed. Do not calculate or correct values: if the printed total looks wrong, still return the printed total.
For each confidence score, lower it when the text is blurred, faded, handwritten, cut off or ambiguous.
If a field is missing, return an empty string (or null for po_number and product_code) with low confidence.`;

app.get('/api/health', (_req, res) => res.json({ openai: hasKey, model: hasKey ? MODEL : '', supabase: !!db }));

// Purchase orders and deliveries from the database (the front end falls back to its built-in copy without Supabase).
app.get('/api/pos', async (_req, res) => {
  if (!db) return res.status(503).json({ error: 'Supabase is not configured' });
  try { res.json(await loadPurchaseOrders()); } catch (err) { res.status(500).json({ error: err.message }); }
});

// Uploaded invoices saved earlier, so they survive a refresh.
app.get('/api/invoices', async (_req, res) => {
  if (!db) return res.json({ invoices: [] });
  try { res.json({ invoices: await listInvoices() }); } catch (err) { res.status(500).json({ error: err.message }); }
});

// Matching result and reviewer decisions for a stored invoice.
app.patch('/api/invoices/:id', async (req, res) => {
  if (!db) return res.status(503).json({ error: 'Supabase is not configured' });
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Bad invoice id' });
  try { await saveOutcome(req.params.id, req.body || {}); res.json({ ok: true }); } catch (err) { res.status(500).json({ error: err.message }); }
});

app.post('/api/extract', upload.single('file'), async (req, res) => {
  const f = req.file;
  if (!f) return res.status(400).json({ error: 'No file received' });

  const isPdf = f.mimetype === 'application/pdf' || /\.pdf$/i.test(f.originalname);
  const isImg = /^image\/(png|jpe?g|webp)$/.test(f.mimetype);
  if (!isPdf && !isImg) return res.status(415).json({ error: 'Upload a PDF or an image (PNG, JPG, WEBP)' });
  if (isPdf) f.mimetype = 'application/pdf';

  // 1. Keep the original file and create its database row.
  let record = null;
  if (db) {
    try { record = await saveUpload(f); }
    catch (err) { console.error('Saving to Supabase failed:', err.message); return res.status(502).json({ error: 'Could not save the file to Supabase: ' + err.message }); }
  }
  if (!hasKey) {
    const msg = 'OPENAI_API_KEY is not set on the server (see .env.example)';
    if (record) await saveReadError(record.id, msg).catch(() => {});
    return res.status(503).json({ error: msg, record });
  }

  try {
    const invoice = await readDocument(f.buffer, f.mimetype, f.originalname);
    // 2. Store what was read next to the file.
    if (record) await saveExtraction(record.id, invoice, MODEL).catch(err => console.error('Saving extraction failed:', err.message));
    res.json({ invoice, model: MODEL, record });
  } catch (err) {
    console.error('Extraction failed:', err.message);
    if (record) await saveReadError(record.id, err.message).catch(() => {});
    res.status(502).json({ error: err.message || 'OpenAI request failed', record });
  }
});

// Try reading a stored invoice again (e.g. after a timeout), using the original file from Storage.
app.post('/api/invoices/:id/retry', async (req, res) => {
  if (!db) return res.status(503).json({ error: 'Supabase is not configured' });
  if (!hasKey) return res.status(503).json({ error: 'OPENAI_API_KEY is not set on the server' });
  if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'Bad invoice id' });
  try {
    const row = await getInvoice(req.params.id);
    if (!row?.storage_path) return res.status(404).json({ error: 'No stored file for this invoice' });
    const buf = await downloadFile(row.storage_path);
    const invoice = await readDocument(buf, row.mime_type, row.file_name);
    await saveExtraction(row.id, invoice, MODEL);
    res.json({ invoice, model: MODEL, record: { id: row.id, storage_path: row.storage_path } });
  } catch (err) {
    console.error('Retry failed:', err.message);
    await saveReadError(req.params.id, err.message).catch(() => {});
    res.status(502).json({ error: err.message || 'OpenAI request failed' });
  }
});

// Send one document to OpenAI and get the invoice back as JSON matching SCHEMA.
async function readDocument(buffer, mimetype, filename) {
  const b64 = buffer.toString('base64');
  const isPdf = mimetype === 'application/pdf';
  const doc = isPdf
    ? { type: 'input_file', filename, file_data: `data:application/pdf;base64,${b64}` }
    : { type: 'input_image', image_url: `data:${mimetype};base64,${b64}`, detail: 'high' };
  const started = Date.now();
  const response = await client.responses.create({
    model: MODEL,
    input: [{ role: 'user', content: [{ type: 'input_text', text: PROMPT }, doc] }],
    text: { format: { type: 'json_schema', name: 'invoice', strict: true, schema: SCHEMA } },
    store: false, // don't keep the response on OpenAI's side; our copy is in Supabase
  });
  if (response.status && response.status !== 'completed') throw new Error(`OpenAI response ${response.status}`);
  let invoice;
  try { invoice = JSON.parse(response.output_text); } catch { throw new Error('OpenAI returned something that is not valid JSON'); }
  if (!invoice.lines?.length && !invoice.total) throw new Error('Nothing that looks like an invoice was found in the document');
  console.log(`Read ${filename} in ${Date.now() - started} ms`);
  return invoice;
}

// In production, serve the built front end from the same server.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, () => console.log(`API on http://localhost:${PORT} · OpenAI ${hasKey ? 'on (' + MODEL + ')' : 'off: set OPENAI_API_KEY'} · Supabase ${db ? 'on' : 'off: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY'}`));
