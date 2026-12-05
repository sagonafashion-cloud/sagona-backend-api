/* ════════════════════════════════════════════════════════════════
   Admin "Sizes & Colours" builder for the Add / Edit Product modals.
   Loaded lazily by admin.js — if this file is missing, the product
   forms keep working exactly as before (no variants are sent).
════════════════════════════════════════════════════════════════ */

const BABY  = ['NB', '0-3M', '3-6M', '6-9M', '9-12M', '12-18M', '18-24M'];
const KIDS  = Array.from({ length: 16 }, (_, i) => `${i + 1}Y`);          // 1Y … 16Y
const ADULT = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL'];
const FREE  = ['Free Size'];

export const SIZE_GROUPS = {
  kids:        [['Newborn & baby', BABY], ['Kids (years)', KIDS]],
  women:       [['Adult', ADULT], ['Other', FREE]],
  men:         [['Adult', ADULT], ['Other', FREE]],
  accessories: [['Accessories', ['S', 'M', 'L', ...FREE]]]
};
const ALL_GROUPS = [['Newborn & baby', BABY], ['Kids (years)', KIDS], ['Adult', ADULT], ['Other', FREE]];
const PRESET_ORDER = [...BABY, ...KIDS, ...ADULT, ...FREE];

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');
const lc = (v) => String(v ?? '').toLowerCase();

const chipCss = 'display:inline-block;margin:0 6px 6px 0;padding:5px 11px;border:1px solid #bbb;border-radius:14px;font-size:12px;cursor:pointer;background:#fff;color:#222;user-select:none';
const chipOn  = 'background:#1a1a1a;color:#fff;border-color:#1a1a1a';

/**
 * Pure: build the size × colour rows from selections + previously entered values.
 */
export function buildRows(sizes, colours, existing = new Map()) {
  const cols = colours.length ? colours : [''];
  const rows = [];
  for (const size of sizes) {
    for (const colour of cols) {
      const prev = existing.get(`${lc(size)}|${lc(colour)}`) || {};
      rows.push({ size, colour, stock: Number.isFinite(Number(prev.stock)) ? Number(prev.stock) : 0, sku: prev.sku || '' });
    }
  }
  return rows;
}

const sortSizes = (arr) => [...arr].sort((a, b) => {
  const ia = PRESET_ORDER.indexOf(a), ib = PRESET_ORDER.indexOf(b);
  if (ia === -1 && ib === -1) return 0;       // custom sizes keep insertion order
  if (ia === -1) return 1;
  if (ib === -1) return -1;
  return ia - ib;
});

/**
 * @param {HTMLElement} root       container to render into
 * @param {{category?:string, variants?:Array, onChange?:Function}} opts
 */
export function createVariantBuilder(root, { category = '', variants = [], onChange } = {}) {
  let cat = category || '';
  let showAll = false;
  let enabled = Array.isArray(variants) && variants.length > 0;
  let sizes = [];
  let colours = [];
  const values = new Map();   // "size|colour" -> { stock, sku }

  const addUnique = (list, v) => {
    const c = clean(v);
    if (c && !list.some((x) => lc(x) === lc(c))) list.push(c);
  };
  (variants || []).forEach((v) => {
    addUnique(sizes, v.size);
    if (clean(v.colour)) addUnique(colours, v.colour);
    values.set(`${lc(clean(v.size))}|${lc(clean(v.colour))}`, { stock: Number(v.stock) || 0, sku: v.sku || '' });
  });
  sizes = sortSizes(sizes);

  const currentRows = () => buildRows(sizes, colours, values);
  const toPayload = () => (enabled ? currentRows().map((r) => ({ size: r.size, colour: r.colour, stock: r.stock, sku: r.sku })) : []);
  const initial = JSON.stringify(toPayload());

  const total = () => currentRows().reduce((n, r) => n + (Number(r.stock) || 0), 0);
  const notify = () => onChange?.({ enabled, total: total() });

  function groupsForCategory() {
    if (showAll || !SIZE_GROUPS[cat]) return ALL_GROUPS;
    return SIZE_GROUPS[cat];
  }

  function render() {
    const groups = groupsForCategory();
    const presetSet = new Set(groups.flatMap(([, list]) => list));
    // selected sizes that aren't in the visible presets (custom / legacy) stay visible
    const extras = sizes.filter((s) => !presetSet.has(s));
    const chip = (s) => `<span class="vb-size" data-size="${esc(s)}" style="${chipCss};${sizes.includes(s) ? chipOn : ''}">${esc(s)}</span>`;
    const rows = currentRows();

    root.innerHTML = `
      <div style="border:1px solid #ddd;padding:12px;margin:10px 0;border-radius:4px;background:#fafafa">
        <label style="display:flex;gap:8px;align-items:center;margin:0;font-size:13px;letter-spacing:0;cursor:pointer">
          <input type="checkbox" id="vb-enable" ${enabled ? 'checked' : ''}>
          <strong>This product comes in sizes / colours</strong>
        </label>
        <div id="vb-body" style="${enabled ? '' : 'display:none'};margin-top:12px">
          <div style="font-size:12px;font-weight:600;margin-bottom:6px">Sizes
            <span style="font-weight:400;opacity:.65"> — tap to select${cat ? ` (showing ${showAll ? 'all' : esc(cat)} sizes)` : ''}</span>
            <a href="#" id="vb-showall" style="font-weight:400;margin-left:8px;font-size:11px">${showAll ? 'show category sizes' : 'show all sizes'}</a>
          </div>
          ${groups.map(([label, list]) => `
            <div style="font-size:11px;opacity:.6;margin:4px 0 3px">${esc(label)}</div>
            <div>${list.map(chip).join('')}</div>`).join('')}
          ${extras.length ? `<div style="font-size:11px;opacity:.6;margin:4px 0 3px">Custom</div><div>${extras.map(chip).join('')}</div>` : ''}
          <div style="display:flex;gap:6px;margin:6px 0 14px;align-items:center">
            <input id="vb-size-custom" type="text" maxlength="30" placeholder="Custom size, e.g. 2-3Y" style="max-width:200px">
            <button type="button" class="btn ghost" id="vb-size-add" style="padding:5px 10px;font-size:11px">Add size</button>
            <button type="button" class="btn ghost" id="vb-size-clear" style="padding:5px 10px;font-size:11px">Clear sizes</button>
          </div>

          <div style="font-size:12px;font-weight:600;margin-bottom:6px">Colours <span style="font-weight:400;opacity:.65">— optional; add as many as you need</span></div>
          <div>${colours.map((c) => `<span class="vb-colour" data-colour="${esc(c)}" style="${chipCss};${chipOn}">${esc(c)} &times;</span>`).join('')}</div>
          <div style="display:flex;gap:6px;margin:4px 0 14px;align-items:center">
            <input id="vb-colour-input" type="text" maxlength="200" placeholder="Type a colour and press Enter (e.g. Red, Peach)" style="max-width:300px">
            <button type="button" class="btn ghost" id="vb-colour-add" style="padding:5px 10px;font-size:11px">Add colour</button>
          </div>

          ${rows.length ? `
          <div style="display:flex;gap:6px;align-items:center;margin-bottom:6px;font-size:12px">
            <span>Set stock for every row:</span>
            <input id="vb-bulk" type="number" min="0" step="1" style="width:80px">
            <button type="button" class="btn ghost" id="vb-bulk-apply" style="padding:5px 10px;font-size:11px">Apply</button>
          </div>
          <div style="max-height:260px;overflow:auto;border:1px solid #e3e3e3;background:#fff">
            <table style="width:100%;border-collapse:collapse;font-size:12px">
              <thead><tr style="text-align:left;background:#f1f1ee"><th style="padding:6px 8px">Size</th><th style="padding:6px 8px">Colour</th><th style="padding:6px 8px">Stock</th><th style="padding:6px 8px">SKU (optional)</th></tr></thead>
              <tbody>${rows.map((r, i) => `
                <tr data-i="${i}" style="border-top:1px solid #eee">
                  <td style="padding:4px 8px">${esc(r.size)}</td>
                  <td style="padding:4px 8px">${esc(r.colour) || '—'}</td>
                  <td style="padding:4px 8px"><input class="vb-stock" type="number" min="0" step="1" value="${r.stock}" style="width:80px"></td>
                  <td style="padding:4px 8px"><input class="vb-sku" type="text" maxlength="60" value="${esc(r.sku)}" style="width:140px"></td>
                </tr>`).join('')}</tbody>
            </table>
          </div>
          <div id="vb-total" style="font-size:12px;margin-top:6px"><strong>${rows.length}</strong> combination${rows.length === 1 ? '' : 's'} · total stock <strong>${total()}</strong></div>`
          : `<div style="font-size:12px;opacity:.65">Select at least one size to set stock.</div>`}
        </div>
      </div>`;
    bind();
    notify();
  }

  function setRowValue(i, patch) {
    const r = currentRows()[i];
    if (!r) return;
    const key = `${lc(r.size)}|${lc(r.colour)}`;
    values.set(key, { ...(values.get(key) || { stock: 0, sku: '' }), ...patch });
  }

  function addColours(text) {
    String(text).split(',').forEach((c) => addUnique(colours, c));
  }
  function addSize(text) {
    const before = sizes.length;
    addUnique(sizes, text);
    if (sizes.length !== before) sizes = sortSizes(sizes);
  }

  function bind() {
    root.querySelector('#vb-enable').addEventListener('change', (e) => {
      if (!e.target.checked && enabled && currentRows().length &&
          typeof window.confirm === 'function' &&
          !window.confirm('Remove all sizes/colours from this product? Stock will return to the single Stock field.')) {
        e.target.checked = true;
        return;
      }
      enabled = e.target.checked;
      render();
    });
    root.querySelector('#vb-showall')?.addEventListener('click', (e) => { e.preventDefault(); showAll = !showAll; render(); });
    root.querySelectorAll('.vb-size').forEach((el) => el.addEventListener('click', () => {
      const s = el.dataset.size;
      sizes = sizes.includes(s) ? sizes.filter((x) => x !== s) : sortSizes([...sizes, s]);
      render();
    }));
    const addCustomSize = () => {
      const inp = root.querySelector('#vb-size-custom');
      if (clean(inp.value)) { addSize(inp.value); render(); }
    };
    root.querySelector('#vb-size-add').addEventListener('click', addCustomSize);
    root.querySelector('#vb-size-custom').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addCustomSize(); } });
    root.querySelector('#vb-size-clear').addEventListener('click', () => { sizes = []; render(); });

    const addColour = () => {
      const inp = root.querySelector('#vb-colour-input');
      if (clean(inp.value)) { addColours(inp.value); render(); root.querySelector('#vb-colour-input')?.focus(); }
    };
    root.querySelector('#vb-colour-add').addEventListener('click', addColour);
    root.querySelector('#vb-colour-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addColour(); }
    });
    root.querySelectorAll('.vb-colour').forEach((el) => el.addEventListener('click', () => {
      colours = colours.filter((c) => c !== el.dataset.colour);
      render();
    }));

    root.querySelectorAll('tr[data-i]').forEach((tr) => {
      const i = Number(tr.dataset.i);
      tr.querySelector('.vb-stock').addEventListener('input', (e) => {
        const n = Number(e.target.value);
        setRowValue(i, { stock: Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0 });
        const t = root.querySelector('#vb-total');
        if (t) t.innerHTML = `<strong>${currentRows().length}</strong> combination${currentRows().length === 1 ? '' : 's'} · total stock <strong>${total()}</strong>`;
        notify();
      });
      tr.querySelector('.vb-sku').addEventListener('input', (e) => setRowValue(i, { sku: e.target.value }));
    });
    root.querySelector('#vb-bulk-apply')?.addEventListener('click', () => {
      const n = Number(root.querySelector('#vb-bulk').value);
      if (!Number.isFinite(n) || n < 0) return;
      currentRows().forEach((_, i) => setRowValue(i, { stock: Math.floor(n) }));
      render();
    });
  }

  render();

  return {
    /** Rows to send to the API ([] when the toggle is off). */
    getVariants: toPayload,
    /** True only if the admin actually changed something (so untouched edits send nothing). */
    isDirty: () => JSON.stringify(toPayload()) !== initial,
    isEnabled: () => enabled,
    /** Returns an error message, or null when OK. */
    validate() {
      if (!enabled) return null;
      if (!sizes.length) return 'Select at least one size, or untick "This product comes in sizes / colours".';
      for (const r of currentRows()) {
        if (!Number.isInteger(Number(r.stock)) || Number(r.stock) < 0) return `Stock for ${r.size}${r.colour ? ' / ' + r.colour : ''} must be a whole number.`;
      }
      return null;
    },
    setCategory(c) { cat = c || ''; showAll = false; render(); },
    totalStock: total
  };
}
