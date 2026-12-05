import test from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET = 'j'.repeat(40);
const { default: PI } = await import('../../models/PurchaseInvoice.js');
const { default: Product } = await import('../../models/Product.js');
const C = await import('../../controllers/purchaseInvoiceController.js');
const { normalisePurchaseVariants } = await import('../../utils/variantValidator.js');

const res = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
const admin = { adminUser: { role: 'super_admin', _id: 'a1', email: 'a@x.in' }, ip: '1.1.1.1', headers: {} };
const base = (items) => ({ vendor: { name: 'V' }, invoiceNumber: 'I1', invoiceDate: '2026-01-01', taxType: 'intra', items });
const line = (o = {}) => ({ description: 'Kurta Set', qty: 10, unitPrice: 100, taxableValue: 1000, gstRate: 5, sellingPrice: 300, ...o });

test('normalisePurchaseVariants: sizes 1–5 in one colour; rejects bad rows', () => {
  const r = normalisePurchaseVariants(['1Y','2Y','3Y','4Y','5Y'].map((s) => ({ size: s, colour: 'Peach', qty: '2' })));
  assert.equal(r.ok, true); assert.equal(r.variants.length, 5); assert.equal(r.variants[0].qty, 2);
  assert.equal(normalisePurchaseVariants([{ size: '', qty: 1 }]).ok, false);
  assert.equal(normalisePurchaseVariants([{ size: '1Y', qty: 1.5 }]).ok, false);
  assert.equal(normalisePurchaseVariants([{ size: '1Y', colour: 'a', qty: 1 }, { size: '1y', colour: 'A', qty: 1 }]).ok, false);
  assert.equal(normalisePurchaseVariants('x').ok, false);
  assert.equal(normalisePurchaseVariants([]).ok, true);
});

test('create: breakdown stored, qty = sum; no breakdown ⇒ identical legacy item (no variants key)', async () => {
  const seen = []; const o = PI.create; PI.create = async (d) => { seen.push(d); return { _id: 'i1', ...d }; };
  try {
    let r = res();
    await C.createPurchaseInvoice({ ...admin, body: base([line({ qty: 99, variants: ['1Y','2Y','3Y','4Y','5Y'].map((s) => ({ size: s, colour: 'Peach', qty: 2 })) })]) }, r);
    assert.equal(r.code, 201);
    assert.equal(seen[0].items[0].qty, 10, 'qty forced to the sum of rows, not the client figure');
    assert.equal(seen[0].items[0].variants.length, 5);
    r = res(); await C.createPurchaseInvoice({ ...admin, body: base([line()]) }, r);
    assert.equal(r.code, 201); assert.equal(seen[1].items[0].qty, 10); assert.equal('variants' in seen[1].items[0], false);
    r = res(); await C.createPurchaseInvoice({ ...admin, body: base([line({ variants: [{ size: '', qty: 1 }] })]) }, r);
    assert.equal(r.code, 400); assert.equal(seen.length, 2);
  } finally { PI.create = o; }
});

test('update: absent variants keep stored breakdown (old admin page); [] clears; bad → 400 before DB', async () => {
  const f = PI.findById, u = PI.findByIdAndUpdate; const ups = []; let upCalls = 0;
  const stored = { _id: 'i1', status: 'active', taxType: 'intra', billing: { cess: 0 }, items: [{ lineKey: 'k1', variants: [{ size: '1Y', colour: 'Red', qty: 3 }, { size: '2Y', colour: 'Red', qty: 4 }] }] };
  PI.findById = async () => stored; PI.findByIdAndUpdate = async (id, upd) => { upCalls++; ups.push(upd); return { _id: id }; };
  try {
    let r = res(); await C.updatePurchaseInvoice({ ...admin, params: { id: 'i1' }, body: { items: [line({ lineKey: 'k1', qty: 99 })] } }, r);
    assert.equal(ups[0].items[0].variants.length, 2); assert.equal(ups[0].items[0].qty, 7);
    r = res(); await C.updatePurchaseInvoice({ ...admin, params: { id: 'i1' }, body: { items: [line({ lineKey: 'k1', qty: 5, variants: [] })] } }, r);
    assert.equal('variants' in ups[1].items[0], false); assert.equal(ups[1].items[0].qty, 5);
    r = res(); await C.updatePurchaseInvoice({ ...admin, params: { id: 'i1' }, body: { items: [line({ lineKey: 'k1', variants: [{ size: '1Y', qty: -1 }] })] } }, r);
    assert.equal(r.code, 400); assert.equal(upCalls, 2);
  } finally { PI.findById = f; PI.findByIdAndUpdate = u; }
});

test('submit: sized line ⇒ ONE draft product with a variant per size/colour; plain line ⇒ unchanged stock-only product', async () => {
  const made = []; const f = PI.findById, pf = Product.findOne, pc = Product.create;
  const inv = { _id: 'i1', status: 'draft', items: [
    { lineKey: 'a', description: 'Kurta', qty: 10, sellingPrice: 300, mrp: 400, unitPrice: 100, variants: ['1Y','2Y','3Y','4Y','5Y'].map((s) => ({ size: s, colour: 'Peach', qty: 2 })) },
    { lineKey: 'b', description: 'Plain', qty: 6, sellingPrice: 200, unitPrice: 80 }], save: async () => {} };
  PI.findById = async () => inv; Product.findOne = () => ({ select: async () => null });
  Product.create = async (d) => { made.push(d); return { _id: `p${made.length}` }; };
  try {
    const r = res(); await C.submitPurchaseInvoice({ ...admin, params: { id: 'i1' }, body: {} }, r);
    assert.equal(r.code, 200); assert.equal(made.length, 2);
    assert.equal(made[0].variants.length, 5); assert.deepEqual(made[0].variants[2], { size: '3Y', colour: 'Peach', sku: '', stock: 2 });
    assert.equal(made[0].stock, 0); assert.equal(made[0].status, 'draft');
    assert.equal(made[1].stock, 6); assert.equal('variants' in made[1], false);
  } finally { PI.findById = f; Product.findOne = pf; Product.create = pc; }
});

test('schema: items accept variants; legacy items validate with no variants field', () => {
  const ok = new PI({ vendor: { name: 'V' }, invoiceNumber: 'I', invoiceDate: new Date(), taxType: 'intra', items: [{ description: 'x', taxableValue: 1, variants: [{ size: '1Y', colour: 'Red', qty: 2 }] }, { description: 'y', taxableValue: 1 }] });
  assert.equal(ok.validateSync()?.errors && Object.keys(ok.validateSync().errors).filter((k) => k.includes('variants')).length, 0 || undefined);
  assert.equal(ok.items[0].variants[0].size, '1Y'); assert.equal(ok.items[1].variants, undefined);
});
