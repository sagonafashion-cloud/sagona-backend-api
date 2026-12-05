# Product sizes & colours (admin + storefront)

## What changed
- **Admin > Products > Add / Edit**: new "Sizes & Colours" section. Tick *This product comes in sizes / colours*, tap sizes, add colours, set stock per size × colour (bulk "set all" available) and optional SKU per row.
  - Kids sizes: NB, 0-3M … 18-24M, 1Y … 16Y. Women/Men: XS–4XL, Free Size. Accessories: S/M/L/Free Size. Custom sizes allowed. "Show all sizes" link shows every preset.
  - Example: *Kids kurta, size 1Y, 5 colours* = tick 1Y, add Red, Blue, Green, Yellow, Peach, set stock → 5 rows.
  - With sizes on, the single **Stock** box is disabled (stock is per row). Untick to go back to a single stock number.
- **Age Group** gains `14–16 Years`.
- **Product page**: a "Select Colour" row appears only when the product has colours. A colour is disabled when the chosen size is out of stock in it. Products without colours look and behave exactly as before.
- **Backend**: `variants` sent from admin is validated (size required, whole-number stock 0–100000, no duplicate size+colour, max 300 rows). Requests without `variants` are untouched. Order totals now return the stored (canonical) colour spelling so stock decrement always matches.

## Safety properties
- Editing a product **never resends variants unless you changed them**, so live stock is not overwritten by an unrelated edit.
- If `admin-variants.js` fails to load, the product forms work as before (builder hidden, no variants sent).
- No DB migration. Existing products and orders are unaffected.

## Tests
`node --test backend/tests/variants/variants.test.mjs` (backend, 8) and, from a dir with `jsdom` + `esbuild` installed, `FRONTEND_DIR=<repo>/frontend node variants_ui.uitest.mjs` and `admin_product_variants.uitest.mjs`.
