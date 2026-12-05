/**
 * Validation/normalisation for Product.variants submitted from the admin panel.
 *
 * Additive: only runs when an admin create/update request actually carries a
 * `variants` field. Requests without it behave exactly as before.
 */
export const MAX_VARIANTS = 300;
const MAX_STOCK = 100000;

const clean = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

/**
 * @returns {{ ok: true, variants: Array } | { ok: false, message: string }}
 */
export function normaliseVariants(input) {
  if (!Array.isArray(input)) return { ok: false, message: 'variants must be a list' };
  if (input.length > MAX_VARIANTS) {
    return { ok: false, message: `Too many size/colour combinations (max ${MAX_VARIANTS})` };
  }

  const seen = new Set();
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const row = input[i];
    if (!row || typeof row !== 'object' || Array.isArray(row)) {
      return { ok: false, message: `Variant ${i + 1} is invalid` };
    }
    const size   = clean(row.size);
    const colour = clean(row.colour);
    const sku    = clean(row.sku);
    if (!size) return { ok: false, message: `Variant ${i + 1}: size is required` };
    if (size.length > 30)   return { ok: false, message: `Variant ${i + 1}: size is too long` };
    if (colour.length > 40) return { ok: false, message: `Variant ${i + 1}: colour is too long` };
    if (sku.length > 60)    return { ok: false, message: `Variant ${i + 1}: SKU is too long` };

    const rawStock = row.stock === undefined || row.stock === null || row.stock === '' ? 0 : Number(row.stock);
    if (!Number.isInteger(rawStock) || rawStock < 0 || rawStock > MAX_STOCK) {
      return { ok: false, message: `Variant ${i + 1} (${size}${colour ? ' / ' + colour : ''}): stock must be a whole number from 0 to ${MAX_STOCK}` };
    }

    const key = `${size.toLowerCase()}|${colour.toLowerCase()}`;
    if (seen.has(key)) {
      return { ok: false, message: `Duplicate combination: ${size}${colour ? ' / ' + colour : ''}` };
    }
    seen.add(key);
    out.push({ size, colour, sku, stock: rawStock });
  }
  return { ok: true, variants: out };
}

/**
 * Purchase-invoice line breakdown: [{ size, colour?, qty }] — how many units of each
 * size/colour were received on ONE invoice line. Optional; absent = old behaviour.
 * @returns {{ ok: true, variants: Array<{size,colour,qty}> } | { ok: false, message: string }}
 */
export function normalisePurchaseVariants(input) {
  if (!Array.isArray(input)) return { ok: false, message: 'sizes/colours must be a list' };
  if (input.length > 100) return { ok: false, message: 'Too many size/colour rows on one line (max 100)' };
  const seen = new Set();
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const r = input[i];
    if (!r || typeof r !== 'object' || Array.isArray(r)) return { ok: false, message: `Size/colour row ${i + 1} is invalid` };
    const size = clean(r.size);
    const colour = clean(r.colour);
    if (!size) return { ok: false, message: `Size/colour row ${i + 1}: size is required` };
    if (size.length > 30 || colour.length > 40) return { ok: false, message: `Size/colour row ${i + 1}: value too long` };
    const qty = r.qty === undefined || r.qty === null || r.qty === '' ? 0 : Number(r.qty);
    if (!Number.isInteger(qty) || qty < 0 || qty > MAX_STOCK) {
      return { ok: false, message: `Size ${size}${colour ? ' / ' + colour : ''}: quantity must be a whole number` };
    }
    const key = `${size.toLowerCase()}|${colour.toLowerCase()}`;
    if (seen.has(key)) return { ok: false, message: `Duplicate size/colour on one line: ${size}${colour ? ' / ' + colour : ''}` };
    seen.add(key);
    out.push({ size, colour, qty });
  }
  return { ok: true, variants: out };
}

/** First error message across all lines of a submitted invoice, or null. */
export function firstLineVariantError(items) {
  for (const it of items || []) {
    if (it && it.variants !== undefined) {
      const v = normalisePurchaseVariants(it.variants);
      if (!v.ok) return `${it.description || 'Line item'}: ${v.message}`;
    }
  }
  return null;
}
