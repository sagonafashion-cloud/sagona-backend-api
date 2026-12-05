// jsdom + esbuild. Needs: npm i jsdom esbuild in a scratch dir; run with NODE_PATH or from that dir.
import { JSDOM } from 'jsdom';
import { build } from 'esbuild';
import fs from 'fs';
const FRONT = process.env.FRONTEND_DIR || new URL('../../../frontend', import.meta.url).pathname;
const results = []; const t = (n, ok) => results.push((ok ? 'PASS ' : 'FAIL ') + n);
const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));

/* ───────── admin builder ───────── */
{
  const dom = new JSDOM('<div id="root"></div>', { url: 'https://sagona.in/admin.html' });
  const w = dom.window; globalThis.window = w; globalThis.document = w.document;
  w.confirm = () => true;
  const { createVariantBuilder, buildRows } = await import(`${FRONT}/nc_assets/js/admin-variants.js?x=${Date.now()}`);
  const root = w.document.getElementById('root'); const changes = [];
  const b = createVariantBuilder(root, { category: 'kids', variants: [], onChange: (c) => changes.push(c) });
  const sizeLabels = [...root.querySelectorAll('.vb-size')].map((e) => e.dataset.size);
  t('kids presets run from NB to 16Y', sizeLabels[0] === 'NB' && sizeLabels.includes('0-3M') && sizeLabels.includes('1Y') && sizeLabels.includes('16Y') && !sizeLabels.includes('XL'));
  t('starts disabled, sends nothing, not dirty', b.getVariants().length === 0 && !b.isEnabled() && !b.isDirty());
  const en = root.querySelector('#vb-enable'); en.checked = true; en.dispatchEvent(new w.Event('change'));
  t('enabling shows the body', root.querySelector('#vb-body').style.display !== 'none' && b.isEnabled());
  t('validate: needs a size', /at least one size/.test(b.validate()));
  root.querySelector('.vb-size[data-size="1Y"]').click();
  const ci = () => root.querySelector('#vb-colour-input');
  ci().value = 'Red, Blue,green , RED'; root.querySelector('#vb-colour-add').click();
  ci().value = 'Yellow'; ci().dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
  ci().value = 'Peach'; root.querySelector('#vb-colour-add').click();
  t('1 size × 5 colours = 5 rows, duplicate colour (case-insens) ignored', root.querySelectorAll('tr[data-i]').length === 5 && b.getVariants().map((v) => v.colour).join() === 'Red,Blue,green,Yellow,Peach');
  root.querySelector('#vb-bulk').value = '4'; root.querySelector('#vb-bulk-apply').click();
  t('bulk stock applies to all rows; total shown', b.getVariants().every((v) => v.stock === 4 && v.size === '1Y') && b.totalStock() === 20 && /total stock <strong>20/.test(root.querySelector('#vb-total').innerHTML));
  const st = root.querySelectorAll('.vb-stock')[1]; st.value = '9'; st.dispatchEvent(new w.Event('input'));
  t('per-row stock edit sticks', b.getVariants()[1].stock === 9 && b.totalStock() === 25);
  root.querySelector('.vb-size[data-size="2Y"]').click();
  t('adding a size keeps already-typed stock and adds rows', root.querySelectorAll('tr[data-i]').length === 10 && b.getVariants().find((v) => v.size === '1Y' && v.colour === 'Blue').stock === 9);
  root.querySelector('.vb-colour[data-colour="Blue"]').click();
  t('removing a colour removes its rows', b.getVariants().every((v) => v.colour !== 'Blue') && root.querySelectorAll('tr[data-i]').length === 8);
  root.querySelector('#vb-size-custom').value = '2-3Y'; root.querySelector('#vb-size-add').click();
  t('custom size supported', b.getVariants().some((v) => v.size === '2-3Y'));
  t('dirty + valid', b.isDirty() && b.validate() === null);
  b.setCategory('women'); const wl = [...root.querySelectorAll('.vb-size')].map((e) => e.dataset.size);
  t('women category shows adult sizes; selections survive category change', wl.includes('XL') && wl.includes('Free Size') && !wl.includes('5Y') && b.getVariants().some((v) => v.size === '1Y'));
  t('onChange reports enabled+total', changes.at(-1).enabled === true && changes.at(-1).total > 0);

  // edit mode: existing variants load, untouched => not dirty; legacy size shown
  const ex = [{ size: 'M', colour: 'Navy', stock: 3, sku: 'A' }, { size: 'L', colour: 'Navy', stock: 0 }, { size: 'weird', colour: '', stock: 1 }];
  root.innerHTML = '';
  const e = createVariantBuilder(root, { category: 'men', variants: ex });
  t('edit: loads existing, enabled, untouched ⇒ not dirty (nothing sent)', e.isEnabled() && !e.isDirty() && e.getVariants().length === 3);
  t('edit: legacy/odd size kept & shown as custom chip', [...root.querySelectorAll('.vb-size')].some((x) => x.dataset.size === 'weird'));
  const s0 = root.querySelectorAll('.vb-stock')[0]; s0.value = '7'; s0.dispatchEvent(new w.Event('input'));
  t('edit: change ⇒ dirty, sku preserved', e.isDirty() && e.getVariants().find((v) => v.size === 'M').sku === 'A');
  // untick clears
  const en2 = root.querySelector('#vb-enable'); en2.checked = false; en2.dispatchEvent(new w.Event('change'));
  t('untick (confirmed) ⇒ [] and dirty', e.getVariants().length === 0 && e.isDirty());
  // XSS
  root.innerHTML = ''; const x = createVariantBuilder(root, { variants: [{ size: '<img src=x onerror=alert(1)>', colour: '"><b>', stock: 1 }] });
  t('XSS: no injected elements', !root.querySelector('img') && !root.querySelector('b'));
  t('buildRows pure', buildRows(['S'], [], new Map()).length === 1);
}

/* ───────── PDP ───────── */
const out = '/tmp/uitest/pdp.bundle.js';
await build({ entryPoints: [`${FRONT}/nc_assets/js/product.js`], bundle: true, format: 'iife', outfile: out, write: true, logLevel: 'silent' });
const bundle = fs.readFileSync(out, 'utf8');
async function pdp(product) {
  const dom = new JSDOM('<div id="product-view"></div><div id="cart-drawer"></div>', { url: 'https://sagona.in/product.html?id=p1', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window; w.alert = () => {};
  w.fetch = async () => ({ ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ success: true, data: product }), text: async () => JSON.stringify({ data: product }) });
  w.eval(bundle); await tick(150);
  return w;
}
const base = { _id: 'p1', name: 'Kids Kurta', price: 499, status: 'active', images: ['https://x/y.jpg'], category: 'kids' };
const cart = (w) => JSON.parse(w.localStorage.getItem(Object.keys(w.localStorage).find((k) => /cart/i.test(k)) || 'cart') || '[]');
{
  let w = await pdp({ ...base, variants: [
    { size: '1Y', colour: 'Red', stock: 2 }, { size: '1Y', colour: 'Blue', stock: 0 }, { size: '1Y', colour: 'Peach', stock: 5 },
    { size: '2Y', colour: 'Red', stock: 0 }, { size: '2Y', colour: 'Blue', stock: 3 }] });
  const d = w.document; const cb = () => [...d.querySelectorAll('.colour-btn')];
  t('PDP shows 3 colours', cb().map((b) => b.dataset.colour).join() === 'Red,Blue,Peach');
  t('colour out of stock in selected size is disabled (Blue @1Y)', cb().find((b) => b.dataset.colour === 'Blue').disabled && !cb().find((b) => b.dataset.colour === 'Red').disabled);
  t('first available colour preselected', d.querySelector('.colour-btn.active')?.dataset.colour === 'Red');
  d.querySelector('.size-btn[data-size="2Y"]').click();
  t('switching size re-evaluates colours; unavailable selection moves to an available one', d.querySelector('.colour-btn.active')?.dataset.colour === 'Blue' && cb().find((b) => b.dataset.colour === 'Red').disabled);
  d.querySelector('.size-btn[data-size="1Y"]').click(); cb().find((b) => b.dataset.colour === 'Peach').click();
  d.getElementById('add-btn').click();
  const c = cart(w);
  t('add to bag carries size + colour + key', c.length === 1 && c[0].size === '1Y' && c[0].colour === 'Peach' && c[0].key === 'p1_1Y_Peach');
}
{
  const w = await pdp({ ...base, variants: [{ size: '1Y', colour: 'Red', stock: 0 }, { size: '1Y', colour: 'Blue', stock: 0 }] });
  t('all variants sold out ⇒ Sold Out button', w.document.getElementById('add-btn').disabled);
}
{ // legacy: sizes, no colours ⇒ exactly the old UI
  const w = await pdp({ ...base, variants: [{ size: 'S', colour: '', stock: 2 }, { size: 'M', stock: 1 }] });
  const d = w.document; t('legacy no-colour product: no colour selector', !d.querySelector('.colour-options'));
  d.getElementById('add-btn').click(); const c = cart(w);
  t('legacy add to bag unchanged (size only, colour null)', c.length === 1 && c[0].size === 'S' && !c[0].colour && c[0].key === 'p1_S_');
}
{ // no variants at all
  const w = await pdp({ ...base, stock: 3 });
  t('plain product: no size/colour UI, adds to bag', !w.document.querySelector('.size-options') && (w.document.getElementById('add-btn').click(), cart(w).length === 1));
}
console.log(results.join('\n')); console.log(results.filter((r) => r.startsWith('FAIL')).length ? 'FAILED' : 'ALL PASS');
process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0);
