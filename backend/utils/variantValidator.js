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
