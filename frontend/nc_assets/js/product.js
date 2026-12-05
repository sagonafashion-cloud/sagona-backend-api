import { request }  from './api.js';
import { API_BASE, escapeHtml, sanitizeUrl, encodeJsArg } from './config.js';
import { getCart, saveCart } from './storage.js';
import { initSizingTool } from './sizing.js';

const wrap = document.querySelector('#product-view');
const id   = new URLSearchParams(location.search).get('id');

const INR = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

/* ── add to cart ── */
// Units of this product/size actually available (stock is tracked either on the
// product itself or per size/colour variant).
const availableStock = (p, size, colour) => {
  if (p.variants?.length) {
    const v = p.variants.find((x) => x.size === size &&
      String(x.colour || '').toLowerCase() === String(colour || '').toLowerCase());
    // Variants without a colour on the PDP: fall back to any variant of that size.
    const bySize = p.variants.filter((x) => x.size === size);
    return v ? Number(v.stock ?? 0) : bySize.reduce((n, x) => n + Number(x.stock ?? 0), 0);
  }
  return Number(p.stock ?? 0);
};

const addToCart = (p, size, colour) => {
  const cart = getCart();
  const key  = `${p._id}_${size || ''}_${colour || ''}`;
  const item = cart.find((i) => i.key === key);
  const max  = Math.min(20, availableStock(p, size, colour));
  if (max <= 0) return false;
  if (item && item.quantity >= max) {
    window.alert(`Only ${max} available — you already have ${item.quantity} in your bag.`);
    return false;
  }
  if (item) item.quantity++;
  else cart.push({
    key,
    id: p._id,
    name: p.name,
    price: p.price,
    image: p.images?.[0] || p.image,
    size,
    colour,
    quantity: 1
  });
  saveCart(cart);

  // GA4 — add_to_cart
  window._gtag?.('event', 'add_to_cart', {
    currency: 'INR',
    value:    p.price,
    items: [{ item_id: p._id, item_name: p.name, item_category: p.category, price: p.price, quantity: 1 }]
  });

  // open drawer if present
  document.getElementById('cart-drawer')?.classList.add('active');
  if (window.refreshCartDrawer) window.refreshCartDrawer();
  return true;
};

/* ── accordion logic ── */
function initAccordions() {
  document.querySelectorAll('.accordion-header').forEach((header) => {
    header.addEventListener('click', () => {
      const item = header.closest('.accordion-item');
      item.classList.toggle('open');
    });
  });
}

/* ── pincode checker ── */
async function checkPincode(pincode) {
  const resultEl = document.getElementById('delivery-result');
  if (!pincode || !/^\d{6}$/.test(pincode)) {
    resultEl.className = 'delivery-result err';
    resultEl.textContent = 'Please enter a valid 6-digit pincode.';
    resultEl.style.display = 'block';
    return;
  }
  resultEl.textContent = 'Checking…';
  resultEl.className = 'delivery-result';
  resultEl.style.display = 'block';

  try {
    const res = await fetch(`${API_BASE}/delivery/check`, {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify({ pincode })
    });
    const data = await res.json();
    if (data.success && data.data?.available) {
      const d = data.data;
      resultEl.className = 'delivery-result ok';
      resultEl.textContent = `✓ Delivery available · Estimated ${d.etaDays} business days${d.codAvailable ? ' · COD available' : ''}`;
    } else {
      resultEl.className = 'delivery-result err';
      resultEl.textContent = 'Delivery not available at this pincode.';
    }
  } catch {
    resultEl.className = 'delivery-result err';
    resultEl.textContent = 'Could not check delivery. Please try again.';
  }
}

/* ── main ── */
(async () => {
  if (!id) {
    wrap.innerHTML = '<p style="padding:60px 0;color:var(--gray)">Product not found.</p>';
    return;
  }

  wrap.innerHTML = '<p style="padding:60px 0;text-align:center;color:var(--gray)">Loading…</p>';

  const raw = await request(`/products/${id}`);
  // API returns { success: true, data: {...product} } — extract the product
  const p = raw?.data || raw;
  if (!p || !p._id) {
    wrap.innerHTML = '<p style="padding:60px 0;color:var(--gray)">Product not found.</p>';
    return;
  }

  // Image array — use `images` (new field) with fallback to `image`
  const images = (p.images?.length ? p.images : [p.image, p.image]).filter(Boolean);
  if (!images.length) images.push('https://via.placeholder.com/600x800?text=SAGONA');

  // Unique sizes from variants
  const sizes = [...new Set((p.variants || []).map((v) => v.size).filter(Boolean))];
  const hasSizes = sizes.length > 0;
  // Unique colours (case-insensitive). Products without colours render exactly as before.
  const colours = [];
  (p.variants || []).forEach((v) => {
    const c = String(v.colour || '').trim();
    if (c && !colours.some((x) => x.toLowerCase() === c.toLowerCase())) colours.push(c);
  });
  const hasColours = colours.length > 0;

  // Stock: the whole product is sold out when no unit is left anywhere
  // (non-variant products use `stock`, variant products sum their variants).
  const totalStock = (p.variants?.length)
    ? p.variants.reduce((n, v) => n + Number(v.stock ?? 0), 0)
    : Number(p.stock ?? 0);
  const soldOut = totalStock <= 0;

  // Price line
  const mrpHtml = p.mrp && p.mrp > p.price
    ? `<span class="pdp-mrp">${INR(p.mrp)}</span>` : '';

  // Meta line
  const metaParts = [p.category, p.ageGroup, p.gender].filter(Boolean);
  const metaHtml  = metaParts.length
    ? `<p class="pdp-meta">${metaParts.map(escapeHtml).join(' · ')}</p>` : '';

  // Accordion sections
  const accordionItems = [
    { title: 'Description',       body: escapeHtml(p.description) || 'No description available.' },
    { title: 'Fabric & Material', body: escapeHtml(p.fabric)       || 'Premium quality fabric.' },
    { title: 'Care Instructions', body: escapeHtml(p.careInstructions) || 'Hand wash recommended. Do not bleach.' },
    { title: 'Delivery & Returns', body: 'Free delivery on orders above ₹999. Easy 7-day returns on unused items in original packaging.' }
  ];

  wrap.innerHTML = `
    <div class="pdp">

      <!-- GALLERY -->
      <div class="pdp-gallery">
        <img src="${sanitizeUrl(images[0])}" class="main-img" id="main-img" alt="${escapeHtml(p.name)}">
        ${images.length > 1 ? `
        <div class="pdp-thumbs">
          ${images.map((img, i) => `
            <img src="${sanitizeUrl(img)}" alt="${escapeHtml(p.name)}" class="${i === 0 ? 'active' : ''}" data-thumb="${sanitizeUrl(img)}">
          `).join('')}
        </div>` : ''}
      </div>

      <!-- INFO -->
      <div class="pdp-info">

        <h1>${escapeHtml(p.name)}</h1>
        ${metaHtml}
        <p class="pdp-price">${INR(p.price)} ${mrpHtml}</p>

        ${hasSizes ? `
        <div class="size-label">Select Size</div>
        <div class="size-options">
          ${sizes.map((s) => {
            const sizeOut = availableStock(p, s, null) <= 0;
            return `<button class="size-btn" data-size="${escapeHtml(s)}" ${sizeOut ? 'disabled style="opacity:.4;text-decoration:line-through;cursor:not-allowed" title="Out of stock"' : ''}>${escapeHtml(s)}</button>`;
          }).join('')}
        </div>` : ''}

        ${hasColours ? `
        <div class="size-label">Select Colour <span id="colour-name" style="font-weight:400;opacity:.7"></span></div>
        <div class="size-options colour-options">
          ${colours.map((c) => `<button class="size-btn colour-btn" data-colour="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}
        </div>` : ''}

        <button id="add-btn" class="btn gold" ${soldOut ? 'disabled style="opacity:.55;cursor:not-allowed"' : ''}>${soldOut ? 'Sold Out' : 'Add to Bag'}</button>
        <button id="wish-btn" class="btn ghost" style="width:100%;margin-bottom:24px;">♡ Save to Wishlist</button>

        <!-- PINCODE CHECKER -->
        <p class="size-label">Check Delivery</p>
        <div class="pincode-row">
          <input id="pincode-input" type="text" maxlength="6" placeholder="Enter 6-digit pincode" inputmode="numeric">
          <button id="pincode-btn">Check</button>
        </div>
        <div id="delivery-result" class="delivery-result"></div>

        <!-- ACCORDION -->
        <div class="accordion">
          ${accordionItems.map(({ title, body }) => `
          <div class="accordion-item">
            <div class="accordion-header">
              <span>${title}</span>
              <i class="accordion-icon">+</i>
            </div>
            <div class="accordion-body">${body}</div>
          </div>`).join('')}
        </div>

      </div>
    </div>
  `;

  /* ── events ── */
  let selectedSize   = sizes.find((x) => availableStock(p, x, null) > 0) || sizes[0] || null;
  let selectedColour = null;

  // thumbnail click
  document.querySelectorAll('.pdp-thumbs img').forEach((thumb) => {
    thumb.addEventListener('click', () => {
      document.getElementById('main-img').src = thumb.dataset.thumb;
      document.querySelectorAll('.pdp-thumbs img').forEach((t) => t.classList.remove('active'));
      thumb.classList.add('active');
    });
  });

  // size selection (colour buttons share the .size-btn look but use data-colour)
  document.querySelectorAll('.size-btn[data-size]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.size-btn[data-size]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      selectedSize = btn.dataset.size;
      refreshColours();
    });
  });
  // pre-select first size
  document.querySelector(`.size-btn[data-size="${selectedSize}"]`)?.classList.add('active');

  // colour selection — each colour is enabled only if the chosen size is in stock in it
  function refreshColours() {
    if (!hasColours) return;
    const inStock = (c) => availableStock(p, selectedSize, c) > 0;
    document.querySelectorAll('.colour-btn').forEach((b) => {
      const ok = inStock(b.dataset.colour);
      b.disabled = !ok;
      b.style.cssText = ok ? '' : 'opacity:.4;text-decoration:line-through;cursor:not-allowed';
      b.title = ok ? '' : 'Out of stock in this size';
    });
    if (!selectedColour || !inStock(selectedColour)) {
      selectedColour = colours.find(inStock) || null;
    }
    document.querySelectorAll('.colour-btn').forEach((b) =>
      b.classList.toggle('active', b.dataset.colour === selectedColour));
    const label = document.getElementById('colour-name');
    if (label) label.textContent = selectedColour ? `— ${selectedColour}` : '';
  }
  document.querySelectorAll('.colour-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      selectedColour = btn.dataset.colour;
      refreshColours();
    });
  });
  refreshColours();

  // add to bag
  document.getElementById('add-btn').addEventListener('click', () => {
    if (soldOut) return;
    if (hasSizes && !selectedSize) {
      document.querySelector('.size-options').style.outline = '2px solid var(--gold)';
      return;
    }
    if (hasColours && !selectedColour) {
      document.querySelector('.colour-options').style.outline = '2px solid var(--gold)';
      return;
    }
    addToCart(p, selectedSize, selectedColour);
  });

  // try-on button — injected after add-to-bag
  injectTryOnButton(p, images[0]);

  // wishlist
  document.getElementById('wish-btn').addEventListener('click', () => {
    const { getWishlist, saveWishlist } = window.__storage || {};
    // fallback inline wishlist logic
    try {
      const wl = JSON.parse(localStorage.getItem('wishlist') || '[]');
      if (!wl.some((i) => i.id === p._id)) {
        wl.push({ id: p._id, name: p.name, price: p.price, image: images[0] });
        localStorage.setItem('wishlist', JSON.stringify(wl));
      }
      document.getElementById('wish-btn').textContent = '♥ Saved';
    } catch {}
  });

  // pincode check
  document.getElementById('pincode-btn').addEventListener('click', () => {
    checkPincode(document.getElementById('pincode-input').value.trim());
  });
  document.getElementById('pincode-input').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') checkPincode(e.target.value.trim());
  });

  // accordions
  initAccordions();

  // AI size recommendation — shows button only when garment measurements exist
  initSizingTool(p._id, !!(p.garmentMeasurements?.length));

  // update page title
  document.title = `${p.name} | SAGONA`;

  // GA4 — view_item
  window._gtag?.('event', 'view_item', {
    currency: 'INR',
    value:    p.price,
    items: [{ item_id: p._id, item_name: p.name, item_category: p.category, price: p.price }]
  });

  // Product structured data (helps Google show price/availability in search)
  const schema = {
    '@context': 'https://schema.org/',
    '@type':    'Product',
    name:       p.name,
    image:      images,
    description: p.description,
    sku:        p.sku,
    brand:      { '@type': 'Brand', name: 'Sagona' },
    offers: {
      '@type':        'Offer',
      url:            window.location.href,
      priceCurrency:  'INR',
      price:          p.price,
      availability:   (p.status === 'active' && !soldOut)
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
      seller:         { '@type': 'Organization', name: 'Sagona' }
    }
  };
  const sd = document.createElement('script');
  sd.type = 'application/ld+json';
  sd.text = JSON.stringify(schema);
  document.head.appendChild(sd);

  // Canonical / description / og:url per product. The static HTML ships a
  // canonical of /product.html (no id), which told search engines every product
  // is the same page.
  const productUrl = `https://sagona.in/product.html?id=${encodeURIComponent(p._id)}`;
  let canon = document.querySelector('link[rel="canonical"]');
  if (!canon) { canon = document.createElement('link'); canon.rel = 'canonical'; document.head.appendChild(canon); }
  canon.href = productUrl;
  document.querySelector('meta[property="og:url"]')?.setAttribute('content', productUrl);
  const plainDesc = String(p.description || '').replace(/\s+/g, ' ').trim();
  const metaDesc = (plainDesc ? `${p.name} — ${plainDesc}` : `${p.name} by Sagona — premium kidswear crafted in India.`).slice(0, 160);
  document.querySelector('meta[name="description"]')?.setAttribute('content', metaDesc);

  // Update OG tags with real product data
  document.querySelector('meta[property="og:title"]')?.setAttribute('content', `${p.name} | SAGONA`);
  document.querySelector('meta[property="og:description"]')?.setAttribute('content', p.description || '');
  if (images[0]) {
    document.querySelector('meta[property="og:image"]')?.setAttribute('content', images[0]);
    document.querySelector('meta[name="twitter:image"]')?.setAttribute('content', images[0]);
  }
})();

function injectTryOnButton(product, garmentUrl) {
  const addBtn = document.getElementById('add-btn');
  if (!addBtn) return;
  const wrapper = document.createElement('div');
  wrapper.style.marginTop = '10px';
  const safeId   = encodeJsArg(product._id);
  const safeUrl  = encodeJsArg(garmentUrl);
  const safeName = encodeJsArg(product.name);
  wrapper.innerHTML = `
    <button id="product-tryon-btn"
            onclick="openTryOnModal(decodeURIComponent('${safeId}'),decodeURIComponent('${safeUrl}'),decodeURIComponent('${safeName}'))"
            style="width:100%;padding:13px;background:transparent;border:1px solid #0A0A0A;
                   color:#0A0A0A;cursor:pointer;font-size:11px;letter-spacing:0.14em;
                   font-family:inherit;border-radius:3px;display:flex;align-items:center;
                   justify-content:center;gap:8px;transition:all 0.25s"
            onmouseover="this.style.background='#0A0A0A';this.style.color='#fff'"
            onmouseout="this.style.background='transparent';this.style.color='#0A0A0A'">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="1.5">
        <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
        <circle cx="12" cy="7" r="4"/>
      </svg>
      TRY ON YOURSELF
    </button>
    <div style="text-align:center;font-size:11px;color:#888;margin-top:5px">
      AI virtual try-on — see how it looks on you
    </div>
  `;
  addBtn.parentNode.insertBefore(wrapper, addBtn.nextSibling);
}
