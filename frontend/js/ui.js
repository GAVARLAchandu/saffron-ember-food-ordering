/**
 * Shared UI utilities: Header/Footer rendering, formatters, toasts,
 * product cards, product detail modal, skeletons, and status badges.
 */
const UI = (() => {
  const FALLBACK_IMAGE =
    "data:image/svg+xml;charset=UTF-8," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 420">
        <rect width="640" height="420" fill="#F3EDE4"/>
        <circle cx="320" cy="190" r="76" fill="#E8DFD3"/>
        <circle cx="320" cy="190" r="52" fill="#FDF0E6" stroke="#C86D2D" stroke-width="3"/>
        <text x="320" y="310" font-family="Georgia,serif" font-size="22" fill="#70665F" text-anchor="middle">Saffron &amp; Ember</text>
      </svg>`
    );

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatCurrency(amount) {
    const sym = (window.APP_CONFIG && window.APP_CONFIG.CURRENCY_SYMBOL) || "₹";
    const num = Number(amount || 0);
    return `${sym}${num.toLocaleString("en-IN", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }

  function formatShortPrice(amount) {
    const sym = (window.APP_CONFIG && window.APP_CONFIG.CURRENCY_SYMBOL) || "₹";
    const num = Number(amount || 0);
    return `${sym}${Number.isInteger(num) ? num.toLocaleString("en-IN") : num.toFixed(2)}`;
  }

  function formatDateTime(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch (_e) {
      return iso;
    }
  }

  function statusClass(status) {
    return "status-" + String(status || "pending").toLowerCase().replace(/\s+/g, "-");
  }

  function statusBadge(status) {
    return `<span class="status-badge ${statusClass(status)}">${escapeHtml(status)}</span>`;
  }

  function spiceIcons(level) {
    const n = Math.min(3, Math.max(0, Number(level || 0)));
    return n > 0 ? "🌶".repeat(n) : "";
  }

  function toast(message, type = "info", duration = 3400) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    const icon = type === "success" ? "✓" : type === "error" ? "!" : type === "warning" ? "⚠" : "ℹ";
    el.innerHTML = `<strong>${icon}</strong><span>${escapeHtml(message)}</span>`;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "all 220ms ease";
      setTimeout(() => el.remove(), 240);
    }, duration);
  }

  function renderHeader(activePage = "") {
    const header = document.getElementById("site-header");
    if (!header) return;

    const user = window.Auth ? window.Auth.getUser() : null;
    const isAdmin = user && user.role === "admin";

    header.innerHTML = `
      <div class="container nav-inner">
        <a href="index.html" class="brand">
          <span class="brand-mark">S</span>
          <span>Saffron <span class="brand-sub">&amp; Ember</span></span>
        </a>

        <nav class="nav-links" aria-label="Main navigation">
          <a href="index.html" class="nav-link ${activePage === "home" ? "active" : ""}">Home</a>
          <a href="menu.html" class="nav-link ${activePage === "menu" ? "active" : ""}">Menu</a>
          <a href="orders.html" class="nav-link ${activePage === "orders" ? "active" : ""}">My Orders</a>
          ${isAdmin ? `<a href="admin.html" class="nav-link ${activePage === "admin" ? "active" : ""}">Admin</a>` : ""}
        </nav>

        <div class="nav-actions">
          <a href="cart.html" class="cart-pill" aria-label="Shopping cart">
            <span>🛒</span>
            <span>Cart</span>
            <span class="cart-badge" id="nav-cart-badge">0</span>
          </a>

          <div class="nav-desktop-auth">
            ${
              user
                ? `<div class="nav-user-menu">
                     <a href="${isAdmin ? "admin.html" : "orders.html"}" class="btn btn-outline btn-sm">
                       ${escapeHtml(user.full_name.split(" ")[0])}
                     </a>
                     <button type="button" class="btn btn-ghost btn-sm" id="nav-logout-btn">Sign Out</button>
                   </div>`
                : `<div class="nav-user-menu">
                     <a href="login.html" class="btn btn-ghost btn-sm">Sign In</a>
                     <a href="register.html" class="btn btn-primary btn-sm">Join Now</a>
                   </div>`
            }
          </div>

          <button type="button" class="nav-toggle" id="nav-toggle-btn" aria-label="Toggle menu">☰</button>
        </div>
      </div>
      <div class="mobile-nav" id="mobile-nav">
        <a href="index.html" class="${activePage === "home" ? "active" : ""}">Home</a>
        <a href="menu.html" class="${activePage === "menu" ? "active" : ""}">Menu</a>
        <a href="cart.html" class="${activePage === "cart" ? "active" : ""}">Cart</a>
        <a href="orders.html" class="${activePage === "orders" ? "active" : ""}">My Orders &amp; Profile</a>
        ${isAdmin ? `<a href="admin.html">Admin Dashboard</a>` : ""}
        ${
          user
            ? `<button type="button" id="mobile-logout-btn" style="color:var(--danger);font-weight:700;">Sign Out (${escapeHtml(user.full_name)})</button>`
            : `<a href="login.html">Sign In</a><a href="register.html" style="color:var(--brand);font-weight:700;">Create Account</a>`
        }
      </div>
    `;

    const toggle = document.getElementById("nav-toggle-btn");
    const mobileNav = document.getElementById("mobile-nav");
    if (toggle && mobileNav) {
      toggle.addEventListener("click", () => mobileNav.classList.toggle("open"));
    }

    const bindLogout = (id) => {
      const btn = document.getElementById(id);
      if (btn) btn.addEventListener("click", () => window.Auth.logout(true));
    };
    bindLogout("nav-logout-btn");
    bindLogout("mobile-logout-btn");

    if (window.Cart) window.Cart.updateBadge();
  }

  function renderFooter() {
    const footer = document.getElementById("site-footer");
    if (!footer) return;
    const year = new Date().getFullYear();
    footer.innerHTML = `
      <div class="container">
        <div class="footer-grid">
          <div>
            <div class="brand footer-brand">
              <span class="brand-mark">S</span>
              <span>Saffron <span class="brand-sub">&amp; Ember</span></span>
            </div>
            <p style="font-size:0.88rem;max-width:34ch;">
              Modern wood-fired dining crafted with heirloom spices, seasonal produce, and genuine hospitality—delivered hot from our hearth to yours.
            </p>
          </div>
          <div class="footer-col">
            <h4>Explore</h4>
            <div class="footer-links">
              <a href="index.html">Home</a>
              <a href="menu.html">Full Menu</a>
              <a href="cart.html">Shopping Cart</a>
              <a href="orders.html">Track Order</a>
            </div>
          </div>
          <div class="footer-col">
            <h4>Account</h4>
            <div class="footer-links">
              <a href="login.html">Sign In</a>
              <a href="register.html">Create Account</a>
              <a href="orders.html">Order History</a>
              <a href="admin.html">Admin Portal</a>
            </div>
          </div>
          <div class="footer-col">
            <h4>Kitchen Hours</h4>
            <div class="footer-links">
              <span>Mon – Fri: 11:30 AM – 11:00 PM</span>
              <span>Sat – Sun: 11:00 AM – 11:45 PM</span>
              <span>Cash on Delivery Available</span>
              <span>hello@saffronandember.kitchen</span>
            </div>
          </div>
        </div>
        <div class="footer-bottom">
          <span>© ${year} Saffron &amp; Ember Kitchen. All rights reserved.</span>
          <span>Powered by FastAPI &amp; Supabase PostgreSQL</span>
        </div>
      </div>
    `;
  }

  function renderProductSkeletons(count = 6) {
    return Array.from({ length: count })
      .map(
        () => `
        <article class="product-card" aria-hidden="true">
          <div class="skeleton" style="aspect-ratio:16/11;border-radius:0;"></div>
          <div class="product-body">
            <div class="skeleton" style="height:12px;width:42%;margin-bottom:10px;"></div>
            <div class="skeleton" style="height:20px;width:80%;margin-bottom:10px;"></div>
            <div class="skeleton" style="height:36px;width:100%;margin-bottom:16px;"></div>
            <div class="skeleton" style="height:32px;width:100%;"></div>
          </div>
        </article>`
      )
      .join("");
  }

  function buildProductCard(product) {
    const img = escapeHtml(product.image_url || FALLBACK_IMAGE);
    const name = escapeHtml(product.name);
    const catName = product.category ? escapeHtml(product.category.name) : "Kitchen Special";
    const dietBadge = product.is_vegetarian
      ? `<span class="pill pill-veg"><span class="diet-dot"></span>Veg</span>`
      : `<span class="pill pill-nonveg"><span class="diet-dot"></span>Non-Veg</span>`;
    const featBadge = product.is_featured
      ? `<span class="pill pill-brand">Signature</span>`
      : "";
    const spice = spiceIcons(product.spice_level);
    const strike =
      product.compare_at_price && Number(product.compare_at_price) > Number(product.price)
        ? `<span class="price-strike">${formatShortPrice(product.compare_at_price)}</span>`
        : "";

    return `
      <article class="product-card" data-product-id="${escapeHtml(product.id)}">
        <div class="product-media" data-open-product="${escapeHtml(product.id)}">
          <img src="${img}" alt="${name}" loading="lazy" onerror="this.src='${FALLBACK_IMAGE}'">
          <div class="product-badges">
            ${dietBadge}
            ${featBadge}
          </div>
        </div>
        <div class="product-body">
          <div class="product-meta-row">
            <span>${catName}</span>
            <span>${product.prep_time_minutes || 20} min ${spice ? `· ${spice}` : ""}</span>
          </div>
          <h3 class="product-title" data-open-product="${escapeHtml(product.id)}">${name}</h3>
          <p class="product-desc">${escapeHtml(product.description)}</p>
          <div class="product-footer">
            <div class="price-group">
              <span class="price">${formatShortPrice(product.price)}</span>
              ${strike}
            </div>
            <button type="button" class="btn btn-primary btn-sm" data-add-product="${escapeHtml(product.id)}">
              + Add
            </button>
          </div>
        </div>
      </article>
    `;
  }

  function openProductModal(product) {
    const backdrop = document.getElementById("product-modal");
    if (!backdrop || !product) return;

    const img = escapeHtml(product.image_url || FALLBACK_IMAGE);
    const dietText = product.is_vegetarian ? "Vegetarian" : "Non-Vegetarian";
    const spice = spiceIcons(product.spice_level);
    let qty = 1;

    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" aria-label="${escapeHtml(product.name)}">
        <button type="button" class="modal-close" id="modal-close-btn" aria-label="Close">×</button>
        <div class="product-modal-grid">
          <img src="${img}" alt="${escapeHtml(product.name)}" onerror="this.src='${FALLBACK_IMAGE}'">
          <div class="product-modal-body">
            <div style="display:flex;gap:0.5rem;flex-wrap:wrap;align-items:center;">
              <span class="pill ${product.is_vegetarian ? "pill-veg" : "pill-nonveg"}" style="border:1px solid var(--border);">
                <span class="diet-dot"></span>${dietText}
              </span>
              ${product.category ? `<span class="pill" style="background:var(--bg-subtle);color:var(--ink-soft);">${escapeHtml(product.category.name)}</span>` : ""}
              ${product.is_featured ? `<span class="pill pill-brand">Signature Dish</span>` : ""}
            </div>
            <h2 style="font-size:1.6rem;">${escapeHtml(product.name)}</h2>
            <p style="color:var(--muted);font-size:0.93rem;">${escapeHtml(product.description)}</p>
            <div style="display:flex;gap:1.25rem;flex-wrap:wrap;font-size:0.84rem;color:var(--ink-soft);padding-block:0.5rem;border-block:1px solid var(--border);">
              <span>⏱ ${product.prep_time_minutes || 20} mins</span>
              ${product.calories ? `<span>🔥 ${product.calories} kcal</span>` : ""}
              ${spice ? `<span>Spice: ${spice}</span>` : `<span>Mild</span>`}
            </div>
            <div class="price-group" style="margin-top:0.25rem;">
              <span class="price" style="font-size:1.4rem;">${formatCurrency(product.price)}</span>
              ${
                product.compare_at_price && Number(product.compare_at_price) > Number(product.price)
                  ? `<span class="price-strike">${formatCurrency(product.compare_at_price)}</span>`
                  : ""
              }
            </div>
            <div style="display:flex;gap:0.85rem;align-items:center;margin-top:auto;padding-top:0.65rem;">
              <div class="qty-control">
                <button type="button" class="qty-btn" id="modal-qty-dec">−</button>
                <span class="qty-value" id="modal-qty-val">1</span>
                <button type="button" class="qty-btn" id="modal-qty-inc">+</button>
              </div>
              <button type="button" class="btn btn-primary" style="flex:1;" id="modal-add-btn">
                Add to Cart
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    backdrop.classList.add("open");
    backdrop.setAttribute("aria-hidden", "false");

    const close = () => {
      backdrop.classList.remove("open");
      backdrop.setAttribute("aria-hidden", "true");
    };
    document.getElementById("modal-close-btn").onclick = close;
    backdrop.onclick = (e) => {
      if (e.target === backdrop) close();
    };

    const qtyVal = document.getElementById("modal-qty-val");
    document.getElementById("modal-qty-dec").onclick = () => {
      if (qty > 1) qtyVal.textContent = --qty;
    };
    document.getElementById("modal-qty-inc").onclick = () => {
      if (qty < window.APP_CONFIG.MAX_ITEM_QUANTITY) qtyVal.textContent = ++qty;
    };
    document.getElementById("modal-add-btn").onclick = () => {
      window.Cart.addItem(product, qty);
      close();
    };
  }

  function showBackendNotice(err, targetId = "api-status-banner") {
    const el = document.getElementById(targetId);
    if (!el) return;
    el.innerHTML = `
      <div class="notice-banner">
        <strong>Backend / Database notice:</strong> ${escapeHtml(err.message)}
        <br><span style="font-size:0.8rem;">Start the FastAPI backend and configure Supabase credentials in <code>backend/.env</code> to load live menu items.</span>
      </div>
    `;
  }

  return {
    FALLBACK_IMAGE,
    escapeHtml,
    formatCurrency,
    formatShortPrice,
    formatDateTime,
    statusClass,
    statusBadge,
    toast,
    renderHeader,
    renderFooter,
    renderProductSkeletons,
    buildProductCard,
    openProductModal,
    showBackendNotice,
  };
})();
window.UI = UI;
