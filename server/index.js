// Small API server. It keeps the OpenAI key off the browser and turns an
// uploaded invoice (PDF or image) into structured JSON.
import 'dotenv/config';
import express from 'express';
import multer from 'multer';
import OpenAI from 'openai';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const PORT = process.env.PORT || 3001;
const MODEL = process.env.OPENAI_MODEL || 'gpt-5.4-mini';
const hasKey = !!process.env.OPENAI_API_KEY;
const client = hasKey ? new OpenAI() : null;

const app = express();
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

app.get('/api/health', (_req, res) => res.json({ openai: hasKey, model: hasKey ? MODEL : '' }));

app.post('/api/extract', upload.single('file'), async (req, res) => {
  if (!hasKey) return res.status(503).json({ error: 'OPENAI_API_KEY is not set on the server (see .env.example)' });
  const f = req.file;
  if (!f) return res.status(400).json({ error: 'No file received' });

  const isPdf = f.mimetype === 'application/pdf' || /\.pdf$/i.test(f.originalname);
  const isImg = /^image\/(png|jpe?g|webp|gif)$/.test(f.mimetype);
  if (!isPdf && !isImg) return res.status(415).json({ error: 'Upload a PDF or an image (PNG, JPG, WEBP)' });

  const b64 = f.buffer.toString('base64');
  const doc = isPdf
    ? { type: 'input_file', filename: f.originalname, file_data: `data:application/pdf;base64,${b64}` }
    : { type: 'input_image', image_url: `data:${f.mimetype};base64,${b64}`, detail: 'high' };

  try {
    const started = Date.now();
    const response = await client.responses.create({
      model: MODEL,
      input: [{ role: 'user', content: [{ type: 'input_text', text: PROMPT }, doc] }],
      text: { format: { type: 'json_schema', name: 'invoice', strict: true, schema: SCHEMA } },
    });
    const invoice = JSON.parse(response.output_text);
    console.log(`Read ${f.originalname} in ${Date.now() - started} ms`);
    res.json({ invoice, model: MODEL });
  } catch (err) {
    console.error('Extraction failed:', err.message);
    res.status(502).json({ error: err.message || 'OpenAI request failed' });
  }
});

// In production, serve the built front end from the same server.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.listen(PORT, () => console.log(`API on http://localhost:${PORT} · OpenAI ${hasKey ? 'on (' + MODEL + ')' : 'off: set OPENAI_API_KEY'}`));
