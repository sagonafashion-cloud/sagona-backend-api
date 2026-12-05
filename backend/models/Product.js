import mongoose from 'mongoose';

const variantSchema = new mongoose.Schema({
  colour: { type: String, trim: true },
  size: { type: String, trim: true },
  sku: { type: String, trim: true },
  stock: { type: Number, default: 0, min: 0 }
}, { _id: false });

const storeStockSchema = new mongoose.Schema({
  storeId: { type: mongoose.Schema.Types.ObjectId, ref: 'Store' },
  stock: { type: Number, default: 0, min: 0 }
}, { _id: false });

const productSchema = new mongoose.Schema(
  {
    /* ── existing fields (kept for backward compat) ── */
    name: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    image: { type: String },          // legacy single-image field
    description: { type: String, default: '' },
    featured: { type: Boolean, default: false },

    /* ── identity ── */
    sku: { type: String, unique: true, sparse: true, trim: true },
    category: {
      type: String,
      trim: true,
      lowercase: true,
      enum: ['kids', 'women', 'men', 'accessories', '']
    },
    subcategory: { type: String, trim: true },
    gender: {
      type: String,
      enum: ['boys', 'girls', 'unisex', 'women', 'men', '']
    },
    ageGroup: {
      type: String,
      enum: ['0-2', '2-5', '5-10', '10-14', '14-16', 'adult', '']
    },
    tags: [{ type: String, trim: true }],

    /* ── pricing & GST ── */
    mrp: { type: Number, min: 0 },
    // Buying/cost price — super_admin visibility only. select:false mirrors
    // AdminUser.js's password/twoFactorSecret pattern: excluded from every
    // query by default, so public product routes (which do plain find()/
    // findOne() with no field exclusions) never leak it. Must be explicitly
    // requested with .select('+costPrice') by a super_admin-gated query.
    costPrice: { type: Number, min: 0, select: false },
    // GST 2.0 rate rationalization (effective 22-Sep-2025) abolished the 12%
    // and 28% slabs, moving to a 0/5/18/40% structure. For apparel: garments
    // ≤₹2,500 stay at 5%, garments >₹2,500 moved from 12% to 18%. 12 and 28
    // are kept in the enum ONLY so existing products already tagged at those
    // (now-defunct) rates don't fail validation on unrelated saves — they are
    // deprecated for new/edited products and any product still carrying one
    // needs manual reclassification, which is a business/CA decision and is
    // intentionally NOT done automatically here.
    gstSlab: { type: Number, enum: [0, 5, 12, 18, 28, 40], default: 5 },
    hsnCode: { type: String, trim: true },

    /* ── content ── */
    images: [{ type: String }],       // array of Cloudinary URLs
    fabric: { type: String, trim: true },
    careInstructions: { type: String, trim: true },
    weight: { type: Number, min: 0 }, // grams

    /* ── purchase-invoice link (all optional; set only for products created
          from a verified vendor purchase invoice — see PurchaseInvoice.js) ── */
    purchaseInvoiceId: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseInvoice' },
    // Stable id of the invoice line this product came from, so re-submitting
    // an invoice can never create a duplicate product for the same line.
    purchaseLineKey: { type: String, trim: true },
    // The vendor's raw line text (e.g. "6838 PEACH - SHERWANI BRIDGES - 01-10"),
    // kept for the content admin's reference. `name` is the customer-facing title.
    vendorDescription: { type: String, trim: true },

    /* ── lifecycle ── */
    status: {
      type: String,
      enum: ['draft', 'active', 'out_of_stock', 'archived'],
      default: 'active'
    },
    publishAt: { type: Date },

    /* ── inventory ── */
    // Top-level stock — used only for products sold without a size/colour
    // selection (no variants). Variant products track stock per-variant above.
    stock: { type: Number, default: 0, min: 0 },
    variants: [variantSchema],
    stores: [storeStockSchema],

    /* ── AI sizing configuration — set by admin per product ── */
    fitType: {
      type: String,
      enum: ['slim', 'regular', 'relaxed', 'oversized'],
      default: 'regular'
    },
    fabricStretch: {
      type: String,
      enum: ['none', 'low', 'medium', 'high'],
      default: 'low'
    },
    fabricThickness: {
      type: String,
      enum: ['thin', 'medium', 'thick'],
      default: 'medium'
    },
    shrinkagePercent: { type: Number, default: 0 },
    fitNote: String,
    sizeUpNote: String,

    garmentMeasurements: [{
      size: String,
      chestWidth: Number,
      waistWidth: Number,
      hipWidth: Number,
      shoulderWidth: Number,
      sleeveLength: Number,
      garmentLength: Number,
      inseam: Number,
      neckWidth: Number
    }],

    sizingFeedback: [{
      userId: mongoose.Schema.Types.ObjectId,
      recommendedSize: String,
      chosenSize: String,
      fitFeedback: {
        type: String,
        enum: ['perfect', 'slightly_tight', 'too_tight', 'slightly_loose', 'too_loose']
      },
      returnedForSize: { type: Boolean, default: false },
      createdAt: { type: Date, default: Date.now }
    }]
  },
  { timestamps: true }
);

productSchema.index({ category: 1, status: 1 });
productSchema.index({ tags: 1 });
// Backs the name/description/sku $regex search in productController — without
// this, every search query was a full collection scan.
productSchema.index({ name: 'text', description: 'text', tags: 'text', fabric: 'text' });

const Product = mongoose.model('Product', productSchema);

export default Product;
