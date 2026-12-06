import test from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET = 'j'.repeat(40);

const { normaliseVariants, MAX_VARIANTS } = await import('../../utils/variantValidator.js');
const { default: Product } = await import('../../models/Product.js');
const C = await import('../../controllers/productController.js');
const { computeOrderTotals } = await import('../../utils/orderCalculator.js');

const res = () => { const r = { code: 200, body: null }; r.status = (c) => { r.code = c; return r; }; r.json = (b) => { r.body = b; return r; }; return r; };
const admin = { adminUser: { role: 'admin', _id: 'a1', email: 'a@x.in' }, ip: '1.1.1.1', headers: {} };

test('kids kurta, 1 year, 5 colours → 5 clean rows', () => {
  const r = normaliseVariants(['Red','Blue','Green','Yellow','Peach'].map((c) => ({ size: ' 1Y ', colour: c, stock: '3' })));
  assert.equal(r.ok, true);
  assert.equal(r.variants.length, 5);
  assert.deepEqual(r.variants[0], { size: '1Y', colour: 'Red', sku: '', stock: 3 });
});
test('rejects: non-array, empty size, negative/fractional/huge stock, duplicates (case-insens), too many, long fields', () => {
  assert.equal(normaliseVariants('x').ok, false);
  assert.equal(normaliseVariants([{ size: '', colour: 'Red', stock: 1 }]).ok, false);
  assert.equal(normaliseVariants([{ size: 'M', stock: -1 }]).ok, false);
  assert.equal(normaliseVariants([{ size: 'M', stock: 1.5 }]).ok, false);
  assert.equal(normaliseVariants([{ size: 'M', stock: 1e9 }]).ok, false);
  assert.equal(normaliseVariants([{ size: 'M', colour: 'Red', stock: 1 }, { size: 'm', colour: ' RED ', stock: 2 }]).ok, false);
  assert.equal(normaliseVariants(Array.from({ length: MAX_VARIANTS + 1 }, (_, i) => ({ size: `S${i}`, stock: 1 }))).ok, false);
  assert.equal(normaliseVariants([{ size: 'x'.repeat(31), stock: 1 }]).ok, false);
  assert.equal(normaliseVariants([null]).ok, false);
});
test('same size in different colours is allowed; blank stock → 0; colour optional', () => {
  const r = normaliseVariants([{ size: 'M', colour: 'Red' }, { size: 'M', colour: 'Blue', stock: '' }, { size: 'L' }]);
  assert.equal(r.ok, true); assert.deepEqual(r.variants.map((v) => v.stock), [0, 0, 0]);
});
test('empty list is valid (clears variants)', () => assert.deepEqual(normaliseVariants([]), { ok: true, variants: [] }));

test('create: persists normalised variants; omitted variants → [] (legacy behaviour)', async () => {
  const seen = [];
  const orig = Product.create; Product.create = async (d) => { seen.push(d); return { _id: 'p1', ...d }; };
  try {
    let r = res();
    await C.adminCreateProduct({ ...admin, body: { name: 'Kurta', price: 499, category: 'kids', variants: [{ size: '1Y', colour: ' Red ', stock: '2' }] } }, r);
    assert.equal(r.code, 201); assert.deepEqual(seen[0].variants, [{ size: '1Y', colour: 'Red', sku: '', stock: 2 }]);
    r = res(); await C.adminCreateProduct({ ...admin, body: { name: 'Plain', price: 100 } }, r);
    assert.equal(r.code, 201); assert.deepEqual(seen[1].variants, []);
    r = res(); await C.adminCreateProduct({ ...admin, body: { name: 'Bad', price: 100, variants: [{ size: '', stock: 1 }] } }, r);
    assert.equal(r.code, 400); assert.equal(seen.length, 2, 'nothing written on invalid input');
  } finally { Product.create = orig; }
});

test('update: invalid variants → 400 before any DB access; absent variants → not in $set; valid → normalised', async () => {
  const f = Product.findById, u = Product.findByIdAndUpdate; const updates = []; let touched = 0;
  Product.findById = () => { touched++; return { select: async () => ({ _id: 'p1', status: 'active' }) }; };
  Product.findByIdAndUpdate = async (id, upd) => { updates.push(upd); return { _id: id }; };
  try {
    let r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { variants: [{ size: 'M', colour: 'R', stock: -2 }] } }, r);
    assert.equal(r.code, 400); assert.equal(touched, 0); assert.equal(updates.length, 0);
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { name: 'New name' } }, r);
    assert.equal(r.code, 200); assert.equal('variants' in updates[0], false);
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { variants: [{ size: '2Y', colour: 'Peach', stock: 4 }] } }, r);
    assert.equal(r.code, 200); assert.deepEqual(updates[1].variants, [{ size: '2Y', colour: 'Peach', sku: '', stock: 4 }]);
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { variants: [] } }, r);
    assert.deepEqual(updates[2].variants, []);
  } finally { Product.findById = f; Product.findByIdAndUpdate = u; }
});

test('model: new kids age group 14-16 accepted; unknown still rejected; variant schema keeps colour/size/stock', () => {
  assert.equal(new Product({ name: 'a', price: 1, ageGroup: '14-16' }).validateSync()?.errors?.ageGroup, undefined);
  assert.ok(new Product({ name: 'a', price: 1, ageGroup: '99' }).validateSync().errors.ageGroup);
  const p = new Product({ name: 'a', price: 1, variants: [{ size: '16Y', colour: 'Red', stock: 2 }] });
  assert.equal(p.variants[0].size, '16Y'); assert.equal(p.validateSync()?.errors?.['variants.0.stock'], undefined);
});

test('order calculator: matches colour case-insensitively and returns the canonical stored colour (so stock decrement matches)', async () => {
  const f = Product.findOne;
  Product.findOne = async () => ({ _id: 'p1', name: 'Kurta', price: 500, gstSlab: 5, sku: 'K', variants: [{ size: '1Y', colour: 'Peach', stock: 3 }, { size: '1Y', colour: 'Red', stock: 0 }] });
  try {
    const out = await computeOrderTotals([{ productId: 'p1', size: '1Y', colour: 'peach', qty: 2 }], { state: 'Maharashtra' });
    assert.equal(out.items?.[0]?.colour ?? out.enrichedItems?.[0]?.colour, 'Peach');
    await assert.rejects(() => computeOrderTotals([{ productId: 'p1', size: '1Y', colour: 'red', qty: 1 }], { state: 'Maharashtra' }), /unavailable/);
    await assert.rejects(() => computeOrderTotals([{ productId: 'p1', size: '2Y', colour: 'peach', qty: 1 }], { state: 'Maharashtra' }), /unavailable/);
    await assert.rejects(() => computeOrderTotals([{ productId: 'p1', size: '1Y', colour: 'peach', qty: 4 }], { state: 'Maharashtra' }), /unavailable/);
  } finally { Product.findOne = f; }
});

test('activation gate (invoice-linked draft): age group optional once sizes exist; still required without sizes', async () => {
  const f = Product.findById, u = Product.findByIdAndUpdate; const updates = [];
  const draft = (extra = {}) => ({ _id: 'p1', purchaseInvoiceId: 'inv', vendorDescription: 'raw', name: 'Kids Kurta', description: 'd', images: ['i'], category: 'kids', ageGroup: '', status: 'draft', variants: [], ...extra });
  let stored = draft();
  Product.findById = () => ({ select: async () => stored });
  Product.findByIdAndUpdate = async (id, upd) => { updates.push(upd); return { _id: id }; };
  try {
    // no age group, no sizes → blocked (unchanged behaviour)
    let r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { status: 'active' } }, r);
    assert.equal(r.code, 400); assert.match(r.body.message, /age group/);
    // sizes arrive in the same save → allowed
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { status: 'active', variants: [{ size: '1', colour: 'Sky Blue', stock: 1 }] } }, r);
    assert.equal(r.code, 200); assert.equal(updates.at(-1).status, 'active');
    // sizes already stored → allowed
    stored = draft({ variants: [{ size: '2', colour: 'Sky Blue', stock: 1 }] });
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { status: 'active' } }, r);
    assert.equal(r.code, 200);
    // sizes being CLEARED in the same save and no age group → blocked again
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { status: 'active', variants: [] } }, r);
    assert.equal(r.code, 400);
    // other missing items still block even with sizes
    stored = draft({ category: '', variants: [{ size: '2', colour: '', stock: 1 }] });
    r = res(); await C.adminUpdateProduct({ ...admin, params: { id: 'p1' }, body: { status: 'active' } }, r);
    assert.equal(r.code, 400); assert.match(r.body.message, /category/); assert.doesNotMatch(r.body.message, /age group/);
  } finally { Product.findById = f; Product.findByIdAndUpdate = u; }
});
