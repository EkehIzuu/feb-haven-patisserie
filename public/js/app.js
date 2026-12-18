import { TRANSLATIONS } from './i18n.js';

const VALID_ROUTES = ['/', '/about', '/products', '/offers', '/contact', '/admin'];
const IS_GITHUB_PAGES = window.location.hostname.endsWith('.github.io');
const BASE_PATH = (() => {
  if (!IS_GITHUB_PAGES) return '';
  const segs = window.location.pathname.split('/').filter(Boolean);
  return segs.length > 0 ? `/${segs[0]}` : '';
})();
const USE_HASH_ROUTING = IS_GITHUB_PAGES || window.location.protocol === 'file:';

const STATIC_SITE_KEY = 'fh_static_site_v1';
const STATIC_AUTH_KEY = 'fh_static_authed_v1';
const STATIC_PASS_HASH_KEY = 'fh_static_pass_hash_v1';
// SHA-256 of default handover passcode "febhaven2026"
const DEFAULT_PASS_HASH = '95e4dbc851059c1ca7b75b381e2553ef891564523ad6dd120ba87cb6c5f2e62f';

async function sha256Hex(str) {
  const buf = new TextEncoder().encode(str);
  const digest = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function assetUrl(p) {
  if (!p) return '';
  if (p.startsWith('http://') || p.startsWith('https://') || p.startsWith('data:')) return p;
  const clean = p.replace(/^\/+/, '');
  return BASE_PATH ? `${BASE_PATH}/${clean}` : `/${clean}`;
}

function routeHref(path) {
  const norm = normalizePath(path);
  if (USE_HASH_ROUTING) return norm === '/' ? '#/' : `#${norm}`;
  return norm;
}

function getInitialRoute() {
  if (USE_HASH_ROUTING) {
    const hashPath = window.location.hash.replace(/^#/, '');
    if (hashPath) return normalizePath(hashPath);
  }
  let p = window.location.pathname;
  if (BASE_PATH && p.startsWith(BASE_PATH)) {
    p = p.slice(BASE_PATH.length) || '/';
  }
  return normalizePath(p);
}

const state = {
  site: null,
  staticMode: IS_GITHUB_PAGES,
  route: '/',
  lang: localStorage.getItem('fh_lang') || 'en',
  menuCategory: 'all',
  menuSearch: '',
  selectedOptionByProduct: {},
  qtyByProduct: {},
  lightbox: null,
  mobileNavOpen: false,
  adminAuthed: false,
  adminTab: 'products',
  editingProductId: null,
  editingOfferId: null,
  editingCategoryId: null,
  draftProduct: null,
  draftOffer: null,
  draftCategory: null,
  toast: null
};
state.route = getInitialRoute();

const BUILTIN_IMAGES = [
  { label: 'Hero Showcase', url: '/images/hero-patisserie.jpg' },
  { label: 'Kitchen Craft', url: '/images/about-kitchen.jpg' },
  { label: 'Vanilla Gold Cupcakes', url: '/images/cupcake-vanilla-gold.jpg' },
  { label: 'Chocolate Espresso Cupcakes', url: '/images/cupcake-chocolate-espresso.jpg' },
  { label: 'Red Velvet & Caramel Cupcakes', url: '/images/cupcake-caramel-velvet.jpg' },
  { label: 'Doughnuts', url: '/images/doughnuts.jpg' },
  { label: 'Cookies', url: '/images/cookies.jpg' },
  { label: 'Fish Rolls', url: '/images/fish-rolls.jpg' },
  { label: 'Meat Pies', url: '/images/meat-pies.jpg' },
  { label: 'Classic Chin Chin', url: '/images/chinchin-classic.jpg' },
  { label: 'Spiced Chin Chin', url: '/images/chinchin-spiced.jpg' },
  { label: 'Samosas', url: '/images/samosas.jpg' },
  { label: 'Egg Rolls', url: '/images/egg-rolls.jpg' },
  { label: 'Puff Puff', url: '/images/puff-puff.jpg' },
  { label: 'Buns', url: '/images/buns.jpg' },
  { label: 'Shawarma', url: '/images/shawarma.jpg' },
  { label: 'Burgers', url: '/images/burgers.jpg' },
  { label: 'Parfaits', url: '/images/parfaits.jpg' },
  { label: 'Food Trays', url: '/images/food-trays.jpg' }
];

function normalizePath(pathname) {
  if (!pathname || pathname === '/') return '/';
  const cleaned = pathname.replace(/\/+$/, '');
  return ['/', '/about', '/products', '/offers', '/contact', '/admin'].includes(cleaned) ? cleaned : '/';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatXOF(amount) {
  const num = Number(amount) || 0;
  return `${num.toLocaleString('fr-FR')} FCFA`;
}

function shouldShowPrice(amount) {
  return state.site?.business?.showPrices !== false && Number(amount) > 0;
}

function cleanWaDigits(numberStr) {
  return String(numberStr || '').replace(/\D/g, '');
}

function buildWhatsAppUrl(messageText) {
  const digits = cleanWaDigits(state.site?.business?.whatsappNumber || '');
  const encoded = encodeURIComponent(messageText);
  if (!digits) return `https://wa.me/?text=${encoded}`;
  return `https://wa.me/${digits}?text=${encoded}`;
}

function t(key) {
  return TRANSLATIONS[state.lang]?.[key] ?? TRANSLATIONS.en[key] ?? key;
}

function showToast(message, type = 'success') {
  state.toast = { message, type };
  render();
  setTimeout(() => {
    if (state.toast && state.toast.message === message) {
      state.toast = null;
      render();
    }
  }, 3600);
}

function getVisibleCategories() {
  return (state.site?.categories || [])
    .filter((c) => c.visible !== false)
    .slice()
    .sort((a, b) => (a.order || 0) - (b.order || 0));
}

function getVisibleProducts() {
  const visibleCatIds = new Set(getVisibleCategories().map((c) => c.id));
  return (state.site?.products || []).filter((p) => p.visible !== false && visibleCatIds.has(p.categoryId));
}

function getVisibleOffers() {
  if (!state.site?.offersConfig?.enabled) return [];
  return (state.site?.offers || []).filter((o) => o.visible !== false);
}

function hasActiveOffers() {
  return getVisibleOffers().length > 0;
}

function getSelectedOption(product) {
  const opts = Array.isArray(product.options) && product.options.length > 0
    ? product.options
    : [{ label: 'Standard', price: 0 }];
  const idx = state.selectedOptionByProduct[product.id] ?? 0;
  return { opts, activeIdx: idx < opts.length ? idx : 0, active: opts[idx < opts.length ? idx : 0] };
}

function getQty(productId) {
  return Math.max(1, state.qtyByProduct[productId] || 1);
}

function buildProductOrderMessage(product) {
  const { active } = getSelectedOption(product);
  const qty = getQty(product.id);
  const unitPrice = Number(active.price) || 0;
  const total = unitPrice * qty;
  const biz = state.site?.business?.name || 'FEB HAVEN PATISSERIE';
  const lines = [
    `Hello ${biz}, I would like to order:`,
    `- Product: ${product.name}`,
    `- Option / Pack: ${active.label}`,
    `- Quantity: ${qty}`
  ];
  if (shouldShowPrice(unitPrice)) {
    lines.push(`- Displayed Price: ${formatXOF(unitPrice)} each (Total: ${formatXOF(total)})`);
  }
  lines.push('', 'Please confirm the price, availability, and delivery/pickup details in Abidjan. Thank you!');
  return lines.join('\n');
}

function buildProductEnquiryMessage(product) {
  const { active } = getSelectedOption(product);
  const biz = state.site?.business?.name || 'FEB HAVEN PATISSERIE';
  const priceTag = shouldShowPrice(active.price) ? ` — ${formatXOF(active.price)}` : '';
  return `Hello ${biz}, I would like to enquire about "${product.name}" (${active.label}${priceTag}).`;
}

function buildOfferOrderMessage(offer) {
  const biz = state.site?.business?.name || 'FEB HAVEN PATISSERIE';
  const lines = [`Hello ${biz}, I would like to order this Special Offer:`, `- Offer: ${offer.title}`];
  if (shouldShowPrice(offer.price)) {
    lines.push(`- Offer Price: ${formatXOF(offer.price)}`);
  }
  lines.push('', 'Please confirm pricing, availability, and delivery/collection options. Thank you!');
  return lines.join('\n');
}

function navigate(path) {
  const target = normalizePath(path);
  state.route = target;
  state.mobileNavOpen = false;
  if (USE_HASH_ROUTING) {
    const nextHash = routeHref(target);
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  } else if (window.location.pathname !== target) {
    window.history.pushState({}, '', target);
  }
  updatePageMeta();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  render();
}

function updatePageMeta() {
  const biz = state.site?.business?.name || 'FEB HAVEN PATISSERIE';
  const slogan = state.site?.business?.slogan || "DON'T WAIT, CREATE";
  const titles = {
    '/': `${biz} — ${slogan}`,
    '/about': `About Us | ${biz}`,
    '/products': `Our Products & Menu | ${biz}`,
    '/offers': `Special Offers | ${biz}`,
    '/contact': `Contact & Delivery | ${biz}`,
    '/admin': `Owner Admin | ${biz}`
  };
  document.title = titles[state.route] || titles['/'];
}

function icons(name) {
  const map = {
    whatsapp: `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91C21.95 6.45 17.5 2 12.04 2zm5.77 14.12c-.24.68-1.39 1.3-1.93 1.38-.51.08-1.15.11-1.86-.12-.43-.14-.99-.32-1.7-.63-2.99-1.29-4.94-4.3-5.09-4.5-.15-.2-1.21-1.61-1.21-3.08s.77-2.18 1.04-2.48c.27-.3.59-.37.79-.37h.57c.18 0 .43-.07.67.51.24.59.84 2.04.91 2.19.07.15.12.32.02.52-.1.2-.15.32-.3.5-.15.18-.31.4-.45.54-.15.15-.3.31-.13.61.18.3.78 1.28 1.67 2.07 1.15 1.02 2.12 1.34 2.42 1.49.3.15.47.12.65-.07.18-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.96.3.15.5.22.57.34.07.13.07.72-.17 1.4z"/></svg>`,
    menu: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 6h16M4 12h16M4 18h16"/></svg>`,
    search: `<svg class="icon search-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.35-4.35"/></svg>`,
    sparkle: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2z"/></svg>`,
    pin: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/></svg>`,
    tag: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><circle cx="7" cy="7" r="1.5"/></svg>`,
    bag: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><path d="M6 7h12l1 13H5L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>`
  };
  return map[name] || '';
}

function renderHeader() {
  const biz = state.site.business;
  const offersVisible = hasActiveOffers();
  const navItems = [
    { path: '/', label: t('navHome') },
    { path: '/about', label: t('navAbout') },
    { path: '/products', label: t('navProducts') },
    ...(offersVisible ? [{ path: '/offers', label: t('navOffers') }] : []),
    { path: '/contact', label: t('navContact') }
  ];

  const generalWa = buildWhatsAppUrl(`Hello ${biz.name}, I would like to place an order or enquire about your menu.`);

  return `
    <div class="top-strip">
      ${escapeHtml(biz.slogan)} &bull; ${escapeHtml(biz.city)}
    </div>
    <header class="site-header">
      <div class="container nav-inner">
        <a href="${routeHref('/')}" class="brand-link" data-link="/">
          <img src="${assetUrl('/images/logo.png')}" alt="${escapeHtml(biz.name)} Logo" class="brand-logo" />
          <div class="brand-text">
            <span class="brand-name">${escapeHtml(biz.name)}</span>
            <span class="brand-slogan">${escapeHtml(biz.slogan)}</span>
          </div>
        </a>

        <nav class="nav-links ${state.mobileNavOpen ? 'open' : ''}" aria-label="Main navigation">
          ${navItems
            .map(
              (item) =>
                `<a href="${routeHref(item.path)}" data-link="${item.path}" class="nav-link ${state.route === item.path ? 'active' : ''}">${escapeHtml(item.label)}</a>`
            )
            .join('')}
          <a href="${routeHref('/admin')}" data-link="/admin" class="nav-link ${state.route === '/admin' ? 'active' : ''}">${escapeHtml(t('navAdmin'))}</a>
        </nav>

        <div class="nav-actions">
          <button type="button" class="lang-toggle" id="langToggle" title="Switch language">
            ${state.lang === 'en' ? 'FR' : 'EN'}
          </button>
          <a href="${generalWa}" target="_blank" rel="noopener noreferrer" class="btn btn-wa btn-sm hide-xs">
            ${icons('whatsapp')}
            <span>WhatsApp</span>
          </a>
          <button type="button" class="menu-toggle" id="mobileMenuBtn" aria-label="Toggle menu" aria-expanded="${state.mobileNavOpen}">
            ${icons('menu')}
          </button>
        </div>
      </div>
    </header>
  `;
}

function renderProductCard(product) {
  const cat = (state.site.categories || []).find((c) => c.id === product.categoryId);
  const { opts, activeIdx, active } = getSelectedOption(product);
  const qty = getQty(product.id);
  const total = (Number(active.price) || 0) * qty;
  const waOrderUrl = buildWhatsAppUrl(buildProductOrderMessage(product));
  const waEnquireUrl = buildWhatsAppUrl(buildProductEnquiryMessage(product));

  return `
    <article class="product-card" data-product-id="${escapeHtml(product.id)}">
      <div class="product-media" data-zoom-img="${escapeHtml(assetUrl(product.image))}" data-zoom-title="${escapeHtml(product.name)}">
        <img src="${escapeHtml(assetUrl(product.image))}" alt="${escapeHtml(product.name)}" loading="lazy" />
        ${product.featured ? `<span class="product-badge">Featured</span>` : ''}
      </div>
      <div class="product-body">
        <div>
          <div class="product-cat">${escapeHtml(cat ? cat.name : product.categoryId)}</div>
          <h3 class="product-title">${escapeHtml(product.name)}</h3>
        </div>
        <p class="product-desc">${escapeHtml(product.description)}</p>

        <div>
          <div class="option-label">${escapeHtml(t('sizeOption'))}</div>
          <div class="options-row">
            ${opts
              .map(
                (opt, i) => `
              <button type="button"
                class="option-pill ${i === activeIdx ? 'active' : ''}"
                data-select-opt="${escapeHtml(product.id)}"
                data-opt-idx="${i}">
                <strong>${escapeHtml(opt.label)}</strong>
                ${shouldShowPrice(opt.price) ? `<span>${formatXOF(opt.price)}</span>` : ''}
              </button>`
              )
              .join('')}
          </div>
        </div>

        <div class="product-order-bar">
          <div class="price-qty-row">
            <div class="price-display">
              ${
                shouldShowPrice(active.price)
                  ? `<span class="price-amount">${formatXOF(total)}</span>
                     <span class="price-sub">${qty > 1 ? `${qty} × ${formatXOF(active.price)}` : escapeHtml(active.label)}</span>`
                  : `<span class="price-amount" style="font-size:1rem;color:var(--brown-700);">${escapeHtml(active.label)}</span>
                     <span class="price-sub">${escapeHtml(t('priceOnEnquiry'))}</span>`
              }
            </div>
            <div class="qty-stepper" aria-label="${escapeHtml(t('quantity'))}">
              <button type="button" data-qty-delta="${escapeHtml(product.id)}" data-delta="-1" aria-label="Decrease quantity">−</button>
              <span>${qty}</span>
              <button type="button" data-qty-delta="${escapeHtml(product.id)}" data-delta="1" aria-label="Increase quantity">+</button>
            </div>
          </div>

          <div class="product-cta-row">
            <a href="${waOrderUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-wa btn-sm">
              ${icons('whatsapp')}
              <span>${escapeHtml(t('orderOnWa'))}</span>
            </a>
            <a href="${waEnquireUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm" title="${escapeHtml(t('enquireOnWa'))}">
              Enquire
            </a>
          </div>
        </div>
      </div>
    </article>
  `;
}

function renderCustomEnquirySection(altSection = false) {
  const biz = state.site.business;
  const co = state.site.customOrder || {
    heading: 'LOOKING FOR SOMETHING ELSE?',
    question: 'Have a particular snack or small chops in mind that isn’t listed in our catalogue?',
    body: 'No worries! Send us a DM or contact us on WhatsApp to make an enquiry. Let us know what you would like, and we’ll be happy to discuss how we can make it happen for you.',
    closing: 'At FEB HAVEN PATISSERIE, your cravings inspire our creations!'
  };
  const customWa = buildWhatsAppUrl(
    `Hello ${biz.name}, I have a custom snack / small chops enquiry that isn't listed in the catalogue:`
  );

  return `
    <section class="section ${altSection ? 'section-alt' : ''}">
      <div class="container">
        <div class="custom-enquiry-box">
          <div>
            <span class="eyebrow">${escapeHtml(biz.slogan)}</span>
            <h2>${escapeHtml(co.heading)}</h2>
            <p><strong>${escapeHtml(co.question)}</strong></p>
            <p>${escapeHtml(co.body)}</p>
            <p class="custom-enquiry-closing">${escapeHtml(co.closing)}</p>
          </div>
          <div>
            <a href="${customWa}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
              ${icons('whatsapp')} <span>${escapeHtml(t('enquireOnWa'))}</span>
            </a>
          </div>
        </div>
      </div>
    </section>
  `;
}

function renderHomePage() {
  const biz = state.site.business;
  const about = state.site.about;
  const pillars = t('pillars');
  const visibleProducts = getVisibleProducts();
  const featured = visibleProducts.filter((p) => p.featured).slice(0, 6);
  const showcase = featured.length ? featured : visibleProducts.slice(0, 4);
  const activeOffers = getVisibleOffers();
  const heroWa = buildWhatsAppUrl(`Hello ${biz.name}, I visited your website and would like to place an order.`);

  return `
    <section class="hero">
      <div class="container hero-grid">
        <div>
          <span class="eyebrow">${icons('sparkle')} ${escapeHtml(biz.slogan)}</span>
          <h1 class="hero-title">${escapeHtml(biz.heroTitle)}</h1>
          <p class="hero-subtitle">${escapeHtml(biz.heroSubtitle)}</p>
          <div class="hero-cta">
            <a href="${heroWa}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
              ${icons('whatsapp')}
              <span>${escapeHtml(t('orderOnWa'))}</span>
            </a>
            <a href="${routeHref('/products')}" data-link="/products" class="btn btn-primary">
              <span>${escapeHtml(t('exploreMenu'))}</span>
            </a>
          </div>
          <div class="hero-meta">
            <span class="hero-meta-item">${icons('pin')} ${escapeHtml(biz.city)}</span>
            <span class="hero-meta-item">${icons('tag')} ${biz.showPrices ? 'Prices in CFA Francs (XOF)' : 'Custom Packs &amp; Trays Available'}</span>
            <span class="hero-meta-item">${icons('bag')} Pastries, Small Chops &amp; Food Items</span>
          </div>
        </div>

        <div class="hero-visual">
          <div class="hero-image-frame">
            <img src="${escapeHtml(assetUrl(biz.heroImage || '/images/hero-patisserie.jpg'))}" alt="${escapeHtml(biz.name)} artisanal pastries and small chops" />
          </div>
          <div class="hero-crest-badge">
            <img src="${assetUrl('/images/logo.png')}" alt="FH Crest" />
            <div>
              <strong>${escapeHtml(biz.name)}</strong>
              <span>${escapeHtml(biz.slogan)}</span>
            </div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="pillars-grid">
          ${pillars
            .map(
              (p, i) => `
            <div class="pillar-card">
              <div class="pillar-icon">${i === 0 ? icons('sparkle') : i === 1 ? icons('tag') : icons('whatsapp')}</div>
              <h3>${escapeHtml(p.title)}</h3>
              <p>${escapeHtml(p.text)}</p>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </section>

    <section class="section section-alt">
      <div class="container">
        <div class="section-head">
          <div>
            <span class="eyebrow">${escapeHtml(biz.slogan)}</span>
            <h2 class="section-title">${escapeHtml(t('featuredTitle'))}</h2>
            <p class="section-desc">${escapeHtml(t('featuredSubtitle'))}</p>
          </div>
          <a href="${routeHref('/products')}" data-link="/products" class="btn btn-dark">${escapeHtml(t('viewFullMenu'))}</a>
        </div>
        <div class="products-grid">
          ${showcase.map(renderProductCard).join('')}
        </div>
      </div>
    </section>

    ${
      activeOffers.length > 0
        ? `
      <section class="section">
        <div class="container">
          <div class="offer-teaser">
            <div>
              <span class="eyebrow">${escapeHtml(t('specialOffersEyebrow'))}</span>
              <h2 class="section-title">${escapeHtml(state.site.offersConfig.sectionTitle)}</h2>
              <p class="section-desc">${escapeHtml(activeOffers[0].title)}${shouldShowPrice(activeOffers[0].price) ? ` — <strong>${formatXOF(activeOffers[0].price)}</strong>` : ''}. ${escapeHtml(activeOffers[0].description)}</p>
              <div class="hero-cta" style="margin-top:1.3rem;">
                <a href="${routeHref('/offers')}" data-link="/offers" class="btn btn-primary">${escapeHtml(t('viewOffers'))}</a>
                <a href="${buildWhatsAppUrl(buildOfferOrderMessage(activeOffers[0]))}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
                  ${icons('whatsapp')} <span>${escapeHtml(t('orderOnWa'))}</span>
                </a>
              </div>
            </div>
            <div>
              <img src="${escapeHtml(assetUrl(activeOffers[0].image))}" alt="${escapeHtml(activeOffers[0].title)}" />
            </div>
          </div>
        </div>
      </section>`
        : ''
    }

    <section class="section ${activeOffers.length > 0 ? 'section-alt' : ''}">
      <div class="container about-grid">
        <div class="about-image">
          <img src="${escapeHtml(assetUrl(about.image || '/images/about-kitchen.jpg'))}" alt="Inside ${escapeHtml(biz.name)} kitchen" loading="lazy" />
        </div>
        <div class="about-copy">
          <span class="eyebrow">${escapeHtml(t('aboutEyebrow'))}</span>
          <h2 class="section-title">${escapeHtml(about.heading)}</h2>
          <p style="margin-top:1rem;">${escapeHtml(about.story)}</p>
          <div class="commitment-box">${escapeHtml(about.commitment)}</div>
          <div class="hero-cta">
            <a href="${routeHref('/about')}" data-link="/about" class="btn btn-outline">${escapeHtml(t('learnMoreAbout'))}</a>
            <a href="${routeHref('/contact')}" data-link="/contact" class="btn btn-dark">${escapeHtml(t('navContact'))}</a>
          </div>
        </div>
      </div>
    </section>

    ${renderCustomEnquirySection(activeOffers.length === 0)}
  `;
}

function renderAboutPage() {
  const biz = state.site.business;
  const about = state.site.about;
  const waUrl = buildWhatsAppUrl(`Hello ${biz.name}, I would love to learn more about your pastries and upcoming menu.`);

  return `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">${escapeHtml(biz.slogan)}</span>
        <h1>${escapeHtml(t('navAbout'))} — ${escapeHtml(biz.name)}</h1>
        <p>${escapeHtml(biz.tagline)}</p>
      </div>
    </section>

    <section class="section">
      <div class="container about-grid">
        <div class="about-image">
          <img src="${escapeHtml(assetUrl(about.image || '/images/about-kitchen.jpg'))}" alt="${escapeHtml(biz.name)} kitchen" />
        </div>
        <div class="about-copy">
          <span class="eyebrow">${escapeHtml(biz.city)}</span>
          <h2 class="section-title">${escapeHtml(about.heading)}</h2>
          <p style="margin-top:1rem;">${escapeHtml(about.story)}</p>
          <p>${escapeHtml(about.offerSummary)}</p>
          <div class="commitment-box">${escapeHtml(about.commitment)}</div>
          <div class="hero-cta">
            <a href="${routeHref('/products')}" data-link="/products" class="btn btn-primary">${escapeHtml(t('exploreMenu'))}</a>
            <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
              ${icons('whatsapp')} <span>${escapeHtml(t('enquireOnWa'))}</span>
            </a>
          </div>
        </div>
      </div>
    </section>

    <section class="section section-alt">
      <div class="container">
        <div class="pillars-grid">
          ${(about.highlights || [])
            .map(
              (h) => `
            <div class="pillar-card">
              <div class="pillar-icon">${icons('sparkle')}</div>
              <h3>${escapeHtml(h.title)}</h3>
              <p>${escapeHtml(h.text)}</p>
            </div>`
            )
            .join('')}
        </div>
      </div>
    </section>
  `;
}

function renderProductsPage() {
  const categories = getVisibleCategories();
  const products = getVisibleProducts();
  const q = state.menuSearch.trim().toLowerCase();

  const filtered = products.filter((p) => {
    const matchesCat = state.menuCategory === 'all' || p.categoryId === state.menuCategory;
    const matchesQuery =
      !q ||
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      (p.options || []).some((o) => o.label.toLowerCase().includes(q));
    return matchesCat && matchesQuery;
  });

  const groups = categories
    .filter((c) => state.menuCategory === 'all' || c.id === state.menuCategory)
    .map((c) => ({
      category: c,
      items: filtered.filter((p) => p.categoryId === c.id)
    }))
    .filter((g) => g.items.length > 0);

  return `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">${escapeHtml(state.site.business.slogan)}</span>
        <h1>${escapeHtml(t('menuTitle'))}</h1>
        <p>${escapeHtml(t('menuSubtitle'))}</p>
      </div>
    </section>

    <section class="section">
      <div class="container">
        <div class="menu-controls">
          <div class="category-pills" role="tablist" aria-label="Product categories">
            <button type="button" class="filter-pill ${state.menuCategory === 'all' ? 'active' : ''}" data-cat-filter="all">
              ${escapeHtml(t('allCategories'))}
            </button>
            ${categories
              .map(
                (c) => `
              <button type="button" class="filter-pill ${state.menuCategory === c.id ? 'active' : ''}" data-cat-filter="${escapeHtml(c.id)}">
                ${escapeHtml(c.name)}
              </button>`
              )
              .join('')}
          </div>

          <div class="search-input-wrap">
            ${icons('search')}
            <input
              type="search"
              class="search-input"
              id="menuSearchInput"
              value="${escapeHtml(state.menuSearch)}"
              placeholder="${escapeHtml(t('searchPlaceholder'))}"
              aria-label="${escapeHtml(t('searchPlaceholder'))}"
            />
          </div>
        </div>

        ${
          groups.length === 0
            ? `<div class="info-card" style="text-align:center;padding:2.5rem;">
                <p style="margin:0 0 1rem;color:var(--brown-700);">${escapeHtml(t('noProductsMatch'))}</p>
                <button type="button" class="btn btn-outline btn-sm" id="resetMenuFilterBtn">Show All Products</button>
               </div>`
            : groups
                .map(
                  (g) => `
                <div class="category-group">
                  <div class="category-header">
                    <h2>${escapeHtml(g.category.name)}</h2>
                    <p>${escapeHtml(g.category.description || '')}</p>
                  </div>
                  <div class="products-grid">
                    ${g.items.map(renderProductCard).join('')}
                  </div>
                </div>`
                )
                .join('')
        }
      </div>
    </section>

    ${renderCustomEnquirySection(true)}
  `;
}

function renderOffersPage() {
  const offers = getVisibleOffers();
  const cfg = state.site.offersConfig || {};

  return `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">${escapeHtml(t('specialOffersEyebrow'))}</span>
        <h1>${escapeHtml(cfg.sectionTitle || t('navOffers'))}</h1>
        <p>${escapeHtml(cfg.sectionSubtitle || '')}</p>
      </div>
    </section>

    <section class="section">
      <div class="container">
        ${
          offers.length === 0
            ? `<div class="info-card" style="text-align:center;max-width:640px;margin:0 auto;padding:2.5rem;">
                <h2>${escapeHtml(t('offersHiddenTitle'))}</h2>
                <p style="color:var(--brown-700);">${escapeHtml(t('offersHiddenText'))}</p>
                <div class="hero-cta" style="justify-content:center;margin-top:1.25rem;">
                  <a href="${routeHref('/products')}" data-link="/products" class="btn btn-primary">${escapeHtml(t('exploreMenu'))}</a>
                  <a href="${buildWhatsAppUrl(`Hello ${state.site.business.name}, I would like to enquire about custom packs.`)}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
                    ${icons('whatsapp')} <span>${escapeHtml(t('enquireOnWa'))}</span>
                  </a>
                </div>
               </div>`
            : `<div class="offers-grid">
                ${offers
                  .map((offer) => {
                    const hasOriginal = Number(offer.originalPrice) > Number(offer.price);
                    const savings = hasOriginal ? Number(offer.originalPrice) - Number(offer.price) : 0;
                    const waUrl = buildWhatsAppUrl(buildOfferOrderMessage(offer));
                    return `
                      <article class="offer-card">
                        <div class="product-media">
                          <img src="${escapeHtml(assetUrl(offer.image))}" alt="${escapeHtml(offer.title)}" loading="lazy" />
                          ${offer.badge ? `<span class="product-badge">${escapeHtml(offer.badge)}</span>` : ''}
                        </div>
                        <div class="product-body">
                          <h2 class="product-title" style="font-size:1.55rem;">${escapeHtml(offer.title)}</h2>
                          <p class="product-desc">${escapeHtml(offer.description)}</p>
                          <div class="offer-price-row">
                            ${
                              shouldShowPrice(offer.price)
                                ? `<span class="offer-price-now">${formatXOF(offer.price)}</span>
                                   ${hasOriginal ? `<span class="offer-price-was">${formatXOF(offer.originalPrice)}</span>` : ''}
                                   ${savings > 0 ? `<span class="offer-savings">Save ${formatXOF(savings)}</span>` : ''}`
                                : `<span class="offer-price-now" style="font-size:1rem;color:var(--brown-700);">${escapeHtml(t('priceOnEnquiry'))}</span>`
                            }
                          </div>
                          ${offer.validity ? `<div class="price-sub">${escapeHtml(offer.validity)}</div>` : ''}
                          <div class="product-order-bar">
                            <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
                              ${icons('whatsapp')} <span>${escapeHtml(t('orderOnWa'))}</span>
                            </a>
                          </div>
                        </div>
                      </article>`;
                  })
                  .join('')}
               </div>`
        }
      </div>
    </section>

    ${renderCustomEnquirySection(true)}
  `;
}

function renderContactPage() {
  const biz = state.site.business;
  const del = state.site.delivery;
  const directWa = buildWhatsAppUrl(`Hello ${biz.name}, I would like to ask about placing an order in Abidjan.`);

  return `
    <section class="page-banner">
      <div class="container">
        <span class="eyebrow">${escapeHtml(biz.city)}</span>
        <h1>${escapeHtml(t('contactTitle'))}</h1>
        <p>${escapeHtml(t('contactSubtitle'))}</p>
      </div>
    </section>

    <section class="section">
      <div class="container contact-grid">
        <div style="display:grid;gap:1.4rem;">
          <div class="info-card">
            <h2>Direct Contact</h2>
            <div class="info-list">
              <div class="info-row">
                <strong>WhatsApp Ordering</strong>
                <span>${escapeHtml(biz.whatsappNumber || 'To be confirmed')}</span>
              </div>
              <div class="info-row">
                <strong>Phone</strong>
                <span>${escapeHtml(biz.phoneNumber || 'To be confirmed')}</span>
              </div>
              <div class="info-row">
                <strong>Location</strong>
                <span>${escapeHtml(biz.city)}</span>
              </div>
              ${
                biz.email
                  ? `<div class="info-row"><strong>Email</strong><span>${escapeHtml(biz.email)}</span></div>`
                  : ''
              }
            </div>
            <div class="hero-cta" style="margin-top:1rem;">
              <a href="${directWa}" target="_blank" rel="noopener noreferrer" class="btn btn-wa">
                ${icons('whatsapp')} <span>Chat on WhatsApp</span>
              </a>
            </div>
          </div>

          <div class="info-card">
            <h2>${escapeHtml(t('deliveryHeading'))}</h2>
            <div class="info-list">
              <div class="info-row">
                <strong>Delivery Areas</strong>
                <span>${escapeHtml(del.areas)}</span>
              </div>
              <div class="info-row">
                <strong>Delivery Fees</strong>
                <span>${escapeHtml(del.fees)}</span>
              </div>
              <div class="info-row">
                <strong>Order Lead Time</strong>
                <span>${escapeHtml(del.leadTime)}</span>
              </div>
              <div class="info-row">
                <strong>Operating Hours</strong>
                <span>${escapeHtml(del.hours)}</span>
              </div>
              <div class="info-row">
                <strong>Collection / Pickup</strong>
                <span>${escapeHtml(del.collection)}</span>
              </div>
            </div>
            ${del.statusNote ? `<div class="notice-pill">${escapeHtml(del.statusNote)}</div>` : ''}
          </div>

          <div class="info-card">
            <h2>${escapeHtml(t('socialHeading'))}</h2>
            ${
              biz.instagramUrl || biz.tiktokUrl
                ? `<div class="hero-cta">
                    ${
                      biz.instagramUrl
                        ? `<a href="${escapeHtml(biz.instagramUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">Instagram</a>`
                        : ''
                    }
                    ${
                      biz.tiktokUrl
                        ? `<a href="${escapeHtml(biz.tiktokUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">TikTok</a>`
                        : ''
                    }
                   </div>`
                : `<p style="margin:0;color:var(--brown-700);">${escapeHtml(t('socialComingSoon'))}</p>`
            }
          </div>
        </div>

        <div class="info-card">
          <h2>${escapeHtml(t('sendEnquiryHeading'))}</h2>
          <p style="color:var(--brown-700);margin-top:0;">Fill in your details below and tap "Send via WhatsApp" to start a pre-filled chat with our team.</p>
          <form id="contactWaForm" class="form-stack">
            <div class="field">
              <label for="cName">${escapeHtml(t('yourName'))}</label>
              <input id="cName" name="name" type="text" required placeholder="e.g. Aminata Koné" />
            </div>
            <div class="field">
              <label for="cArea">${escapeHtml(t('neighbourhood'))}</label>
              <input id="cArea" name="area" type="text" placeholder="e.g. Cocody, Marcory, Plateau…" />
            </div>
            <div class="field">
              <label for="cMessage">${escapeHtml(t('yourMessage'))}</label>
              <textarea id="cMessage" name="message" rows="5" required placeholder="e.g. Hi, I'd like 2 boxes of Vanilla Gold cupcakes and 1kg Classic Chin Chin for Saturday."></textarea>
            </div>
            <button type="submit" class="btn btn-wa">
              ${icons('whatsapp')} <span>${escapeHtml(t('sendViaWa'))}</span>
            </button>
          </form>
        </div>
      </div>
    </section>
  `;
}

/* ---------------- ADMIN CMS ---------------- */

function renderImagePickerField(fieldId, currentValue) {
  return `
    <div class="field">
      <label for="${fieldId}">Photo URL or Upload from Device</label>
      <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
        <input id="${fieldId}" type="text" value="${escapeHtml(currentValue || '')}" style="flex:1;min-width:180px;" />
        <label class="btn btn-outline btn-sm" style="cursor:pointer;">
          Upload Photo
          <input type="file" accept="image/png,image/jpeg,image/webp" data-upload-target="${fieldId}" style="display:none;" />
        </label>
      </div>
      <div style="display:flex;gap:0.4rem;flex-wrap:wrap;margin-top:0.5rem;">
        ${BUILTIN_IMAGES.map(
          (img) => `
          <button type="button" class="pill-muted" style="border:1px solid var(--cream-300);cursor:pointer;" data-pick-img="${escapeHtml(img.url)}" data-pick-target="${fieldId}">
            ${escapeHtml(img.label)}
          </button>`
        ).join('')}
      </div>
    </div>
  `;
}

function renderAdminPage() {
  if (!state.adminAuthed) {
    return `
      <section class="page-banner">
        <div class="container">
          <span class="eyebrow">Easy Administration</span>
          <h1>Owner CMS Login</h1>
          <p>Sign in to add, edit, hide, or remove products, update CFA franc (XOF) prices, manage offers, and update contact details.</p>
        </div>
      </section>

      <section class="section">
        <div class="container" style="max-width:480px;">
          <div class="admin-card">
            <h2 style="font-family:var(--font-serif);margin-top:0;">Enter Owner Passcode</h2>
            <form id="adminLoginForm" class="form-stack">
              <div class="field">
                <label for="adminPassInput">Passcode</label>
                <input id="adminPassInput" type="password" required autocomplete="current-password" placeholder="Enter passcode" />
              </div>
              <button type="submit" class="btn btn-dark">Unlock Admin Dashboard</button>
            </form>
            <div class="notice-pill">
              Default handover passcode: <strong>febhaven2026</strong> (you can change it inside Business &amp; Delivery Settings once logged in).
            </div>
          </div>
        </div>
      </section>
    `;
  }

  const tabs = [
    { id: 'products', label: `Products (${state.site.products.length})` },
    { id: 'categories', label: `Categories (${state.site.categories.length})` },
    { id: 'offers', label: `Special Offers (${state.site.offers.length})` },
    { id: 'settings', label: 'Business, About & Delivery' }
  ];

  return `
    <section class="admin-shell">
      <div class="container">
        <div class="admin-header-bar">
          <div>
            <strong style="font-family:var(--font-serif);font-size:1.5rem;display:block;">FEB HAVEN PATISSERIE — Owner Dashboard</strong>
            <span style="font-size:0.86rem;color:var(--gold-300);">Edit your menu, XOF prices, photos, offers, and WhatsApp details anytime.</span>
          </div>
          <div style="display:flex;gap:0.5rem;flex-wrap:wrap;">
            <a href="${routeHref('/products')}" data-link="/products" class="btn btn-primary btn-sm">View Live Menu</a>
            <button type="button" id="adminLogoutBtn" class="btn btn-outline btn-sm" style="color:#fff;border-color:rgba(255,255,255,0.35);">Sign Out</button>
          </div>
        </div>

        <div class="admin-tabs">
          ${tabs
            .map(
              (tab) =>
                `<button type="button" class="admin-tab ${state.adminTab === tab.id ? 'active' : ''}" data-admin-tab="${tab.id}">${escapeHtml(tab.label)}</button>`
            )
            .join('')}
        </div>

        ${
          state.staticMode
            ? `<div class="notice-pill" style="margin-bottom:1rem;">
                <strong>GitHub Pages Static Mode:</strong> Admin changes preview and save inside this browser. Use <em>Download Menu Backup (JSON)</em> in <strong>Business, About &amp; Delivery</strong> to update <code>data/site-data.json</code> on GitHub for all visitors.
               </div>`
            : state.site._meta?.storageMode === 'ephemeral'
            ? `<div class="notice-pill" style="margin-bottom:1rem;">
                <strong>Cloud Sync Note:</strong> Running in serverless preview mode without a connected KV database. Admin edits work in this session, and you can download a backup JSON in <em>Business, About &amp; Delivery</em> or connect <strong>Upstash Redis / Vercel KV</strong> for permanent live edits.
               </div>`
            : ''
        }

        ${state.adminTab === 'products' ? renderAdminProductsTab() : ''}
        ${state.adminTab === 'categories' ? renderAdminCategoriesTab() : ''}
        ${state.adminTab === 'offers' ? renderAdminOffersTab() : ''}
        ${state.adminTab === 'settings' ? renderAdminSettingsTab() : ''}
      </div>
    </section>
  `;
}

function renderAdminProductsTab() {
  const categories = state.site.categories || [];
  const draft = state.draftProduct;

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1rem;">
      <h2 style="font-family:var(--font-serif);margin:0;">Product Catalogue</h2>
      <button type="button" class="btn btn-primary btn-sm" id="addNewProductBtn">+ Add New Product</button>
    </div>

    ${
      draft
        ? `<div class="admin-card" style="border-color:var(--gold-500);">
            <h3 style="font-family:var(--font-serif);margin-top:0;">${state.editingProductId ? 'Edit Product' : 'New Product'}</h3>
            <form id="productEditorForm" class="form-stack">
              <div class="admin-grid-2">
                <div class="field">
                  <label for="pName">Product Name</label>
                  <input id="pName" type="text" required value="${escapeHtml(draft.name)}" />
                </div>
                <div class="field">
                  <label for="pCat">Category</label>
                  <select id="pCat">
                    ${categories
                      .map(
                        (c) =>
                          `<option value="${escapeHtml(c.id)}" ${draft.categoryId === c.id ? 'selected' : ''}>${escapeHtml(c.name)}</option>`
                      )
                      .join('')}
                  </select>
                </div>
              </div>
              <div class="field">
                <label for="pDesc">Short Description</label>
                <textarea id="pDesc" rows="2" required>${escapeHtml(draft.description)}</textarea>
              </div>
              ${renderImagePickerField('pImg', draft.image)}
              <div style="display:flex;gap:1.5rem;flex-wrap:wrap;">
                <label class="switch-row">
                  <input id="pVisible" type="checkbox" ${draft.visible !== false ? 'checked' : ''} />
                  <span>Visible on website</span>
                </label>
                <label class="switch-row">
                  <input id="pFeatured" type="checkbox" ${draft.featured ? 'checked' : ''} />
                  <span>Feature on Home page</span>
                </label>
              </div>
              <div>
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.5rem;">
                  <strong style="font-size:0.88rem;">Sizes / Pack Options &amp; Prices (XOF / FCFA)</strong>
                  <button type="button" class="btn btn-outline btn-sm" id="addOptionRowBtn">+ Add Option</button>
                </div>
                ${(draft.options || [])
                  .map(
                    (opt, idx) => `
                  <div class="option-editor-row">
                    <input type="text" data-opt-label="${idx}" value="${escapeHtml(opt.label)}" placeholder="e.g. Box of 6" required />
                    <input type="number" min="0" step="50" data-opt-price="${idx}" value="${Number(opt.price) || 0}" placeholder="Price XOF" required />
                    <button type="button" class="btn btn-danger btn-sm" data-remove-opt="${idx}">Remove</button>
                  </div>`
                  )
                  .join('')}
              </div>
              <div style="display:flex;gap:0.6rem;flex-wrap:wrap;">
                <button type="submit" class="btn btn-dark">Save Product</button>
                <button type="button" class="btn btn-outline" id="cancelProductEditBtn">Cancel</button>
              </div>
            </form>
          </div>`
        : ''
    }

    <div>
      ${state.site.products
        .map((p) => {
          const cat = categories.find((c) => c.id === p.categoryId);
          const minPrice = Math.min(...(p.options || [{ price: 0 }]).map((o) => Number(o.price) || 0));
          return `
            <div class="admin-item-row">
              <img src="${escapeHtml(assetUrl(p.image))}" alt="${escapeHtml(p.name)}" class="admin-thumb" />
              <div>
                <div style="display:flex;gap:0.4rem;flex-wrap:wrap;align-items:center;margin-bottom:0.25rem;">
                  <strong>${escapeHtml(p.name)}</strong>
                  <span class="pill-gold">${escapeHtml(cat ? cat.name : p.categoryId)}</span>
                  ${p.featured ? '<span class="pill-gold">Featured</span>' : ''}
                  ${p.visible === false ? '<span class="pill-muted">Hidden</span>' : ''}
                </div>
                <div style="font-size:0.86rem;color:var(--brown-700);">
                  ${shouldShowPrice(minPrice) ? `From <strong>${formatXOF(minPrice)}</strong> &bull; ` : ''}${(p.options || []).length} option(s)
                </div>
              </div>
              <div class="admin-row-actions">
                <button type="button" class="btn btn-outline btn-sm" data-toggle-prod-vis="${escapeHtml(p.id)}">
                  ${p.visible === false ? 'Show' : 'Hide'}
                </button>
                <button type="button" class="btn btn-dark btn-sm" data-edit-prod="${escapeHtml(p.id)}">Edit</button>
                <button type="button" class="btn btn-danger btn-sm" data-del-prod="${escapeHtml(p.id)}">Delete</button>
              </div>
            </div>`;
        })
        .join('')}
    </div>
  `;
}

function renderAdminCategoriesTab() {
  const cats = state.site.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0));
  const draft = state.draftCategory;

  return `
    <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1rem;">
      <h2 style="font-family:var(--font-serif);margin:0;">Product Categories</h2>
      <button type="button" class="btn btn-primary btn-sm" id="addNewCategoryBtn">+ Add Category</button>
    </div>

    ${
      draft
        ? `<div class="admin-card" style="border-color:var(--gold-500);">
            <h3 style="font-family:var(--font-serif);margin-top:0;">${state.editingCategoryId ? 'Edit Category' : 'New Category'}</h3>
            <form id="categoryEditorForm" class="form-stack">
              <div class="field">
                <label for="catName">Category Name</label>
                <input id="catName" type="text" required value="${escapeHtml(draft.name)}" placeholder="e.g. Meat Pies, Pastries, Small Chops" />
              </div>
              <div class="field">
                <label for="catDesc">Description</label>
                <textarea id="catDesc" rows="2">${escapeHtml(draft.description || '')}</textarea>
              </div>
              <label class="switch-row">
                <input id="catVisible" type="checkbox" ${draft.visible !== false ? 'checked' : ''} />
                <span>Visible on Menu</span>
              </label>
              <div style="display:flex;gap:0.6rem;">
                <button type="submit" class="btn btn-dark">Save Category</button>
                <button type="button" class="btn btn-outline" id="cancelCategoryEditBtn">Cancel</button>
              </div>
            </form>
          </div>`
        : ''
    }

    <div>
      ${cats
        .map(
          (c) => `
        <div class="admin-item-row" style="grid-template-columns:1fr auto;">
          <div>
            <div style="display:flex;gap:0.45rem;align-items:center;margin-bottom:0.2rem;">
              <strong>${escapeHtml(c.name)}</strong>
              ${c.visible === false ? '<span class="pill-muted">Hidden</span>' : '<span class="pill-gold">Visible</span>'}
            </div>
            <div style="font-size:0.86rem;color:var(--brown-700);">${escapeHtml(c.description || '')}</div>
          </div>
          <div class="admin-row-actions">
            <button type="button" class="btn btn-dark btn-sm" data-edit-cat="${escapeHtml(c.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-cat="${escapeHtml(c.id)}">Delete</button>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

function renderAdminOffersTab() {
  const cfg = state.site.offersConfig;
  const draft = state.draftOffer;

  return `
    <div class="admin-card">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;">
        <div>
          <h2 style="font-family:var(--font-serif);margin:0;">Special Offers Visibility</h2>
          <p style="margin:0.25rem 0 0;font-size:0.88rem;color:var(--brown-700);">Uncheck to hide the Special Offers page &amp; Home teaser whenever there is no active promotion.</p>
        </div>
        <label class="switch-row">
          <input id="toggleOffersEnabled" type="checkbox" ${cfg.enabled ? 'checked' : ''} />
          <span>Show Special Offers on Site</span>
        </label>
      </div>
    </div>

    <div style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1rem;">
      <h2 style="font-family:var(--font-serif);margin:0;">Promotions &amp; Bundles</h2>
      <button type="button" class="btn btn-primary btn-sm" id="addNewOfferBtn">+ Add Special Offer</button>
    </div>

    ${
      draft
        ? `<div class="admin-card" style="border-color:var(--gold-500);">
            <h3 style="font-family:var(--font-serif);margin-top:0;">${state.editingOfferId ? 'Edit Offer' : 'New Special Offer'}</h3>
            <form id="offerEditorForm" class="form-stack">
              <div class="admin-grid-2">
                <div class="field">
                  <label for="oTitle">Offer Title</label>
                  <input id="oTitle" type="text" required value="${escapeHtml(draft.title)}" />
                </div>
                <div class="field">
                  <label for="oBadge">Badge Label</label>
                  <input id="oBadge" type="text" value="${escapeHtml(draft.badge || '')}" placeholder="e.g. Weekend Bundle" />
                </div>
              </div>
              <div class="field">
                <label for="oDesc">Offer Description</label>
                <textarea id="oDesc" rows="2" required>${escapeHtml(draft.description)}</textarea>
              </div>
              <div class="admin-grid-2">
                <div class="field">
                  <label for="oPrice">Promo Price (XOF)</label>
                  <input id="oPrice" type="number" min="0" step="50" required value="${Number(draft.price) || 0}" />
                </div>
                <div class="field">
                  <label for="oOrigPrice">Original Price (XOF, optional)</label>
                  <input id="oOrigPrice" type="number" min="0" step="50" value="${Number(draft.originalPrice) || 0}" />
                </div>
              </div>
              <div class="field">
                <label for="oValidity">Validity / Order Note</label>
                <input id="oValidity" type="text" value="${escapeHtml(draft.validity || '')}" />
              </div>
              ${renderImagePickerField('oImg', draft.image)}
              <label class="switch-row">
                <input id="oVisible" type="checkbox" ${draft.visible !== false ? 'checked' : ''} />
                <span>Visible when Offers section is enabled</span>
              </label>
              <div style="display:flex;gap:0.6rem;">
                <button type="submit" class="btn btn-dark">Save Offer</button>
                <button type="button" class="btn btn-outline" id="cancelOfferEditBtn">Cancel</button>
              </div>
            </form>
          </div>`
        : ''
    }

    <div>
      ${state.site.offers
        .map(
          (o) => `
        <div class="admin-item-row">
          <img src="${escapeHtml(assetUrl(o.image))}" alt="${escapeHtml(o.title)}" class="admin-thumb" />
          <div>
            <div style="display:flex;gap:0.45rem;align-items:center;flex-wrap:wrap;margin-bottom:0.2rem;">
              <strong>${escapeHtml(o.title)}</strong>
              ${o.badge ? `<span class="pill-gold">${escapeHtml(o.badge)}</span>` : ''}
              ${o.visible === false ? '<span class="pill-muted">Hidden</span>' : ''}
            </div>
            <div style="font-size:0.86rem;color:var(--brown-700);">${shouldShowPrice(o.price) ? formatXOF(o.price) : 'Price on WhatsApp'}</div>
          </div>
          <div class="admin-row-actions">
            <button type="button" class="btn btn-outline btn-sm" data-toggle-offer-vis="${escapeHtml(o.id)}">
              ${o.visible === false ? 'Show' : 'Hide'}
            </button>
            <button type="button" class="btn btn-dark btn-sm" data-edit-offer="${escapeHtml(o.id)}">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" data-del-offer="${escapeHtml(o.id)}">Delete</button>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;
}

function renderAdminSettingsTab() {
  const biz = state.site.business;
  const about = state.site.about;
  const del = state.site.delivery;
  const co = state.site.customOrder || { heading: '', question: '', body: '', closing: '' };

  return `
    <form id="settingsEditorForm" class="form-stack">
      <div class="admin-card">
        <h2 style="font-family:var(--font-serif);margin-top:0;">Brand, Pricing &amp; Contact Details</h2>
        <div class="admin-grid-2">
          <div class="field">
            <label for="sBizName">Business Name</label>
            <input id="sBizName" type="text" required value="${escapeHtml(biz.name)}" />
          </div>
          <div class="field">
            <label for="sSlogan">Brand Slogan</label>
            <input id="sSlogan" type="text" required value="${escapeHtml(biz.slogan)}" />
          </div>
          <div class="field">
            <label for="sWa">WhatsApp Number (with country code, e.g. +225...)</label>
            <input id="sWa" type="text" required value="${escapeHtml(biz.whatsappNumber)}" />
          </div>
          <div class="field">
            <label for="sPhone">Display Phone Number</label>
            <input id="sPhone" type="text" value="${escapeHtml(biz.phoneNumber)}" />
          </div>
          <div class="field">
            <label for="sIg">Instagram URL (leave empty if not ready)</label>
            <input id="sIg" type="url" value="${escapeHtml(biz.instagramUrl || '')}" placeholder="https://instagram.com/..." />
          </div>
          <div class="field">
            <label for="sTt">TikTok URL (leave empty if not ready)</label>
            <input id="sTt" type="url" value="${escapeHtml(biz.tiktokUrl || '')}" placeholder="https://tiktok.com/@..." />
          </div>
        </div>
        <div style="margin-top:0.9rem;">
          <label class="switch-row">
            <input id="sShowPrices" type="checkbox" ${biz.showPrices !== false ? 'checked' : ''} />
            <span>Show prices in CFA francs (XOF) on website (uncheck for "Price confirmed on WhatsApp")</span>
          </label>
        </div>
        <div class="field" style="margin-top:0.85rem;">
          <label for="sHeroTitle">Home Hero Headline</label>
          <input id="sHeroTitle" type="text" required value="${escapeHtml(biz.heroTitle)}" />
        </div>
        <div class="field" style="margin-top:0.85rem;">
          <label for="sHeroSub">Home Hero Subtitle</label>
          <textarea id="sHeroSub" rows="2">${escapeHtml(biz.heroSubtitle)}</textarea>
        </div>
      </div>

      <div class="admin-card">
        <h2 style="font-family:var(--font-serif);margin-top:0;">Custom Cravings (&ldquo;Looking for Something Else?&rdquo;)</h2>
        <div class="form-stack">
          <div class="field">
            <label for="sCustomHead">Section Heading</label>
            <input id="sCustomHead" type="text" value="${escapeHtml(co.heading)}" />
          </div>
          <div class="field">
            <label for="sCustomQuestion">Lead Question</label>
            <input id="sCustomQuestion" type="text" value="${escapeHtml(co.question)}" />
          </div>
          <div class="field">
            <label for="sCustomBody">Message</label>
            <textarea id="sCustomBody" rows="2">${escapeHtml(co.body)}</textarea>
          </div>
          <div class="field">
            <label for="sCustomClose">Closing Line</label>
            <input id="sCustomClose" type="text" value="${escapeHtml(co.closing)}" />
          </div>
        </div>
      </div>

      <div class="admin-card">
        <h2 style="font-family:var(--font-serif);margin-top:0;">About Us Content</h2>
        <div class="form-stack">
          <div class="field">
            <label for="sAboutHeading">Heading</label>
            <input id="sAboutHeading" type="text" value="${escapeHtml(about.heading)}" />
          </div>
          <div class="field">
            <label for="sAboutStory">Business Story</label>
            <textarea id="sAboutStory" rows="3">${escapeHtml(about.story)}</textarea>
          </div>
          <div class="field">
            <label for="sAboutOffer">What We Offer</label>
            <textarea id="sAboutOffer" rows="2">${escapeHtml(about.offerSummary)}</textarea>
          </div>
          <div class="field">
            <label for="sAboutCommit">Commitment to Customers</label>
            <textarea id="sAboutCommit" rows="2">${escapeHtml(about.commitment)}</textarea>
          </div>
        </div>
      </div>

      <div class="admin-card">
        <h2 style="font-family:var(--font-serif);margin-top:0;">Delivery &amp; Service Information</h2>
        <div class="form-stack">
          <div class="field">
            <label for="sDelAreas">Delivery Areas (Abidjan)</label>
            <input id="sDelAreas" type="text" value="${escapeHtml(del.areas)}" />
          </div>
          <div class="field">
            <label for="sDelFees">Delivery Fees</label>
            <input id="sDelFees" type="text" value="${escapeHtml(del.fees)}" />
          </div>
          <div class="field">
            <label for="sDelLead">Order Lead Time</label>
            <input id="sDelLead" type="text" value="${escapeHtml(del.leadTime)}" />
          </div>
          <div class="field">
            <label for="sDelHours">Operating Hours</label>
            <input id="sDelHours" type="text" value="${escapeHtml(del.hours)}" />
          </div>
          <div class="field">
            <label for="sDelCollect">Collection / Pickup Info</label>
            <input id="sDelCollect" type="text" value="${escapeHtml(del.collection)}" />
          </div>
          <div class="field">
            <label for="sDelNote">Notice Banner (clear if final info is confirmed)</label>
            <input id="sDelNote" type="text" value="${escapeHtml(del.statusNote || '')}" />
          </div>
        </div>
      </div>

      <div class="admin-card">
        <h2 style="font-family:var(--font-serif);margin-top:0;">Security &amp; Menu Backup</h2>
        <div class="field" style="margin-bottom:1rem;">
          <label for="sNewPass">Change Owner Passcode (leave blank to keep current)</label>
          <input id="sNewPass" type="password" minlength="4" placeholder="New passcode (min 4 characters)" />
        </div>
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;align-items:center;">
          <button type="button" class="btn btn-outline btn-sm" id="exportSiteJsonBtn">Download Menu Backup (JSON)</button>
          <label class="btn btn-outline btn-sm" style="cursor:pointer;">
            Restore from Backup JSON
            <input type="file" accept="application/json,.json" id="importSiteJsonInput" style="display:none;" />
          </label>
        </div>
      </div>

      <div>
        <button type="submit" class="btn btn-primary">Save All Business &amp; Delivery Settings</button>
      </div>
    </form>
  `;
}

function renderFooter() {
  const biz = state.site.business;
  const offersVisible = hasActiveOffers();
  const waUrl = buildWhatsAppUrl(`Hello ${biz.name}, I would like to place an order.`);

  return `
    <footer class="site-footer">
      <div class="container">
        <div class="footer-grid">
          <div>
            <div class="footer-brand">
              <img src="${assetUrl('/images/logo.png')}" alt="${escapeHtml(biz.name)}" />
              <div>
                <strong style="display:block;font-family:var(--font-serif);font-size:1.3rem;color:var(--gold-300);">${escapeHtml(biz.name)}</strong>
                <span style="font-size:0.78rem;letter-spacing:0.14em;color:var(--cream-300);">${escapeHtml(biz.slogan)}</span>
              </div>
            </div>
            <p style="margin:0;color:var(--cream-300);font-size:0.92rem;max-width:38ch;">
              ${escapeHtml(biz.tagline)}
            </p>
          </div>

          <div class="footer-col">
            <h4>${escapeHtml(t('footerNav'))}</h4>
            <div class="footer-links">
              <a href="${routeHref('/')}" data-link="/">${escapeHtml(t('navHome'))}</a>
              <a href="${routeHref('/about')}" data-link="/about">${escapeHtml(t('navAbout'))}</a>
              <a href="${routeHref('/products')}" data-link="/products">${escapeHtml(t('navProducts'))}</a>
              ${offersVisible ? `<a href="${routeHref('/offers')}" data-link="/offers">${escapeHtml(t('navOffers'))}</a>` : ''}
              <a href="${routeHref('/contact')}" data-link="/contact">${escapeHtml(t('navContact'))}</a>
              <a href="${routeHref('/admin')}" data-link="/admin">${escapeHtml(t('navAdmin'))}</a>
            </div>
          </div>

          <div class="footer-col">
            <h4>${escapeHtml(t('footerConnect'))}</h4>
            <div class="footer-links">
              <span>${escapeHtml(biz.city)}</span>
              <span>WhatsApp: ${escapeHtml(biz.whatsappNumber)}</span>
              <a href="${waUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--gold-300);font-weight:600;">
                ${escapeHtml(t('orderOnWa'))} &rarr;
              </a>
            </div>
          </div>
        </div>

        <div class="footer-bottom">
          <span>&copy; ${new Date().getFullYear()} ${escapeHtml(biz.name)} &mdash; ${escapeHtml(biz.slogan)}</span>
          <span>${biz.showPrices !== false ? 'Currency: CFA Francs (XOF)' : 'Ordering &amp; Pricing via WhatsApp'}</span>
        </div>
      </div>
    </footer>
  `;
}

function renderFloatingWa() {
  if (state.route === '/admin') return '';
  const biz = state.site.business;
  const waUrl = buildWhatsAppUrl(`Hello ${biz.name}, I would like to place an order.`);
  return `
    <a href="${waUrl}" target="_blank" rel="noopener noreferrer" class="floating-wa" aria-label="${escapeHtml(t('orderOnWa'))}">
      ${icons('whatsapp')}
      <span>${escapeHtml(t('orderOnWa'))}</span>
    </a>
  `;
}

function renderLightbox() {
  if (!state.lightbox) return '';
  return `
    <div class="modal-backdrop" id="lightboxBackdrop" role="dialog" aria-modal="true">
      <div class="modal-card">
        <button type="button" class="modal-close" id="closeLightboxBtn" aria-label="Close">&times;</button>
        <img src="${escapeHtml(state.lightbox.src)}" alt="${escapeHtml(state.lightbox.title)}" style="width:100%;border-radius:10px;max-height:72vh;object-fit:contain;" />
        <p style="margin:0.75rem 0 0;font-family:var(--font-serif);font-size:1.35rem;font-weight:700;">${escapeHtml(state.lightbox.title)}</p>
      </div>
    </div>
  `;
}

function render() {
  const root = document.getElementById('app');
  if (!state.site) return;

  let pageHtml = '';
  if (state.route === '/') pageHtml = renderHomePage();
  else if (state.route === '/about') pageHtml = renderAboutPage();
  else if (state.route === '/products') pageHtml = renderProductsPage();
  else if (state.route === '/offers') pageHtml = renderOffersPage();
  else if (state.route === '/contact') pageHtml = renderContactPage();
  else if (state.route === '/admin') pageHtml = renderAdminPage();

  root.innerHTML = `
    ${renderHeader()}
    <main id="main-content">${pageHtml}</main>
    ${renderFooter()}
    ${renderFloatingWa()}
    ${renderLightbox()}
    ${state.toast ? `<div class="toast ${state.toast.type}" role="status">${escapeHtml(state.toast.message)}</div>` : ''}
  `;
}

async function persistSite(extraPayload = {}) {
  const payload = {
    business: state.site.business,
    about: state.site.about,
    customOrder: state.site.customOrder,
    delivery: state.site.delivery,
    offersConfig: state.site.offersConfig,
    offers: state.site.offers,
    categories: state.site.categories,
    products: state.site.products,
    ...extraPayload
  };

  if (state.staticMode) {
    if (extraPayload.newPasscode) {
      localStorage.setItem(STATIC_PASS_HASH_KEY, await sha256Hex(extraPayload.newPasscode));
    }
    const cleanSite = { ...payload };
    delete cleanSite.newPasscode;
    localStorage.setItem(STATIC_SITE_KEY, JSON.stringify(cleanSite));
    state.site = cleanSite;
    return;
  }

  const res = await fetch('/api/site', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Could not save changes.');
  }
  const data = await res.json();
  state.site = data.site;
}

async function compressImageToDataUrl(file) {
  const rawUrl = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 960;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      resolve(canvas.toDataURL('image/jpeg', 0.84));
    };
    img.onerror = () => resolve(rawUrl);
    img.src = rawUrl;
  });
}

async function handleImageUpload(file, targetInputId) {
  if (!file) return;
  if (file.size > 10 * 1024 * 1024) {
    showToast('Please choose an image smaller than 10 MB.', 'error');
    return;
  }
  const dataUrl = await compressImageToDataUrl(file);

  if (state.staticMode) {
    const inputEl = document.getElementById(targetInputId);
    if (inputEl) inputEl.value = dataUrl;
    showToast('Photo prepared cleanly!', 'success');
    return;
  }

  const res = await fetch('/api/upload', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename: file.name, dataUrl })
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    showToast(result.error || 'Photo upload failed.', 'error');
    return;
  }
  const inputEl = document.getElementById(targetInputId);
  if (inputEl) inputEl.value = result.url;
  showToast('Photo uploaded cleanly!', 'success');
}

function attachEvents() {
  const root = document.getElementById('app');

  root.addEventListener('click', async (e) => {
    const link = e.target.closest('[data-link]');
    if (link) {
      e.preventDefault();
      navigate(link.getAttribute('data-link'));
      return;
    }

    if (e.target.closest('#mobileMenuBtn')) {
      state.mobileNavOpen = !state.mobileNavOpen;
      render();
      return;
    }

    if (e.target.closest('#langToggle')) {
      state.lang = state.lang === 'en' ? 'fr' : 'en';
      localStorage.setItem('fh_lang', state.lang);
      render();
      return;
    }

    const optBtn = e.target.closest('[data-select-opt]');
    if (optBtn) {
      const pid = optBtn.getAttribute('data-select-opt');
      const idx = Number(optBtn.getAttribute('data-opt-idx'));
      state.selectedOptionByProduct[pid] = idx;
      render();
      return;
    }

    const qtyBtn = e.target.closest('[data-qty-delta]');
    if (qtyBtn) {
      const pid = qtyBtn.getAttribute('data-qty-delta');
      const delta = Number(qtyBtn.getAttribute('data-delta'));
      state.qtyByProduct[pid] = Math.max(1, getQty(pid) + delta);
      render();
      return;
    }

    const catBtn = e.target.closest('[data-cat-filter]');
    if (catBtn) {
      state.menuCategory = catBtn.getAttribute('data-cat-filter');
      render();
      return;
    }

    if (e.target.closest('#resetMenuFilterBtn')) {
      state.menuCategory = 'all';
      state.menuSearch = '';
      render();
      return;
    }

    const zoomEl = e.target.closest('[data-zoom-img]');
    if (zoomEl) {
      state.lightbox = {
        src: zoomEl.getAttribute('data-zoom-img'),
        title: zoomEl.getAttribute('data-zoom-title')
      };
      render();
      return;
    }

    if (e.target.id === 'lightboxBackdrop' || e.target.closest('#closeLightboxBtn')) {
      state.lightbox = null;
      render();
      return;
    }

    // Admin actions
    const tabBtn = e.target.closest('[data-admin-tab]');
    if (tabBtn) {
      state.adminTab = tabBtn.getAttribute('data-admin-tab');
      render();
      return;
    }

    if (e.target.closest('#adminLogoutBtn')) {
      if (state.staticMode) {
        sessionStorage.removeItem(STATIC_AUTH_KEY);
      } else {
        await fetch('/api/admin/logout', { method: 'POST' }).catch(() => null);
      }
      state.adminAuthed = false;
      showToast('Signed out of Owner Dashboard.');
      return;
    }

    const pickImgBtn = e.target.closest('[data-pick-img]');
    if (pickImgBtn) {
      const targetId = pickImgBtn.getAttribute('data-pick-target');
      const input = document.getElementById(targetId);
      if (input) input.value = pickImgBtn.getAttribute('data-pick-img');
      return;
    }

    if (e.target.closest('#addNewProductBtn')) {
      const firstCat = state.site.categories[0]?.id || 'cupcakes';
      state.editingProductId = null;
      state.draftProduct = {
        id: `prod-${Date.now()}`,
        categoryId: firstCat,
        name: '',
        description: '',
        image: '/images/cupcake-vanilla-gold.jpg',
        featured: false,
        visible: true,
        options: [{ label: 'Standard Pack', price: 3000 }]
      };
      render();
      return;
    }

    if (e.target.closest('#cancelProductEditBtn')) {
      state.editingProductId = null;
      state.draftProduct = null;
      render();
      return;
    }

    if (e.target.closest('#addOptionRowBtn') && state.draftProduct) {
      syncDraftProductFromDom();
      state.draftProduct.options.push({ label: 'New Option', price: 2500 });
      render();
      return;
    }

    const remOptBtn = e.target.closest('[data-remove-opt]');
    if (remOptBtn && state.draftProduct) {
      syncDraftProductFromDom();
      const idx = Number(remOptBtn.getAttribute('data-remove-opt'));
      if (state.draftProduct.options.length > 1) {
        state.draftProduct.options.splice(idx, 1);
      } else {
        showToast('A product must keep at least one price option.', 'error');
      }
      render();
      return;
    }

    const editProdBtn = e.target.closest('[data-edit-prod]');
    if (editProdBtn) {
      const id = editProdBtn.getAttribute('data-edit-prod');
      const prod = state.site.products.find((p) => p.id === id);
      if (prod) {
        state.editingProductId = id;
        state.draftProduct = JSON.parse(JSON.stringify(prod));
        render();
      }
      return;
    }

    const toggleProdBtn = e.target.closest('[data-toggle-prod-vis]');
    if (toggleProdBtn) {
      const id = toggleProdBtn.getAttribute('data-toggle-prod-vis');
      const prod = state.site.products.find((p) => p.id === id);
      if (prod) {
        prod.visible = prod.visible === false;
        try {
          await persistSite();
          showToast(`Product is now ${prod.visible ? 'visible' : 'hidden'}.`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
      return;
    }

    const delProdBtn = e.target.closest('[data-del-prod]');
    if (delProdBtn) {
      const id = delProdBtn.getAttribute('data-del-prod');
      if (!window.confirm('Delete this product from your catalogue?')) return;
      state.site.products = state.site.products.filter((p) => p.id !== id);
      try {
        await persistSite();
        showToast('Product deleted.');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Categories
    if (e.target.closest('#addNewCategoryBtn')) {
      state.editingCategoryId = null;
      state.draftCategory = {
        id: `cat-${Date.now()}`,
        name: '',
        description: '',
        visible: true,
        order: state.site.categories.length + 1
      };
      render();
      return;
    }

    if (e.target.closest('#cancelCategoryEditBtn')) {
      state.editingCategoryId = null;
      state.draftCategory = null;
      render();
      return;
    }

    const editCatBtn = e.target.closest('[data-edit-cat]');
    if (editCatBtn) {
      const id = editCatBtn.getAttribute('data-edit-cat');
      const cat = state.site.categories.find((c) => c.id === id);
      if (cat) {
        state.editingCategoryId = id;
        state.draftCategory = JSON.parse(JSON.stringify(cat));
        render();
      }
      return;
    }

    const delCatBtn = e.target.closest('[data-del-cat]');
    if (delCatBtn) {
      const id = delCatBtn.getAttribute('data-del-cat');
      const hasProducts = state.site.products.some((p) => p.categoryId === id);
      if (hasProducts) {
        showToast('Move or delete products in this category first.', 'error');
        return;
      }
      if (!window.confirm('Delete this category?')) return;
      state.site.categories = state.site.categories.filter((c) => c.id !== id);
      try {
        await persistSite();
        showToast('Category deleted.');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    // Offers
    if (e.target.closest('#addNewOfferBtn')) {
      state.editingOfferId = null;
      state.draftOffer = {
        id: `offer-${Date.now()}`,
        title: '',
        badge: 'Special Offer',
        description: '',
        price: 5000,
        originalPrice: 6000,
        validity: '',
        image: '/images/hero-patisserie.jpg',
        visible: true
      };
      render();
      return;
    }

    if (e.target.closest('#cancelOfferEditBtn')) {
      state.editingOfferId = null;
      state.draftOffer = null;
      render();
      return;
    }

    const editOfferBtn = e.target.closest('[data-edit-offer]');
    if (editOfferBtn) {
      const id = editOfferBtn.getAttribute('data-edit-offer');
      const offer = state.site.offers.find((o) => o.id === id);
      if (offer) {
        state.editingOfferId = id;
        state.draftOffer = JSON.parse(JSON.stringify(offer));
        render();
      }
      return;
    }

    const toggleOfferBtn = e.target.closest('[data-toggle-offer-vis]');
    if (toggleOfferBtn) {
      const id = toggleOfferBtn.getAttribute('data-toggle-offer-vis');
      const offer = state.site.offers.find((o) => o.id === id);
      if (offer) {
        offer.visible = offer.visible === false;
        try {
          await persistSite();
          showToast(`Offer is now ${offer.visible ? 'visible' : 'hidden'}.`);
        } catch (err) {
          showToast(err.message, 'error');
        }
      }
      return;
    }

    if (e.target.closest('#exportSiteJsonBtn')) {
      const exportObj = { ...state.site };
      delete exportObj._meta;
      const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'feb-haven-site-data.json';
      a.click();
      URL.revokeObjectURL(url);
      showToast('Backup JSON downloaded.');
      return;
    }

    const delOfferBtn = e.target.closest('[data-del-offer]');
    if (delOfferBtn) {
      const id = delOfferBtn.getAttribute('data-del-offer');
      if (!window.confirm('Delete this special offer?')) return;
      state.site.offers = state.site.offers.filter((o) => o.id !== id);
      try {
        await persistSite();
        showToast('Offer deleted.');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  root.addEventListener('input', (e) => {
    if (e.target.id === 'menuSearchInput') {
      const pos = e.target.selectionStart;
      state.menuSearch = e.target.value;
      render();
      const restored = document.getElementById('menuSearchInput');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(pos, pos);
      }
    }
  });

  root.addEventListener('change', async (e) => {
    if (e.target.matches('[data-upload-target]')) {
      const targetId = e.target.getAttribute('data-upload-target');
      const file = e.target.files?.[0];
      await handleImageUpload(file, targetId);
      return;
    }

    if (e.target.id === 'importSiteJsonInput') {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!parsed.business || !Array.isArray(parsed.products) || !Array.isArray(parsed.categories)) {
          showToast('Invalid menu backup file.', 'error');
          return;
        }
        state.site = { ...state.site, ...parsed };
        await persistSite();
        showToast('Backup restored and saved!');
      } catch (err) {
        showToast('Could not import backup JSON.', 'error');
      }
      return;
    }

    if (e.target.id === 'toggleOffersEnabled') {
      state.site.offersConfig.enabled = e.target.checked;
      try {
        await persistSite();
        showToast(
          state.site.offersConfig.enabled
            ? 'Special Offers section is now visible.'
            : 'Special Offers section is now hidden from customers.'
        );
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });

  root.addEventListener('submit', async (e) => {
    e.preventDefault();

    if (e.target.id === 'contactWaForm') {
      const name = document.getElementById('cName').value.trim();
      const area = document.getElementById('cArea').value.trim();
      const msg = document.getElementById('cMessage').value.trim();
      const biz = state.site.business.name;
      const lines = [
        `Hello ${biz}!`,
        `Name: ${name}`,
        area ? `Area in Abidjan: ${area}` : '',
        `Enquiry: ${msg}`
      ].filter(Boolean);
      window.open(buildWhatsAppUrl(lines.join('\n')), '_blank', 'noopener,noreferrer');
      return;
    }

    if (e.target.id === 'adminLoginForm') {
      const passcode = document.getElementById('adminPassInput').value;
      if (state.staticMode) {
        const expectedHash = localStorage.getItem(STATIC_PASS_HASH_KEY) || DEFAULT_PASS_HASH;
        const enteredHash = await sha256Hex(passcode);
        if (enteredHash !== expectedHash) {
          showToast('Incorrect passcode. Please try again.', 'error');
          return;
        }
        sessionStorage.setItem(STATIC_AUTH_KEY, '1');
        state.adminAuthed = true;
        showToast('Welcome to the Owner Dashboard!');
        return;
      }

      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode })
      });
      if (!res.ok) {
        showToast('Incorrect passcode. Please try again.', 'error');
        return;
      }
      state.adminAuthed = true;
      showToast('Welcome to the Owner Dashboard!');
      return;
    }

    if (e.target.id === 'productEditorForm' && state.draftProduct) {
      syncDraftProductFromDom();
      const saved = state.draftProduct;
      if (state.editingProductId) {
        state.site.products = state.site.products.map((p) => (p.id === state.editingProductId ? saved : p));
      } else {
        state.site.products.unshift(saved);
      }
      try {
        await persistSite();
        state.editingProductId = null;
        state.draftProduct = null;
        showToast('Product saved!');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    if (e.target.id === 'categoryEditorForm' && state.draftCategory) {
      const name = document.getElementById('catName').value.trim();
      const description = document.getElementById('catDesc').value.trim();
      const visible = document.getElementById('catVisible').checked;
      const slug =
        state.editingCategoryId ||
        name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') ||
        `cat-${Date.now()}`;
      const saved = { ...state.draftCategory, id: slug, name, description, visible };
      if (state.editingCategoryId) {
        state.site.categories = state.site.categories.map((c) => (c.id === state.editingCategoryId ? saved : c));
      } else {
        state.site.categories.push(saved);
      }
      try {
        await persistSite();
        state.editingCategoryId = null;
        state.draftCategory = null;
        showToast('Category saved!');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    if (e.target.id === 'offerEditorForm' && state.draftOffer) {
      const saved = {
        ...state.draftOffer,
        title: document.getElementById('oTitle').value.trim(),
        badge: document.getElementById('oBadge').value.trim(),
        description: document.getElementById('oDesc').value.trim(),
        price: Number(document.getElementById('oPrice').value) || 0,
        originalPrice: Number(document.getElementById('oOrigPrice').value) || 0,
        validity: document.getElementById('oValidity').value.trim(),
        image: document.getElementById('oImg').value.trim() || '/images/hero-patisserie.jpg',
        visible: document.getElementById('oVisible').checked
      };
      if (state.editingOfferId) {
        state.site.offers = state.site.offers.map((o) => (o.id === state.editingOfferId ? saved : o));
      } else {
        state.site.offers.unshift(saved);
      }
      try {
        await persistSite();
        state.editingOfferId = null;
        state.draftOffer = null;
        showToast('Special offer saved!');
      } catch (err) {
        showToast(err.message, 'error');
      }
      return;
    }

    if (e.target.id === 'settingsEditorForm') {
      state.site.business = {
        ...state.site.business,
        name: document.getElementById('sBizName').value.trim(),
        slogan: document.getElementById('sSlogan').value.trim(),
        whatsappNumber: document.getElementById('sWa').value.trim(),
        phoneNumber: document.getElementById('sPhone').value.trim(),
        instagramUrl: document.getElementById('sIg').value.trim(),
        tiktokUrl: document.getElementById('sTt').value.trim(),
        showPrices: document.getElementById('sShowPrices').checked,
        heroTitle: document.getElementById('sHeroTitle').value.trim(),
        heroSubtitle: document.getElementById('sHeroSub').value.trim()
      };
      state.site.customOrder = {
        heading: document.getElementById('sCustomHead').value.trim(),
        question: document.getElementById('sCustomQuestion').value.trim(),
        body: document.getElementById('sCustomBody').value.trim(),
        closing: document.getElementById('sCustomClose').value.trim()
      };
      state.site.about = {
        ...state.site.about,
        heading: document.getElementById('sAboutHeading').value.trim(),
        story: document.getElementById('sAboutStory').value.trim(),
        offerSummary: document.getElementById('sAboutOffer').value.trim(),
        commitment: document.getElementById('sAboutCommit').value.trim()
      };
      state.site.delivery = {
        ...state.site.delivery,
        areas: document.getElementById('sDelAreas').value.trim(),
        fees: document.getElementById('sDelFees').value.trim(),
        leadTime: document.getElementById('sDelLead').value.trim(),
        hours: document.getElementById('sDelHours').value.trim(),
        collection: document.getElementById('sDelCollect').value.trim(),
        statusNote: document.getElementById('sDelNote').value.trim()
      };
      const newPass = document.getElementById('sNewPass').value.trim();
      try {
        await persistSite(newPass ? { newPasscode: newPass } : {});
        showToast('Business & delivery settings saved!');
      } catch (err) {
        showToast(err.message, 'error');
      }
    }
  });
}

function syncDraftProductFromDom() {
  if (!state.draftProduct) return;
  const pName = document.getElementById('pName');
  if (!pName) return;
  state.draftProduct.name = pName.value.trim();
  state.draftProduct.categoryId = document.getElementById('pCat').value;
  state.draftProduct.description = document.getElementById('pDesc').value.trim();
  state.draftProduct.image = document.getElementById('pImg').value.trim() || '/images/cupcake-vanilla-gold.jpg';
  state.draftProduct.visible = document.getElementById('pVisible').checked;
  state.draftProduct.featured = document.getElementById('pFeatured').checked;

  const labels = Array.from(document.querySelectorAll('[data-opt-label]'));
  const prices = Array.from(document.querySelectorAll('[data-opt-price]'));
  state.draftProduct.options = labels.map((el, i) => ({
    label: el.value.trim() || 'Option',
    price: Number(prices[i]?.value) || 0
  }));
}

async function boot() {
  try {
    let loaded = false;
    if (!IS_GITHUB_PAGES) {
      try {
        const [siteRes, sessRes] = await Promise.all([
          fetch('/api/site'),
          fetch('/api/admin/session').catch(() => null)
        ]);
        if (siteRes.ok && (siteRes.headers.get('content-type') || '').includes('application/json')) {
          state.site = await siteRes.json();
          state.staticMode = false;
          if (sessRes && sessRes.ok) {
            const sess = await sessRes.json();
            state.adminAuthed = Boolean(sess.authenticated);
          }
          loaded = true;
        }
      } catch {
        // fall through to static mode
      }
    }

    if (!loaded) {
      state.staticMode = true;
      const savedLocal = localStorage.getItem(STATIC_SITE_KEY);
      if (savedLocal) {
        state.site = JSON.parse(savedLocal);
      } else {
        const staticRes = await fetch(assetUrl('/data/site-data.json'));
        if (!staticRes.ok) throw new Error('Static data unavailable');
        state.site = await staticRes.json();
      }
      state.adminAuthed = sessionStorage.getItem(STATIC_AUTH_KEY) === '1';
    }

    updatePageMeta();
    attachEvents();
    render();
    window.addEventListener('popstate', () => {
      state.route = getInitialRoute();
      updatePageMeta();
      render();
    });
    window.addEventListener('hashchange', () => {
      state.route = getInitialRoute();
      updatePageMeta();
      render();
    });
  } catch (err) {
    document.getElementById('app').innerHTML = `
      <div style="padding:3rem;text-align:center;">
        <h1>FEB HAVEN PATISSERIE</h1>
        <p>Unable to load menu data. Please refresh the page.</p>
      </div>
    `;
  }
}

boot();
