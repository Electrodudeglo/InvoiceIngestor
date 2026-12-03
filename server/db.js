// Supabase access: Postgres tables for POs, deliveries and invoices,
// and the private 'invoices' Storage bucket for the original files.
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
export const db = url && key ? createClient(url, key, { auth: { persistSession: false } }) : null;
const BUCKET = 'invoices';

const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

// Purchase orders and goods received, in the shape the front end's rules use.
export async function loadPurchaseOrders() {
  const [pos, lines, grn] = await Promise.all([
    db.from('inv_purchase_orders').select('po_number,supplier,site,cost_centre').then(must),
    db.from('inv_po_lines').select('po_number,sku,description,qty,unit_price').then(must),
    db.from('inv_goods_received').select('po_number,sku,qty_received').then(must),
  ]);
  const out = {}, deliv = {};
  for (const p of pos) { out[p.po_number] = { supplier: p.supplier, site: p.site, cc: p.cost_centre, lines: [] }; deliv[p.po_number] = {}; }
  for (const l of lines) out[l.po_number]?.lines.push({ sku: l.sku, desc: l.description, qty: Number(l.qty), price: Number(l.unit_price) });
  for (const g of grn) if (deliv[g.po_number]) deliv[g.po_number][g.sku] = (deliv[g.po_number][g.sku] || 0) + Number(g.qty_received);
  return { pos: out, deliv };
}

// Save the original file to Storage and create the invoice row.
export async function saveUpload(file) {
  const d = new Date();
  const safe = file.originalname.replace(/[^\w.\-]+/g, '_').slice(-80);
  const path = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${randomUUID()}-${safe}`;
  must(await db.storage.from(BUCKET).upload(path, file.buffer, { contentType: file.mimetype, upsert: false }));
  const row = must(await db.from('inv_invoices')
    .insert({ file_name: file.originalname, mime_type: file.mimetype, storage_path: path, status: 'received' })
    .select('id').single());
  await log(row.id, `Received ${file.originalname}, stored at ${BUCKET}/${path}`);
  return { id: row.id, storage_path: path };
}

export async function saveExtraction(id, inv, model) {
  must(await db.from('inv_invoices').update({
    status: 'extracted', extraction: inv, model,
    supplier: inv.supplier_name, invoice_number: inv.invoice_number, invoice_date: inv.invoice_date,
    po_number: inv.po_number, net: inv.net, vat_rate: inv.vat_rate, vat: inv.vat, total: inv.total,
    updated_at: new Date().toISOString(),
  }).eq('id', id));
  await log(id, `Read by ${model}: ${inv.supplier_name} ${inv.invoice_number}, total ${inv.total}`);
}

export async function saveReadError(id, message) {
  must(await db.from('inv_invoices').update({ status: 'read_failed', read_error: message, updated_at: new Date().toISOString() }).eq('id', id));
  await log(id, `Could not be read: ${message}`);
}

const STATUSES = ['posted', 'review', 'approved_manual', 'fixed', 'rejected'];
const DECISIONS = ['approve', 'reject', 'query'];

// The outcome of the matching rules and any reviewer action.
export async function saveOutcome(id, { status, problems, decision, corrections, message }) {
  const patch = { updated_at: new Date().toISOString() };
  if (STATUSES.includes(status)) patch.status = status;
  if (Array.isArray(problems)) patch.problems = problems.map(String).slice(0, 20);
  if (decision === null || DECISIONS.includes(decision)) { patch.decision = decision; patch.decided_at = decision ? patch.updated_at : null; }
  if (corrections && typeof corrections === 'object') patch.corrections = corrections;
  must(await db.from('inv_invoices').update(patch).eq('id', id));
  if (message) await log(id, String(message).slice(0, 500));
}

// Stored uploads, newest last, with a short-lived link to view each original file.
export async function listInvoices() {
  const rows = must(await db.from('inv_invoices').select('*').order('created_at', { ascending: true }).limit(200));
  const paths = rows.filter(r => r.storage_path).map(r => r.storage_path);
  const signed = paths.length ? must(await db.storage.from(BUCKET).createSignedUrls(paths, 3600)) : [];
  const byPath = Object.fromEntries(signed.map(s => [s.path, s.signedUrl]));
  return rows.map(r => ({ ...r, file_url: byPath[r.storage_path] || null }));
}

async function log(invoiceId, message) {
  const { error } = await db.from('inv_audit_log').insert({ invoice_id: invoiceId, message });
  if (error) console.error('Audit log failed:', error.message);
}
