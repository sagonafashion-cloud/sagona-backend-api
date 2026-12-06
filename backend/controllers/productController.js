import Product from '../models/Product.js';
import { logAdminActivity } from '../utils/activityLogger.js';
import { normaliseVariants } from '../utils/variantValidator.js';

export const escapeRegex = (value = '') => String(value).slice(0, 100).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/* ── helpers ── */
const buildListQuery = (query) => {
  const filter = {};

  if (query.status)      filter.status = query.status;
  else                   filter.status = 'active'; // public default

  if (query.category)    filter.category = query.category;
  if (query.subcategory) filter.subcategory = query.subcategory;
  if (query.gender)      filter.gender = query.gender;
  if (query.ageGroup)    filter.ageGroup = query.ageGroup;
  if (query.featured)    filter.featured = query.featured === 'true';

  if (query.tags) {
    const tags = Array.isArray(query.tags) ? query.tags : query.tags.split(',');
    filter.tags = { $in: tags };
  }

  if (query.minPrice || query.maxPrice) {
    filter.price = {};
    if (query.minPrice) filter.price.$gte = Number(query.minPrice);
    if (query.maxPrice) filter.price.$lte = Number(query.maxPrice);
  }

  if (query.colour) filter['variants.colour'] = { $regex: escapeRegex(query.colour), $options: 'i' };
  if (query.size)   filter['variants.size']   = query.size;
  if (query.storeId) filter['stores.storeId'] = query.storeId;

  if (query.search) {
    filter.$or = [
      { name: { $regex: escapeRegex(query.search), $options: 'i' } },
      { description: { $regex: escapeRegex(query.search), $options: 'i' } },
      { sku: { $regex: escapeRegex(query.search), $options: 'i' } }
    ];
  }

  return filter;
};

/* ═══════════════════════════════════
   PUBLIC
═══════════════════════════════════ */

// Fields that must never appear in the PUBLIC product API: per-customer sizing
// feedback (contains user ids) and internal purchase-invoice linkage.
const PUBLIC_HIDDEN_FIELDS = '-sizingFeedback -purchaseInvoiceId -purchaseLineKey -vendorDescription -__v';

export const getProducts = async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 20);
    const skip  = (page - 1) * limit;

    // This is a public route. Admin inventory/content views use the dedicated
    // /api/admin/products routes, so query parameters must not expose drafts.
    const filter = { ...buildListQuery({ ...req.query, status: 'active' }), status: 'active' };

    const sort = req.query.sort === 'price_asc'  ? { price: 1 }
               : req.query.sort === 'price_desc' ? { price: -1 }
               : { createdAt: -1 };

    const [data, total] = await Promise.all([
      Product.find(filter).select(PUBLIC_HIDDEN_FIELDS).sort(sort).skip(skip).limit(limit).populate('stores.storeId', 'name city'),
      Product.countDocuments(filter)
    ]);

    res.json({ success: true, data, total, page, limit });
  } catch (err) {
    console.error('getProducts:', err);
    res.status(500).json({ success: false, message: 'Unable to fetch products' });
  }
};

export const getProductById = async (req, res) => {
  try {
    const product = await Product.findOne({ _id: req.params.id, status: 'active' }).select(PUBLIC_HIDDEN_FIELDS).populate('stores.storeId', 'name city state');
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: product });
  } catch {
    res.status(400).json({ success: false, message: 'Invalid product id' });
  }
};

/* ═══════════════════════════════════
   ADMIN (customer admin role — legacy)
═══════════════════════════════════ */

export const createProduct = async (req, res) => {
  try {
    const { name, price, image, description, featured } = req.body;

    if (!name || !price) {
      return res.status(400).json({ success: false, message: 'name and price required' });
    }

    const product = await Product.create({ name, price, image, description, featured: !!featured });

    logAdminActivity(req, 'product.create', {
      targetType: 'Product',
      targetId: product._id,
      details: { name: product.name, price: product.price }
    });

    res.status(201).json({ success: true, data: product });
  } catch (err) {
    console.error('createProduct:', err);
    res.status(500).json({ success: false, message: 'Unable to create product' });
  }
};

export const deleteProduct = async (req, res) => {
  try {
    const deleted = await Product.findByIdAndDelete(req.params.id);
    if (!deleted) return res.status(404).json({ success: false, message: 'Product not found' });

    logAdminActivity(req, 'product.delete', {
      targetType: 'Product',
      targetId: deleted._id,
      details: { name: deleted.name, sku: deleted.sku }
    });

    res.json({ success: true, message: 'Product deleted' });
  } catch {
    res.status(400).json({ success: false, message: 'Invalid product id' });
  }
};

/* ═══════════════════════════════════
   ADMIN PANEL (AdminUser roles)
═══════════════════════════════════ */

// Admin read paths. The public GET /api/products routes deliberately only
// ever return status:'active', so the admin Products screen (which already
// offers a status filter) could never actually show or open draft/out-of-stock/
// archived products. These mirror the public handlers but honour the status
// filter ("" = all statuses). costPrice stays select:false, so it's never
// returned here — super_admin reads it via the dedicated cost-price endpoint.
export const adminListProducts = async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 30);
    const skip  = (page - 1) * limit;

    const filter = buildListQuery({ ...req.query, status: req.query.status || 'any' });
    if (!req.query.status) delete filter.status; // no status filter → every status

    const [data, total] = await Promise.all([
      Product.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      Product.countDocuments(filter)
    ]);

    res.json({ success: true, data, total, page, limit });
  } catch (err) {
    console.error('adminListProducts:', err);
    res.status(500).json({ success: false, message: 'Unable to fetch products' });
  }
};

export const adminGetProduct = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({ success: true, data: product });
  } catch {
    res.status(400).json({ success: false, message: 'Invalid product id' });
  }
};

export const adminCreateProduct = async (req, res) => {
  try {
    const {
      name, price, mrp, image, images, description, featured,
      sku, category, subcategory, gender, ageGroup, tags,
      gstSlab, hsnCode, fabric, careInstructions, weight,
      status, publishAt, stock, variants, stores, costPrice
    } = req.body;

    if (!name || !price) {
      return res.status(400).json({ success: false, message: 'name and price required' });
    }

    // costPrice is super_admin-only — silently dropped (not errored) for any
    // other role, same as an omitted optional field. Schema also has
    // select:false on costPrice so it's never returned unless explicitly
    // requested by a super_admin-gated read.
    const isSuperAdmin = req.adminUser?.role === 'super_admin';

    // Sizes/colours: validated only when supplied (omitted → unchanged behaviour).
    let cleanVariants = variants || [];
    if (variants !== undefined && variants !== null) {
      const v = normaliseVariants(variants);
      if (!v.ok) return res.status(400).json({ success: false, message: v.message });
      cleanVariants = v.variants;
    }

    const product = await Product.create({
      name, price, mrp, image, images: images || [],
      description, featured: !!featured,
      sku, category, subcategory, gender, ageGroup, tags: tags || [],
      gstSlab, hsnCode, fabric, careInstructions, weight,
      status: status || 'active', publishAt,
      stock: stock || 0, variants: cleanVariants, stores: stores || [],
      ...(isSuperAdmin && costPrice !== undefined ? { costPrice } : {})
    });

    logAdminActivity(req, 'product.admin_create', {
      targetType: 'Product',
      targetId: product._id,
      details: { name: product.name, sku: product.sku, price: product.price }
    });

    res.status(201).json({ success: true, data: product });
  } catch (err) {
    console.error('adminCreateProduct:', err);
    res.status(500).json({ success: false, message: 'Unable to create product' });
  }
};

export const adminUpdateProduct = async (req, res) => {
  try {
    // Explicit field whitelist (mirrors adminCreateProduct) — never pass raw
    // req.body into an update to prevent mass assignment of fields the admin
    // UI doesn't intend to expose.
    const {
      name, price, mrp, image, images, description, featured,
      sku, category, subcategory, gender, ageGroup, tags,
      gstSlab, hsnCode, fabric, careInstructions, weight,
      status, publishAt, stock, variants, stores, costPrice
    } = req.body;

    const update = {};
    if (name             !== undefined) update.name             = name;
    if (price             !== undefined) update.price             = price;
    if (mrp               !== undefined) update.mrp               = mrp;
    if (image             !== undefined) update.image             = image;
    if (images            !== undefined) update.images            = images;
    if (description       !== undefined) update.description       = description;
    if (featured          !== undefined) update.featured          = !!featured;
    if (sku               !== undefined) update.sku               = sku;
    if (category          !== undefined) update.category          = category;
    if (subcategory       !== undefined) update.subcategory       = subcategory;
    if (gender            !== undefined) update.gender            = gender;
    if (ageGroup          !== undefined) update.ageGroup          = ageGroup;
    if (tags              !== undefined) update.tags              = tags;
    if (gstSlab           !== undefined) update.gstSlab           = gstSlab;
    if (hsnCode           !== undefined) update.hsnCode           = hsnCode;
    if (fabric            !== undefined) update.fabric            = fabric;
    if (careInstructions  !== undefined) update.careInstructions  = careInstructions;
    if (weight            !== undefined) update.weight            = weight;
    if (status            !== undefined) update.status            = status;
    if (publishAt         !== undefined) update.publishAt         = publishAt;
    if (stock             !== undefined) update.stock             = stock;
    if (variants          !== undefined) {
      const v = normaliseVariants(variants);
      if (!v.ok) return res.status(400).json({ success: false, message: v.message });
      update.variants = v.variants;
    }
    if (stores            !== undefined) update.stores            = stores;
    // costPrice is super_admin-only — silently ignored for any other role
    // rather than rejecting the whole update (mirrors adminCreateProduct).
    if (costPrice !== undefined && req.adminUser?.role === 'super_admin') {
      update.costPrice = costPrice;
    }

    // Products created from a purchase invoice (purchaseInvoiceId set) have
    // their commercial terms set by the super admin at invoice stage. Other
    // roles keep editing content/stock, but price/MRP are locked (silently
    // dropped, like costPrice above), and Draft→Active is gated on the
    // content being finished. Products NOT linked to an invoice are untouched.
    const existing = await Product.findById(req.params.id)
      .select('purchaseInvoiceId vendorDescription name description image images category ageGroup variants price status');
    if (!existing) return res.status(404).json({ success: false, message: 'Product not found' });

    if (existing.purchaseInvoiceId) {
      if (req.adminUser?.role !== 'super_admin') {
        delete update.price;
        delete update.mrp;
      }
      if (update.status === 'active' && existing.status !== 'active') {
        const merged = (k) => (update[k] !== undefined ? update[k] : existing[k]);
        const missing = [];
        const name = String(merged('name') || '').trim();
        if (!name || name === String(existing.vendorDescription || '').trim()) missing.push('a customer-facing product name (still the vendor description)');
        const imgs = merged('images');
        if (!(Array.isArray(imgs) && imgs.length) && !merged('image')) missing.push('at least one product image');
        if (!String(merged('description') || '').trim()) missing.push('a product description');
        if (!merged('category')) missing.push('a category');
        // Age group is only required for products WITHOUT sizes: a product that defines its
        // sizes (variants) already says who it fits, so it must not block activation.
        const sizesNow = update.variants !== undefined ? update.variants : existing.variants;
        const hasSizes = Array.isArray(sizesNow) && sizesNow.length > 0;
        if (!hasSizes && !merged('ageGroup')) missing.push('an age group');
        if (missing.length) {
          return res.status(400).json({ success: false, message: `Cannot activate yet. Add: ${missing.join(', ')}.` });
        }
      }
    }

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    logAdminActivity(req, 'product.update', {
      targetType: 'Product',
      targetId: product._id,
      details: { changedFields: Object.keys(update), after: update }
    });

    res.json({ success: true, data: product });
  } catch (err) {
    console.error('adminUpdateProduct:', err);
    res.status(500).json({ success: false, message: 'Unable to update product' });
  }
};

// super_admin-only read path for the select:false costPrice field. Kept as
// its own narrow endpoint (rather than opening it up on the general product
// read paths) so cost data is only ever returned to the one role allowed to
// see it, and only when explicitly asked for.
export const adminGetProductCostPrice = async (req, res) => {
  try {
    // "+costPrice" is required, not just naming the field, because it has
    // select:false at the schema level — a plain inclusive projection alone
    // does not override that default in Mongoose.
    const product = await Product.findById(req.params.id).select('name sku +costPrice');
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });
    res.json({
      success: true,
      data: { _id: product._id, name: product.name, sku: product.sku, costPrice: product.costPrice ?? null }
    });
  } catch {
    res.status(400).json({ success: false, message: 'Invalid product id' });
  }
};

export const adminArchiveProduct = async (req, res) => {
  try {
    const product = await Product.findByIdAndUpdate(
      req.params.id,
      { status: 'archived' },
      { new: true }
    );
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    logAdminActivity(req, 'product.archive', {
      targetType: 'Product',
      targetId: product._id,
      details: { name: product.name, sku: product.sku, after: 'archived' }
    });

    res.json({ success: true, message: 'Product archived', data: product });
  } catch {
    res.status(400).json({ success: false, message: 'Invalid product id' });
  }
};

// Explicit field whitelist per row — mirrors adminCreateProduct/adminUpdateProduct
// above. Rows come from parsed files / raw req.body, so they must not be passed
// straight into insertMany (defense-in-depth consistency with the rest of the
// product-write endpoints; Mongoose's strict schema already blocks anything
// truly unexpected, this just keeps the write path uniform).
const pickBulkImportFields = (row = {}) => {
  const {
    name, price, mrp, image, images, description, featured,
    sku, category, subcategory, gender, ageGroup, tags,
    gstSlab, hsnCode, fabric, careInstructions, weight,
    status, publishAt, variants, stores
  } = row;

  return {
    name, price, mrp, image, images: images || [],
    description, featured: !!featured,
    sku, category, subcategory, gender, ageGroup, tags: tags || [],
    gstSlab, hsnCode, fabric, careInstructions, weight,
    status: status || 'active', publishAt,
    variants: variants || [], stores: stores || []
  };
};

export const adminBulkImport = async (req, res) => {
  try {
    const products = req.body;
    if (!Array.isArray(products) || !products.length) {
      return res.status(400).json({ success: false, message: 'Provide an array of products' });
    }

    const whitelisted = products.map(pickBulkImportFields);

    const inserted = await Product.insertMany(whitelisted, { ordered: false });

    logAdminActivity(req, 'product.bulk_import', {
      targetType: 'Product',
      details: { count: inserted.length, skus: inserted.map(p => p.sku).filter(Boolean).slice(0, 50) }
    });

    res.status(201).json({ success: true, data: inserted, count: inserted.length });
  } catch (err) {
    console.error('adminBulkImport:', err);
    res.status(500).json({ success: false, message: 'Bulk import failed', error: err.message });
  }
};

export const adminUpdateInventory = async (req, res) => {
  try {
    // Writes to the fields checkout actually reads/decrements (see
    // orderController stock reservation): top-level `stock` for
    // non-variant products, `variants[].stock` per size/colour for
    // variant products. `stores[].stock` is not read by checkout, so it
    // is intentionally no longer the target of this endpoint.
    const { stock, variants } = req.body; // stock: Number, variants: [{ size, colour, stock }]
    if (stock === undefined && !Array.isArray(variants)) {
      return res.status(400).json({ success: false, message: 'stock or variants array required' });
    }

    const update = {};
    if (stock !== undefined) update.stock = stock;
    if (Array.isArray(variants)) update.variants = variants;

    const product = await Product.findByIdAndUpdate(
      req.params.id,
      update,
      { new: true, runValidators: true }
    );
    if (!product) return res.status(404).json({ success: false, message: 'Product not found' });

    logAdminActivity(req, 'product.inventory_update', {
      targetType: 'Product',
      targetId: product._id,
      details: { sku: product.sku, ...update }
    });

    res.json({ success: true, data: product });
  } catch (err) {
    console.error('adminUpdateInventory:', err);
    res.status(500).json({ success: false, message: 'Inventory update failed' });
  }
};
