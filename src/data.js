// Seed data: Fernhallow's open purchase orders and goods received (fictional).
export const POS = {
  'PO-10231': { supplier: 'Greenleaf Nurseries', site: 'Ludlow', cc: 'Garden', lines: [
    { sku: 'PLT-LAV-2L', desc: 'Lavender Hidcote 2L', qty: 120, price: 3.40 },
    { sku: 'PLT-HEB-3L', desc: 'Hebe Pink Paradise 3L', qty: 60, price: 4.85 }] },
  'PO-10233': { supplier: 'Ashby Compost & Bark', site: 'Bridgnorth', cc: 'Garden', lines: [
    { sku: 'COMP-MP-50', desc: 'Multi-purpose compost 50L', qty: 200, price: 3.10 },
    { sku: 'BARK-60', desc: 'Bark chippings 60L', qty: 80, price: 4.20 }] },
  'PO-10234': { supplier: 'Marlow Garden Tools', site: 'Hereford', cc: 'Garden', lines: [
    { sku: 'SPADE-SS', desc: 'Stainless border spade', qty: 24, price: 18.60 },
    { sku: 'TROW-ERG', desc: 'Ergonomic trowel', qty: 48, price: 11.95 },
    { sku: 'SHEAR-HD', desc: 'Heavy-duty hedge shears', qty: 12, price: 22.40 }] },
  'PO-10236': { supplier: 'Severn Valley Dairy', site: 'Ludlow', cc: 'Cafe', lines: [
    { sku: 'MILK-WH-4L', desc: 'Whole milk 4L', qty: 40, price: 3.15 },
    { sku: 'CREAM-DBL-1L', desc: 'Double cream 1L', qty: 12, price: 4.60 }] },
  'PO-10237': { supplier: 'Hollins Coffee Roasters', site: 'Welshpool', cc: 'Cafe', lines: [
    { sku: 'COF-HOUSE-1KG', desc: 'House blend beans 1kg', qty: 20, price: 14.50 },
    { sku: 'COF-DECAF-1KG', desc: 'Decaf beans 1kg', qty: 6, price: 15.20 }] },
  'PO-10238': { supplier: 'Bramble Pots & Planters', site: 'Shrewsbury', cc: 'Garden', lines: [
    { sku: 'POT-TC-30', desc: 'Terracotta pot 30cm', qty: 40, price: 6.75 },
    { sku: 'POT-GLZ-40', desc: 'Glazed planter 40cm', qty: 15, price: 19.90 }] },
  'PO-10239': { supplier: 'Westcott Seeds', site: 'Oswestry', cc: 'Garden', lines: [
    { sku: 'SEED-VEG', desc: 'Veg seed assortment', qty: 300, price: 1.15 },
    { sku: 'SEED-WF', desc: 'Wildflower seed mix', qty: 150, price: 1.60 }] },
  // Open POs for the sample files in /samples (upload these to try real extraction)
  'PO-10240': { supplier: 'Greenleaf Nurseries', site: 'Kidderminster', cc: 'Garden', lines: [
    { sku: 'PLT-LAV-2L', desc: 'Lavender Hidcote 2L', qty: 80, price: 3.40 },
    { sku: 'PLT-HEB-3L', desc: 'Hebe Pink Paradise 3L', qty: 30, price: 4.85 }] },
  'PO-10241': { supplier: 'Severn Valley Dairy', site: 'Leominster', cc: 'Cafe', lines: [
    { sku: 'MILK-WH-4L', desc: 'Whole milk 4L', qty: 30, price: 3.15 },
    { sku: 'CREAM-DBL-1L', desc: 'Double cream 1L', qty: 10, price: 4.60 }] },
  'PO-10242': { supplier: 'Ashby Compost & Bark', site: 'Bromsgrove', cc: 'Garden', lines: [
    { sku: 'COMP-MP-50', desc: 'Multi-purpose compost 50L', qty: 150, price: 3.10 },
    { sku: 'BARK-60', desc: 'Bark chippings 60L', qty: 40, price: 4.20 }] },
  'PO-10243': { supplier: 'Marlow Garden Tools', site: 'Bromsgrove', cc: 'Garden', lines: [
    { sku: 'SPADE-SS', desc: 'Stainless border spade', qty: 10, price: 18.60 },
    { sku: 'TROW-ERG', desc: 'Ergonomic trowel', qty: 20, price: 11.95 }] },
  'PO-10244': { supplier: 'Hollins Coffee Roasters', site: 'Hereford', cc: 'Cafe', lines: [
    { sku: 'COF-HOUSE-1KG', desc: 'House blend beans 1kg', qty: 12, price: 14.50 },
    { sku: 'COF-DECAF-1KG', desc: 'Decaf beans 1kg', qty: 4, price: 15.20 }] },
  // Open POs used by the "New invoice arrives" button
  'PO-10250': { supplier: 'Greenleaf Nurseries', site: 'Hereford', cc: 'Garden', lines: [
    { sku: 'PLT-LAV-2L', desc: 'Lavender Hidcote 2L', qty: 60, price: 3.40 }] },
  'PO-10251': { supplier: 'Severn Valley Dairy', site: 'Welshpool', cc: 'Cafe', lines: [
    { sku: 'MILK-WH-4L', desc: 'Whole milk 4L', qty: 25, price: 3.15 }] },
  'PO-10252': { supplier: 'Ashby Compost & Bark', site: 'Oswestry', cc: 'Garden', lines: [
    { sku: 'COMP-MP-50', desc: 'Multi-purpose compost 50L', qty: 100, price: 3.10 }] },
};

// Goods received: everything delivered in full, except one short delivery.
export const DELIV = {};
for (const [k, p] of Object.entries(POS)) {
  DELIV[k] = {};
  p.lines.forEach(l => { DELIV[k][l.sku] = l.qty; });
}
DELIV['PO-10237']['COF-HOUSE-1KG'] = 16;

export const SUPPLIERS = [...new Set(Object.values(POS).map(p => p.supplier))];

// Swap in the purchase orders and deliveries loaded from the database.
// The objects are updated in place so every module that imported them sees the new data.
export function setPurchaseOrders(pos, deliv) {
  for (const k of Object.keys(POS)) delete POS[k];
  for (const k of Object.keys(DELIV)) delete DELIV[k];
  Object.assign(POS, pos);
  Object.assign(DELIV, deliv);
  SUPPLIERS.length = 0;
  SUPPLIERS.push(...new Set(Object.values(POS).map(p => p.supplier)));
}

export const ADDR = {
  'Greenleaf Nurseries': 'Teme Lane, Tenbury Wells',
  'Ashby Compost & Bark': 'Unit 7, Ashby Trading Estate',
  'Marlow Garden Tools': '14 Forge Street, Redditch',
  'Severn Valley Dairy': 'Mill Farm, Bewdley',
  'Hollins Coffee Roasters': '3 Kiln Yard, Welshpool',
  'Bramble Pots & Planters': 'The Old Brickworks, Wem',
  'Westcott Seeds': 'Westcott Barns, Knighton',
};

export const SRC = { email: 'Email PDF', scan: 'Scanned post', portal: 'Supplier portal', upload: 'Uploaded' };
export const FIELD = { supplier: 'Supplier', invNo: 'Invoice no.', date: 'Date', po: 'PO number', net: 'Net', vat: 'VAT', total: 'Total' };

export const r2 = n => Math.round(n * 100) / 100;
export const gbp = n => (Number.isFinite(n) ? n : 0).toLocaleString('en-GB', { style: 'currency', currency: 'GBP' });
export const now = () => {
  const d = new Date();
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
};

export function mk(o) {
  const net = r2(o.lines.reduce((a, l) => a + l.qty * l.price, 0));
  const vat = r2(net * o.vatRate / 100);
  const conf = { supplier: .99, invNo: .98, date: .97, po: .97, net: .98, vat: .97, total: .98, ...(o.conf || {}) };
  return { net, vat, total: r2(net + vat), ...o, conf };
}

const poLines = (po, over = {}) => POS[po].lines.map(l => ({ sku: l.sku, desc: l.desc, qty: l.qty, price: l.price, ...(over[l.sku] || {}) }));

export const seed = () => [
  mk({ id: 'i1', source: 'email', file: 'GL-4471.pdf', supplier: 'Greenleaf Nurseries', invNo: 'GL-4471', date: '26 Nov 2026', po: 'PO-10231', vatRate: 20, lines: poLines('PO-10231'), received: '08:02' }),
  mk({ id: 'i2', source: 'email', file: 'SVD-20931.pdf', supplier: 'Severn Valley Dairy', invNo: 'SVD-20931', date: '27 Nov 2026', po: 'PO-10236', vatRate: 0, lines: poLines('PO-10236'), received: '08:05' }),
  mk({ id: 'i3', source: 'scan', file: 'post-scan-0412.tif', supplier: 'Ashby Compost & Bark', invNo: 'AB/11872', date: '24 Nov 2026', po: 'PO-10233', vatRate: 20, lines: poLines('PO-10233'), received: '08:20', conf: { invNo: .93, date: .91, net: .94, vat: .92, total: .95 } }),
  mk({ id: 'i4', source: 'email', file: 'MGT-0932.pdf', supplier: 'Marlow Garden Tools', invNo: 'MGT-0932', date: '27 Nov 2026', po: 'PO-10234', vatRate: 20, lines: poLines('PO-10234', { 'TROW-ERG': { price: 12.50 } }), received: '08:31' }),
  mk({ id: 'i5', source: 'portal', file: 'hollins-portal-558.pdf', supplier: 'Hollins Coffee Roasters', invNo: 'HCR-558', date: '28 Nov 2026', po: 'PO-10237', vatRate: 0, lines: poLines('PO-10237'), received: '08:40' }),
  mk({ id: 'i6', source: 'email', file: 'GL-4471 resent.pdf', supplier: 'Greenleaf Nurseries', invNo: 'GL-4471', date: '26 Nov 2026', po: 'PO-10231', vatRate: 20, lines: poLines('PO-10231'), received: '09:14' }),
  mk({ id: 'i7', source: 'scan', file: 'post-scan-0415.tif', supplier: 'Bramble Pots & Planters', invNo: 'BPP-3310', date: '25 Nov 2026', po: null, vatRate: 20, lines: poLines('PO-10238'), received: '09:22', conf: { po: .4 } }),
  { ...mk({ id: 'i8', source: 'scan', faded: true, file: 'post-scan-0419.tif', supplier: 'Westcott Seeds', invNo: 'WS-77120', date: '25 Nov 2026', po: 'PO-10239', vatRate: 20, lines: poLines('PO-10239'), received: '09:30', conf: { total: .61, vat: .88 } }), total: 762.00, printed: { total: 702.00 } },
];

const POOL = [
  { source: 'email', supplier: 'Greenleaf Nurseries', po: 'PO-10250', vatRate: 20, pre: 'GL-' },
  { source: 'portal', supplier: 'Severn Valley Dairy', po: 'PO-10251', vatRate: 0, pre: 'SVD-' },
  { source: 'scan', supplier: 'Ashby Compost & Bark', po: 'PO-10252', vatRate: 20, pre: 'AB/' },
];

export function poolInvoice(n) {
  const t = POOL[(n - 1) % POOL.length];
  const invNo = t.pre + (5000 + Math.floor(Math.random() * 4000));
  const { pre, ...rest } = t;
  return mk({ id: 'n' + n, file: invNo + '.pdf', invNo, date: '3 Dec 2026', received: now(), lines: poLines(t.po), ...rest });
}
