/**
 * Saffron & Ember — Admin Dashboard Controller
 * Every operation is backed by FastAPI /api/v1/admin/* with strict RBAC.
 */
document.addEventListener("DOMContentLoaded", async () => {
  const guardEl = document.getElementById("admin-guard");
  const shellEl = document.getElementById("admin-shell");
  const modalBackdrop = document.getElementById("admin-modal");

  function showGuard(title, message, actionHref = "login.html?next=admin.html", actionLabel = "Sign In") {
    shellEl.style.display = "none";
    guardEl.style.display = "grid";
    guardEl.innerHTML = `
      <div class="empty-state" style="max-width:500px;">
        <div class="empty-icon">🛡️</div>
        <h3>${UI.escapeHtml(title)}</h3>
        <p>${UI.escapeHtml(message)}</p>
        <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;">
          <a href="${actionHref}" class="btn btn-primary">${UI.escapeHtml(actionLabel)}</a>
          <a href="index.html" class="btn btn-outline">Back to Storefront</a>
        </div>
      </div>`;
  }

  if (!Auth.isAuthenticated()) {
    showGuard(
      "Administrator Sign-In Required",
      "Please sign in with an authorized administrator account to access the Saffron & Ember Admin Dashboard."
    );
    return;
  }

  // Re-verify live role from backend
  const profile = await Auth.syncProfile();
  if (!profile) {
    showGuard("Session Expired", "Your session could not be verified. Please sign in again.");
    return;
  }
  if (profile.role !== "admin") {
    showGuard(
      "Access Denied",
      "Your account does not have administrator privileges. Only authorized admins can access this portal.",
      "orders.html",
      "Go to My Orders"
    );
    return;
  }

  shellEl.style.display = "grid";
  document.getElementById("admin-user-label").textContent = `Signed in as ${profile.full_name} (${profile.email})`;
  document.getElementById("admin-logout-btn").onclick = () => Auth.logout(true);

  const ALL_STATUSES = [
    "Pending",
    "Confirmed",
    "Preparing",
    "Out for Delivery",
    "Delivered",
    "Cancelled",
  ];

  const VIEW_TITLES = {
    overview: "Dashboard Overview",
    orders: "Order Management",
    products: "Menu Products",
    categories: "Food Categories",
    customers: "Customer Directory",
    reports: "Sales Reports & Analytics",
  };

  let currentView = "overview";
  let cachedCategories = [];
  let cachedProducts = [];

  function openModal(title, bodyHtml) {
    modalBackdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true" style="padding:1.75rem;max-width:640px;">
        <button type="button" class="modal-close" id="adm-modal-close">×</button>
        <h2 style="font-size:1.5rem;margin-bottom:1.25rem;padding-right:2rem;">${UI.escapeHtml(title)}</h2>
        ${bodyHtml}
      </div>`;
    modalBackdrop.classList.add("open");
    modalBackdrop.setAttribute("aria-hidden", "false");
    document.getElementById("adm-modal-close").onclick = closeModal;
    modalBackdrop.onclick = (e) => {
      if (e.target === modalBackdrop) closeModal();
    };
  }

  function closeModal() {
    modalBackdrop.classList.remove("open");
    modalBackdrop.setAttribute("aria-hidden", "true");
    modalBackdrop.innerHTML = "";
  }

  function switchView(view) {
    currentView = view;
    document.getElementById("admin-view-title").textContent = VIEW_TITLES[view] || view;
    document.querySelectorAll(".admin-nav-btn[data-view]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === view);
    });
    document.querySelectorAll(".admin-view").forEach((el) => {
      el.classList.toggle("active", el.id === `view-${view}`);
    });
    loadCurrentView();
  }

  document.querySelectorAll(".admin-nav-btn[data-view]").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });
  document.getElementById("admin-refresh-btn").addEventListener("click", () => loadCurrentView());

  async function loadCurrentView() {
    if (currentView === "overview") return renderOverview();
    if (currentView === "orders") return renderOrders();
    if (currentView === "products") return renderProducts();
    if (currentView === "categories") return renderCategories();
    if (currentView === "customers") return renderCustomers();
    if (currentView === "reports") return renderReports(30);
  }

  // =========================================================================
  // 1. OVERVIEW
  // =========================================================================
  async function renderOverview() {
    const el = document.getElementById("view-overview");
    el.innerHTML = `<div class="skeleton" style="height:180px;border-radius:var(--radius-lg);"></div>`;
    try {
      const [stats, recent] = await Promise.all([
        API.get("/admin/dashboard"),
        API.get("/admin/orders?page_size=6"),
      ]);

      const totalForPct = Math.max(1, stats.total_orders);
      el.innerHTML = `
        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Total Revenue</div>
            <div class="kpi-value">${UI.formatCurrency(stats.total_revenue)}</div>
            <div class="kpi-sub">Avg order: ${UI.formatCurrency(stats.average_order_value)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Orders</div>
            <div class="kpi-value">${stats.total_orders}</div>
            <div class="kpi-sub">${stats.pending_orders} pending &middot; ${stats.active_orders} active</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Total Customers</div>
            <div class="kpi-value">${stats.total_customers}</div>
            <div class="kpi-sub">Registered customer accounts</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Menu Products</div>
            <div class="kpi-value">${stats.total_products}</div>
            <div class="kpi-sub">${stats.available_products} live across ${stats.total_categories} categories</div>
          </div>
        </div>

        <div class="reports-grid">
          <div class="card">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;">
              <h2 class="card-title" style="margin:0;">Recent Orders</h2>
              <button type="button" class="btn btn-ghost btn-sm" id="ov-all-orders">Manage All →</button>
            </div>
            ${
              (recent.items || []).length
                ? `<div style="overflow-x:auto;">
                     <table class="data-table" style="min-width:520px;">
                       <thead><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr></thead>
                       <tbody>
                         ${recent.items
                           .map(
                             (o) => `
                             <tr>
                               <td><strong>${UI.escapeHtml(o.order_number)}</strong><br><span style="font-size:0.76rem;color:var(--muted);">${UI.formatDateTime(o.created_at)}</span></td>
                               <td>${UI.escapeHtml(o.customer_name)}</td>
                               <td><strong>${UI.formatCurrency(o.total_amount)}</strong></td>
                               <td>${UI.statusBadge(o.status)}</td>
                             </tr>`
                           )
                           .join("")}
                       </tbody>
                     </table>
                   </div>`
                : `<p style="color:var(--muted);">No orders placed yet.</p>`
            }
          </div>

          <div class="card">
            <h2 class="card-title">Orders by Status</h2>
            ${ALL_STATUSES.map((st) => {
              const count = stats.orders_by_status[st] || 0;
              const pct = Math.round((count / totalForPct) * 100);
              return `
                <div class="status-bar-row">
                  <span style="width:125px;font-weight:600;">${st}</span>
                  <div class="progress-track"><div class="progress-fill" style="width:${pct}%;"></div></div>
                  <span style="width:32px;text-align:right;font-weight:700;">${count}</span>
                </div>`;
            }).join("")}
          </div>
        </div>
      `;
      document.getElementById("ov-all-orders").onclick = () => switchView("orders");
    } catch (err) {
      el.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  // =========================================================================
  // 2. ORDERS
  // =========================================================================
  let orderStatusFilter = "";
  let orderSearch = "";

  async function renderOrders() {
    const el = document.getElementById("view-orders");
    el.innerHTML = `
      <div class="toolbar">
        <div style="display:flex;gap:0.65rem;flex-wrap:wrap;flex:1;">
          <input id="adm-order-search" class="input" style="max-width:280px;" placeholder="Search order #, name, email..." value="${UI.escapeHtml(orderSearch)}">
          <select id="adm-order-status" class="select" style="max-width:200px;">
            <option value="">All Statuses</option>
            ${ALL_STATUSES.map((s) => `<option value="${s}" ${orderStatusFilter === s ? "selected" : ""}>${s}</option>`).join("")}
          </select>
          <button type="button" class="btn btn-primary btn-sm" id="adm-order-filter-btn">Filter</button>
        </div>
      </div>
      <div id="adm-orders-table"><div class="skeleton" style="height:260px;"></div></div>
    `;

    document.getElementById("adm-order-filter-btn").onclick = () => {
      orderSearch = document.getElementById("adm-order-search").value.trim();
      orderStatusFilter = document.getElementById("adm-order-status").value;
      loadOrdersTable();
    };
    await loadOrdersTable();
  }

  async function loadOrdersTable() {
    const wrap = document.getElementById("adm-orders-table");
    const qs = new URLSearchParams({ page_size: "50" });
    if (orderStatusFilter) qs.set("status", orderStatusFilter);
    if (orderSearch) qs.set("search", orderSearch);

    try {
      const data = await API.get(`/admin/orders?${qs.toString()}`);
      const orders = data.items || [];
      if (!orders.length) {
        wrap.innerHTML = `<div class="empty-state"><h3>No matching orders</h3><p>Orders placed by customers will appear here immediately.</p></div>`;
        return;
      }

      wrap.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Order #</th>
                <th>Customer</th>
                <th>Items</th>
                <th>Total</th>
                <th>Payment</th>
                <th>Status</th>
                <th>Update Status</th>
              </tr>
            </thead>
            <tbody>
              ${orders
                .map(
                  (o) => `
                  <tr>
                    <td>
                      <strong>${UI.escapeHtml(o.order_number)}</strong>
                      <div style="font-size:0.75rem;color:var(--muted);">${UI.formatDateTime(o.created_at)}</div>
                    </td>
                    <td>
                      <strong>${UI.escapeHtml(o.customer_name)}</strong>
                      <div style="font-size:0.76rem;color:var(--muted);">${UI.escapeHtml(o.customer_phone)}</div>
                    </td>
                    <td>
                      <button type="button" class="btn btn-ghost btn-sm" data-view-order='${UI.escapeHtml(o.id)}' style="padding:0.25rem 0.5rem;">
                        ${(o.items || []).reduce((s, i) => s + i.quantity, 0)} item(s) ↗
                      </button>
                    </td>
                    <td><strong>${UI.formatCurrency(o.total_amount)}</strong></td>
                    <td>${UI.escapeHtml(o.payment_method)}<br><span style="font-size:0.75rem;color:var(--muted);">${UI.escapeHtml(o.payment_status)}</span></td>
                    <td>${UI.statusBadge(o.status)}</td>
                    <td>
                      <select class="select" data-status-order="${UI.escapeHtml(o.id)}" style="padding:0.4rem 0.6rem;font-size:0.82rem;min-width:150px;" ${o.status === "Delivered" || o.status === "Cancelled" ? "disabled" : ""}>
                        ${ALL_STATUSES.map((s) => `<option value="${s}" ${o.status === s ? "selected" : ""}>${s}</option>`).join("")}
                      </select>
                    </td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      wrap.querySelectorAll("[data-status-order]").forEach((sel) => {
        sel.onchange = async () => {
          const orderId = sel.dataset.statusOrder;
          const nextStatus = sel.value;
          try {
            await API.patch(`/admin/orders/${orderId}/status`, { status: nextStatus });
            UI.toast(`Order updated to ${nextStatus}`, "success");
            loadOrdersTable();
          } catch (err) {
            UI.toast(err.message, "error");
            loadOrdersTable();
          }
        };
      });

      wrap.querySelectorAll("[data-view-order]").forEach((btn) => {
        btn.onclick = () => {
          const order = orders.find((x) => x.id === btn.dataset.viewOrder);
          if (!order) return;
          openModal(
            `Order ${order.order_number}`,
            `
            <div style="display:flex;justify-content:space-between;margin-bottom:1rem;">
              <div><strong>${UI.escapeHtml(order.customer_name)}</strong><br><span style="font-size:0.85rem;color:var(--muted);">${UI.escapeHtml(order.customer_email)} · ${UI.escapeHtml(order.customer_phone)}</span></div>
              <div>${UI.statusBadge(order.status)}</div>
            </div>
            <div style="background:var(--bg);padding:0.85rem 1rem;border-radius:var(--radius-sm);font-size:0.88rem;margin-bottom:1rem;">
              <strong>Delivery Address:</strong><br>${UI.escapeHtml(order.delivery_address_text)}
              ${order.special_instructions ? `<br><br><strong>Instructions:</strong> ${UI.escapeHtml(order.special_instructions)}` : ""}
            </div>
            <div style="margin-bottom:1rem;">
              ${(order.items || []).map((i) => `<div style="display:flex;justify-content:space-between;padding-block:0.35rem;border-bottom:1px solid var(--border);"><span>${i.quantity}× ${UI.escapeHtml(i.product_name)}</span><strong>${UI.formatCurrency(i.line_total)}</strong></div>`).join("")}
            </div>
            <div class="summary-row"><span>Subtotal</span><span>${UI.formatCurrency(order.subtotal)}</span></div>
            <div class="summary-row"><span>Tax</span><span>${UI.formatCurrency(order.tax_amount)}</span></div>
            <div class="summary-row"><span>Delivery Fee</span><span>${UI.formatCurrency(order.delivery_fee)}</span></div>
            <div class="summary-row total"><span>Total (${UI.escapeHtml(order.payment_method)})</span><span>${UI.formatCurrency(order.total_amount)}</span></div>
            `
          );
        };
      });
    } catch (err) {
      wrap.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  // =========================================================================
  // 3. PRODUCTS (CRUD + SUPABASE STORAGE IMAGE UPLOAD)
  // =========================================================================
  async function renderProducts() {
    const el = document.getElementById("view-products");
    el.innerHTML = `<div class="skeleton" style="height:260px;"></div>`;
    try {
      const [cats, prods] = await Promise.all([
        API.get("/admin/categories"),
        API.get("/admin/products?page_size=100"),
      ]);
      cachedCategories = cats || [];
      cachedProducts = prods.items || [];

      el.innerHTML = `
        <div class="toolbar">
          <span style="color:var(--muted);font-size:0.9rem;">${cachedProducts.length} dish(es) in catalog</span>
          <button type="button" class="btn btn-primary" id="adm-add-product-btn">+ Add Food Item</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Dish</th>
                <th>Category</th>
                <th>Price</th>
                <th>Dietary</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              ${cachedProducts
                .map(
                  (p) => `
                  <tr>
                    <td>
                      <div style="display:flex;align-items:center;gap:0.75rem;">
                        <img class="table-thumb" src="${UI.escapeHtml(p.image_url || UI.FALLBACK_IMAGE)}" alt="" onerror="this.src='${UI.FALLBACK_IMAGE}'">
                        <div>
                          <strong>${UI.escapeHtml(p.name)}</strong>
                          ${p.is_featured ? `<span class="pill pill-brand" style="margin-left:0.3rem;font-size:0.65rem;">Featured</span>` : ""}
                          <div style="font-size:0.75rem;color:var(--muted);">${p.prep_time_minutes} min prep</div>
                        </div>
                      </div>
                    </td>
                    <td>${p.category ? UI.escapeHtml(p.category.name) : "—"}</td>
                    <td><strong>${UI.formatCurrency(p.price)}</strong></td>
                    <td>${p.is_vegetarian ? "🟢 Veg" : "🔴 Non-Veg"}${p.is_spicy ? " · 🌶" : ""}</td>
                    <td>${p.is_available ? `<span class="status-badge status-delivered">Available</span>` : `<span class="status-badge status-cancelled">Hidden</span>`}</td>
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-outline btn-sm" data-edit-prod="${UI.escapeHtml(p.id)}">Edit</button>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-del-prod="${UI.escapeHtml(p.id)}">Delete</button>
                    </td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      document.getElementById("adm-add-product-btn").onclick = () => openProductForm(null);
      el.querySelectorAll("[data-edit-prod]").forEach((btn) => {
        btn.onclick = () => {
          const prod = cachedProducts.find((x) => x.id === btn.dataset.editProd);
          if (prod) openProductForm(prod);
        };
      });
      el.querySelectorAll("[data-del-prod]").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm("Delete this food item permanently?")) return;
          try {
            await API.delete(`/admin/products/${btn.dataset.delProd}`);
            UI.toast("Product deleted", "info");
            renderProducts();
          } catch (err) {
            UI.toast(err.message, "error");
          }
        };
      });
    } catch (err) {
      el.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  function openProductForm(prod) {
    const isEdit = Boolean(prod);
    openModal(
      isEdit ? "Edit Food Item" : "Add New Food Item",
      `
      <form id="adm-prod-form" class="auth-form">
        <div id="adm-prod-err"></div>
        <div class="field">
          <label>Dish Name *</label>
          <input id="p-name" class="input" required minlength="2" value="${UI.escapeHtml(prod?.name || "")}">
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Category</label>
            <select id="p-cat" class="select">
              <option value="">Uncategorized</option>
              ${cachedCategories.map((c) => `<option value="${c.id}" ${prod?.category_id === c.id ? "selected" : ""}>${UI.escapeHtml(c.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Price (₹) *</label>
            <input id="p-price" class="input" type="number" step="0.01" min="1" required value="${prod?.price ?? ""}">
          </div>
        </div>
        <div class="form-grid-2">
          <div class="field">
            <label>Compare-At Price (optional)</label>
            <input id="p-compare" class="input" type="number" step="0.01" min="1" value="${prod?.compare_at_price ?? ""}">
          </div>
          <div class="field">
            <label>Prep Time (mins)</label>
            <input id="p-prep" class="input" type="number" min="1" max="180" value="${prod?.prep_time_minutes ?? 20}">
          </div>
        </div>
        <div class="field">
          <label>Description * (min 10 chars)</label>
          <textarea id="p-desc" class="textarea" required minlength="10">${UI.escapeHtml(prod?.description || "")}</textarea>
        </div>

        <div class="field">
          <label>Food Image (Upload to Supabase Storage or paste URL)</label>
          <div class="image-preview-box" id="p-img-preview">
            ${prod?.image_url ? `<img src="${UI.escapeHtml(prod.image_url)}" alt="preview">` : "No image selected"}
          </div>
          <div style="display:flex;gap:0.6rem;margin-top:0.45rem;flex-wrap:wrap;">
            <input id="p-img-file" type="file" accept="image/jpeg,image/png,image/webp" class="input" style="flex:1;">
            <button type="button" class="btn btn-outline btn-sm" id="p-upload-btn">Upload Image</button>
          </div>
          <input id="p-img-url" class="input" style="margin-top:0.4rem;" placeholder="https://..." value="${UI.escapeHtml(prod?.image_url || "")}">
        </div>

        <div class="form-grid-2">
          <div class="field">
            <label>Spice Level (0–3)</label>
            <input id="p-spice-lvl" class="input" type="number" min="0" max="3" value="${prod?.spice_level ?? 0}">
          </div>
          <div class="field">
            <label>Calories (optional)</label>
            <input id="p-cal" class="input" type="number" min="0" value="${prod?.calories ?? ""}">
          </div>
        </div>

        <div style="display:flex;gap:1.25rem;flex-wrap:wrap;font-size:0.88rem;">
          <label><input id="p-veg" type="checkbox" ${prod?.is_vegetarian ? "checked" : ""}> Vegetarian</label>
          <label><input id="p-spicy" type="checkbox" ${prod?.is_spicy ? "checked" : ""}> Spicy</label>
          <label><input id="p-featured" type="checkbox" ${prod?.is_featured ? "checked" : ""}> Featured</label>
          <label><input id="p-avail" type="checkbox" ${prod ? (prod.is_available ? "checked" : "") : "checked"}> Available</label>
        </div>

        <div style="display:flex;gap:0.75rem;justify-content:flex-end;margin-top:0.5rem;">
          <button type="button" class="btn btn-outline" id="p-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary" id="p-save-btn">${isEdit ? "Save Changes" : "Create Dish"}</button>
        </div>
      </form>`
    );

    document.getElementById("p-cancel-btn").onclick = closeModal;
    const urlInput = document.getElementById("p-img-url");
    const preview = document.getElementById("p-img-preview");

    urlInput.addEventListener("input", () => {
      const u = urlInput.value.trim();
      preview.innerHTML = u ? `<img src="${UI.escapeHtml(u)}" alt="preview">` : "No image selected";
    });

    document.getElementById("p-upload-btn").onclick = async () => {
      const fileInput = document.getElementById("p-img-file");
      const file = fileInput.files && fileInput.files[0];
      if (!file) {
        UI.toast("Please choose a JPEG, PNG, or WebP file first.", "warning");
        return;
      }
      const btn = document.getElementById("p-upload-btn");
      btn.disabled = true;
      btn.textContent = "Uploading...";
      try {
        const fd = new FormData();
        fd.append("file", file);
        const res = await API.post("/admin/products/upload-image", fd);
        urlInput.value = res.image_url;
        preview.innerHTML = `<img src="${UI.escapeHtml(res.image_url)}" alt="uploaded">`;
        UI.toast("Image uploaded to Supabase Storage!", "success");
      } catch (err) {
        UI.toast(err.message, "error");
      } finally {
        btn.disabled = false;
        btn.textContent = "Upload Image";
      }
    };

    document.getElementById("adm-prod-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const errBox = document.getElementById("adm-prod-err");
      const saveBtn = document.getElementById("p-save-btn");
      errBox.innerHTML = "";
      saveBtn.disabled = true;

      const compareVal = document.getElementById("p-compare").value.trim();
      const calVal = document.getElementById("p-cal").value.trim();
      const payload = {
        name: document.getElementById("p-name").value.trim(),
        category_id: document.getElementById("p-cat").value || null,
        price: Number(document.getElementById("p-price").value),
        compare_at_price: compareVal ? Number(compareVal) : null,
        prep_time_minutes: Number(document.getElementById("p-prep").value) || 20,
        description: document.getElementById("p-desc").value.trim(),
        image_url: urlInput.value.trim() || null,
        spice_level: Number(document.getElementById("p-spice-lvl").value) || 0,
        calories: calVal ? Number(calVal) : null,
        is_vegetarian: document.getElementById("p-veg").checked,
        is_spicy: document.getElementById("p-spicy").checked,
        is_featured: document.getElementById("p-featured").checked,
        is_available: document.getElementById("p-avail").checked,
      };

      try {
        if (isEdit) {
          await API.patch(`/admin/products/${prod.id}`, payload);
          UI.toast("Dish updated!", "success");
        } else {
          await API.post("/admin/products", payload);
          UI.toast("Dish created!", "success");
        }
        closeModal();
        renderProducts();
      } catch (err) {
        errBox.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  // =========================================================================
  // 4. CATEGORIES
  // =========================================================================
  async function renderCategories() {
    const el = document.getElementById("view-categories");
    el.innerHTML = `<div class="skeleton" style="height:220px;"></div>`;
    try {
      cachedCategories = await API.get("/admin/categories");
      el.innerHTML = `
        <div class="toolbar">
          <span style="color:var(--muted);font-size:0.9rem;">${cachedCategories.length} category(ies)</span>
          <button type="button" class="btn btn-primary" id="adm-add-cat-btn">+ Add Category</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Category</th><th>Slug</th><th>Order</th><th>Dishes</th><th>Status</th><th>Actions</th></tr></thead>
            <tbody>
              ${cachedCategories
                .map(
                  (c) => `
                  <tr>
                    <td><strong>${UI.escapeHtml(c.name)}</strong></td>
                    <td><code>${UI.escapeHtml(c.slug)}</code></td>
                    <td>${c.display_order}</td>
                    <td>${c.product_count ?? 0}</td>
                    <td>${c.is_active ? `<span class="status-badge status-delivered">Active</span>` : `<span class="status-badge status-cancelled">Hidden</span>`}</td>
                    <td style="white-space:nowrap;">
                      <button type="button" class="btn btn-outline btn-sm" data-edit-cat="${UI.escapeHtml(c.id)}">Edit</button>
                      <button type="button" class="btn btn-danger-outline btn-sm" data-del-cat="${UI.escapeHtml(c.id)}">Delete</button>
                    </td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      document.getElementById("adm-add-cat-btn").onclick = () => openCategoryForm(null);
      el.querySelectorAll("[data-edit-cat]").forEach((btn) => {
        btn.onclick = () => {
          const cat = cachedCategories.find((x) => x.id === btn.dataset.editCat);
          if (cat) openCategoryForm(cat);
        };
      });
      el.querySelectorAll("[data-del-cat]").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm("Delete this category? Products inside will become uncategorized.")) return;
          try {
            await API.delete(`/admin/categories/${btn.dataset.delCat}`);
            UI.toast("Category deleted", "info");
            renderCategories();
          } catch (err) {
            UI.toast(err.message, "error");
          }
        };
      });
    } catch (err) {
      el.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  function openCategoryForm(cat) {
    const isEdit = Boolean(cat);
    openModal(
      isEdit ? "Edit Category" : "Add New Category",
      `
      <form id="adm-cat-form" class="auth-form">
        <div id="adm-cat-err"></div>
        <div class="field"><label>Name *</label><input id="c-name" class="input" required minlength="2" value="${UI.escapeHtml(cat?.name || "")}"></div>
        <div class="field"><label>Description</label><textarea id="c-desc" class="textarea">${UI.escapeHtml(cat?.description || "")}</textarea></div>
        <div class="form-grid-2">
          <div class="field"><label>Display Order</label><input id="c-order" class="input" type="number" min="0" value="${cat?.display_order ?? 0}"></div>
          <div class="field"><label>Image URL</label><input id="c-img" class="input" placeholder="https://..." value="${UI.escapeHtml(cat?.image_url || "")}"></div>
        </div>
        <label><input id="c-active" type="checkbox" ${cat ? (cat.is_active ? "checked" : "") : "checked"}> Active &amp; visible on storefront</label>
        <div style="display:flex;gap:0.75rem;justify-content:flex-end;">
          <button type="button" class="btn btn-outline" id="c-cancel-btn">Cancel</button>
          <button type="submit" class="btn btn-primary">${isEdit ? "Save Changes" : "Create Category"}</button>
        </div>
      </form>`
    );
    document.getElementById("c-cancel-btn").onclick = closeModal;
    document.getElementById("adm-cat-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        name: document.getElementById("c-name").value.trim(),
        description: document.getElementById("c-desc").value.trim() || null,
        display_order: Number(document.getElementById("c-order").value) || 0,
        image_url: document.getElementById("c-img").value.trim() || null,
        is_active: document.getElementById("c-active").checked,
      };
      try {
        if (isEdit) {
          await API.patch(`/admin/categories/${cat.id}`, payload);
          UI.toast("Category updated!", "success");
        } else {
          await API.post("/admin/categories", payload);
          UI.toast("Category created!", "success");
        }
        closeModal();
        renderCategories();
      } catch (err) {
        document.getElementById("adm-cat-err").innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
      }
    });
  }

  // =========================================================================
  // 5. CUSTOMERS
  // =========================================================================
  async function renderCustomers() {
    const el = document.getElementById("view-customers");
    el.innerHTML = `<div class="skeleton" style="height:220px;"></div>`;
    try {
      const customers = await API.get("/admin/customers");
      el.innerHTML = `
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Customer</th><th>Phone</th><th>Role</th><th>Orders</th><th>Lifetime Spend</th><th>Status</th><th>Action</th></tr>
            </thead>
            <tbody>
              ${customers
                .map(
                  (c) => `
                  <tr>
                    <td><strong>${UI.escapeHtml(c.full_name)}</strong><br><span style="font-size:0.78rem;color:var(--muted);">${UI.escapeHtml(c.email)}</span></td>
                    <td>${UI.escapeHtml(c.phone || "—")}</td>
                    <td><span class="pill" style="background:${c.role === "admin" ? "var(--brand-soft)" : "var(--bg-subtle)"};color:${c.role === "admin" ? "var(--brand)" : "var(--ink-soft)"};">${UI.escapeHtml(c.role)}</span></td>
                    <td>${c.order_count}</td>
                    <td><strong>${UI.formatCurrency(c.total_spent)}</strong></td>
                    <td>${c.is_active ? `<span class="status-badge status-delivered">Active</span>` : `<span class="status-badge status-cancelled">Disabled</span>`}</td>
                    <td>
                      ${
                        c.id === profile.id
                          ? `<span style="font-size:0.78rem;color:var(--muted);">You</span>`
                          : `<button type="button" class="btn btn-outline btn-sm" data-toggle-cust="${UI.escapeHtml(c.id)}" data-next-active="${!c.is_active}">
                               ${c.is_active ? "Disable" : "Enable"}
                             </button>`
                      }
                    </td>
                  </tr>`
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `;

      el.querySelectorAll("[data-toggle-cust]").forEach((btn) => {
        btn.onclick = async () => {
          const nextActive = btn.dataset.nextActive === "true";
          try {
            await API.patch(`/admin/customers/${btn.dataset.toggleCust}`, { is_active: nextActive });
            UI.toast(`Account ${nextActive ? "enabled" : "disabled"}`, "success");
            renderCustomers();
          } catch (err) {
            UI.toast(err.message, "error");
          }
        };
      });
    } catch (err) {
      el.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  // =========================================================================
  // 6. SALES REPORTS
  // =========================================================================
  async function renderReports(days = 30) {
    const el = document.getElementById("view-reports");
    el.innerHTML = `<div class="skeleton" style="height:260px;"></div>`;
    try {
      const report = await API.get(`/admin/reports/sales?days=${days}`);
      const series = report.revenue_series || [];
      const maxRev = Math.max(1, ...series.map((p) => Number(p.revenue)));
      // Show a readable subset of labels on longer windows
      const stepLabel = Math.max(1, Math.ceil(series.length / 8));

      el.innerHTML = `
        <div class="toolbar">
          <div style="display:flex;gap:0.5rem;">
            ${[7, 30, 90]
              .map(
                (d) => `<button type="button" class="chip ${days === d ? "active" : ""}" data-report-days="${d}">Last ${d} Days</button>`
              )
              .join("")}
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Gross Revenue (${days}d)</div>
            <div class="kpi-value">${UI.formatCurrency(report.gross_revenue)}</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Orders (${days}d)</div>
            <div class="kpi-value">${report.total_orders}</div>
            <div class="kpi-sub">${report.delivered_orders} delivered &middot; ${report.cancelled_orders} cancelled</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Avg Order Value</div>
            <div class="kpi-value">${UI.formatCurrency(report.average_order_value)}</div>
          </div>
        </div>

        <div class="reports-grid">
          <div class="card">
            <h2 class="card-title">Daily Revenue Trend</h2>
            <div class="bar-chart">
              ${series
                .map((p, idx) => {
                  const pct = Math.max(2, Math.round((Number(p.revenue) / maxRev) * 100));
                  const lbl = idx % stepLabel === 0 ? p.date.slice(5) : "";
                  return `
                    <div class="bar-col" title="${p.date}: ${UI.formatCurrency(p.revenue)} (${p.orders} orders)">
                      <div class="bar-fill" style="height:${Number(p.revenue) > 0 ? pct : 2}%;"></div>
                      <span class="bar-label">${lbl}</span>
                    </div>`;
                })
                .join("")}
            </div>
          </div>

          <div class="card">
            <h2 class="card-title">Top-Selling Dishes</h2>
            ${
              (report.top_products || []).length
                ? report.top_products
                    .map(
                      (tp) => `
                      <div style="display:flex;justify-content:space-between;align-items:center;padding-block:0.55rem;border-bottom:1px solid var(--border);font-size:0.88rem;">
                        <div><strong>${UI.escapeHtml(tp.product_name)}</strong><br><span style="font-size:0.76rem;color:var(--muted);">${tp.units_sold} sold</span></div>
                        <strong>${UI.formatCurrency(tp.revenue)}</strong>
                      </div>`
                    )
                    .join("")
                : `<p style="color:var(--muted);">No sales recorded in this period yet.</p>`
            }
          </div>
        </div>
      `;

      el.querySelectorAll("[data-report-days]").forEach((btn) => {
        btn.onclick = () => renderReports(Number(btn.dataset.reportDays));
      });
    } catch (err) {
      el.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  // Initial load
  await renderOverview();
});
