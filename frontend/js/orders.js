/**
 * Customer dashboard: order history, live status tracker, profile editor,
 * and saved delivery address book.
 */
document.addEventListener("DOMContentLoaded", async () => {
  UI.renderHeader("orders");
  UI.renderFooter();

  const root = document.getElementById("account-root");
  if (!Auth.isAuthenticated()) {
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">👤</div>
        <h3>Sign in to view your account</h3>
        <p>Track active orders, review past purchases, and manage your profile and saved addresses.</p>
        <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;">
          <a href="login.html?next=orders.html" class="btn btn-primary btn-lg">Sign In</a>
          <a href="register.html" class="btn btn-outline btn-lg">Create Account</a>
        </div>
      </div>`;
    return;
  }

  const greeting = document.getElementById("account-greeting");
  let user = Auth.getUser();
  if (greeting && user) greeting.textContent = `Welcome, ${user.full_name.split(" ")[0]}`;

  const FLOW = ["Pending", "Confirmed", "Preparing", "Out for Delivery", "Delivered"];

  function renderTracker(status) {
    if (status === "Cancelled") {
      return `<div class="form-error" style="margin-block:0.85rem;">This order was cancelled.</div>`;
    }
    const idx = FLOW.indexOf(status);
    return `
      <div class="tracker">
        ${FLOW.map((step, i) => {
          const cls = i < idx ? "done" : i === idx ? "current" : "";
          const symbol = i < idx ? "✓" : i + 1;
          return `
            <div class="tracker-step ${cls}">
              <div class="tracker-dot">${symbol}</div>
              <span>${step}</span>
            </div>`;
        }).join("")}
      </div>`;
  }

  // Tabs switching
  const tabBtns = document.querySelectorAll(".tab-btn");
  tabBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab;
      tabBtns.forEach((b) => b.classList.toggle("active", b === btn));
      ["orders", "profile", "addresses"].forEach((t) => {
        document.getElementById(`tab-${t}`).style.display = t === target ? "block" : "none";
      });
      if (target === "orders") loadOrders();
      if (target === "profile") loadProfile();
      if (target === "addresses") loadAddresses();
    });
  });

  async function loadOrders() {
    const container = document.getElementById("tab-orders");
    container.innerHTML = `<div class="skeleton" style="height:220px;border-radius:var(--radius-lg);"></div>`;

    try {
      const data = await API.get("/orders/my?page_size=30");
      const orders = data.items || [];
      if (!orders.length) {
        container.innerHTML = `
          <div class="empty-state">
            <div class="empty-icon">🧾</div>
            <h3>No orders yet</h3>
            <p>When you place an order, you'll be able to follow kitchen progress and view receipts right here.</p>
            <a href="menu.html" class="btn btn-primary">Order Your First Meal</a>
          </div>`;
        return;
      }

      container.innerHTML = `
        <div style="display:flex;flex-direction:column;gap:1.25rem;">
          ${orders
            .map((order) => {
              const canCancel = order.status === "Pending" || order.status === "Confirmed";
              return `
                <article class="card">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;flex-wrap:wrap;gap:0.75rem;">
                    <div>
                      <div style="font-size:0.76rem;color:var(--muted);text-transform:uppercase;font-weight:700;">Order ${UI.escapeHtml(order.order_number)}</div>
                      <div style="font-weight:700;font-size:1.1rem;">${UI.formatCurrency(order.total_amount)} &middot; <span style="font-weight:500;color:var(--muted);font-size:0.86rem;">${UI.escapeHtml(order.payment_method)} (${UI.escapeHtml(order.payment_status)})</span></div>
                      <div style="font-size:0.82rem;color:var(--muted);">Placed ${UI.formatDateTime(order.placed_at || order.created_at)}</div>
                    </div>
                    <div style="display:flex;align-items:center;gap:0.6rem;">
                      ${UI.statusBadge(order.status)}
                      ${canCancel ? `<button type="button" class="btn btn-danger-outline btn-sm" data-cancel-order="${UI.escapeHtml(order.id)}">Cancel</button>` : ""}
                    </div>
                  </div>

                  ${renderTracker(order.status)}

                  <div style="border-top:1px solid var(--border);padding-top:0.85rem;display:grid;grid-template-columns:1.2fr 1fr;gap:1rem;">
                    <div>
                      <div style="font-size:0.78rem;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:0.4rem;">Items</div>
                      ${(order.items || [])
                        .map(
                          (item) => `
                          <div style="display:flex;justify-content:space-between;font-size:0.88rem;padding-block:0.15rem;">
                            <span>${item.quantity}× ${UI.escapeHtml(item.product_name)}</span>
                            <span>${UI.formatCurrency(item.line_total)}</span>
                          </div>`
                        )
                        .join("")}
                      <div style="font-size:0.78rem;color:var(--muted);margin-top:0.45rem;">
                        Subtotal ${UI.formatCurrency(order.subtotal)} · Tax ${UI.formatCurrency(order.tax_amount)} · Delivery ${UI.formatCurrency(order.delivery_fee)}
                      </div>
                    </div>
                    <div style="font-size:0.85rem;color:var(--ink-soft);">
                      <div style="font-size:0.78rem;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:0.4rem;">Delivery Address</div>
                      <div>${UI.escapeHtml(order.delivery_address_text)}</div>
                      ${order.special_instructions ? `<div style="margin-top:0.4rem;color:var(--muted);"><em>Note: ${UI.escapeHtml(order.special_instructions)}</em></div>` : ""}
                    </div>
                  </div>
                </article>`;
            })
            .join("")}
        </div>
      `;

      container.querySelectorAll("[data-cancel-order]").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm("Cancel this order?")) return;
          btn.disabled = true;
          try {
            await API.post(`/orders/${btn.dataset.cancelOrder}/cancel`, {
              reason: "Cancelled by customer",
            });
            UI.toast("Order cancelled", "info");
            loadOrders();
          } catch (err) {
            UI.toast(err.message, "error");
            btn.disabled = false;
          }
        };
      });
    } catch (err) {
      container.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  async function loadProfile() {
    const container = document.getElementById("tab-profile");
    const synced = await Auth.syncProfile();
    if (synced) user = synced;

    container.innerHTML = `
      <div class="card" style="max-width:560px;">
        <h2 class="card-title">Personal Information</h2>
        <div id="profile-alert" style="margin-bottom:1rem;"></div>
        <form id="profile-form" class="auth-form">
          <div class="field">
            <label>Email Address</label>
            <input class="input" type="email" value="${UI.escapeHtml(user.email)}" disabled style="background:var(--bg-subtle);">
            <span class="form-hint">Account role: <strong>${UI.escapeHtml(user.role)}</strong></span>
          </div>
          <div class="field">
            <label for="prof-name">Full Name</label>
            <input id="prof-name" class="input" type="text" required minlength="2" value="${UI.escapeHtml(user.full_name)}">
          </div>
          <div class="field">
            <label for="prof-phone">Phone Number</label>
            <input id="prof-phone" class="input" type="tel" minlength="7" maxlength="20" value="${UI.escapeHtml(user.phone || "")}">
          </div>
          <button type="submit" class="btn btn-primary" id="prof-save-btn">Save Changes</button>
        </form>
      </div>
    `;

    document.getElementById("profile-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const alertBox = document.getElementById("profile-alert");
      const btn = document.getElementById("prof-save-btn");
      btn.disabled = true;
      alertBox.innerHTML = "";
      try {
        const updated = await API.patch("/users/me", {
          full_name: document.getElementById("prof-name").value.trim(),
          phone: document.getElementById("prof-phone").value.trim() || null,
        });
        localStorage.setItem("se_user_profile", JSON.stringify(updated));
        user = updated;
        if (greeting) greeting.textContent = `Welcome, ${updated.full_name.split(" ")[0]}`;
        UI.renderHeader("orders");
        alertBox.innerHTML = `<div class="form-success">Profile updated successfully.</div>`;
        UI.toast("Profile saved", "success");
      } catch (err) {
        alertBox.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
      } finally {
        btn.disabled = false;
      }
    });
  }

  async function loadAddresses() {
    const container = document.getElementById("tab-addresses");
    container.innerHTML = `<div class="skeleton" style="height:180px;"></div>`;

    try {
      const addresses = await API.get("/users/me/addresses");
      container.innerHTML = `
        <div class="split-layout">
          <div style="display:flex;flex-direction:column;gap:0.9rem;">
            ${
              addresses.length
                ? addresses
                    .map(
                      (a) => `
                      <div class="card">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.5rem;">
                          <div>
                            <span class="pill" style="background:var(--brand-soft);color:var(--brand);">${UI.escapeHtml(a.label)}</span>
                            ${a.is_default ? `<span class="pill pill-veg" style="border:1px solid var(--olive);margin-left:0.3rem;">Default</span>` : ""}
                            <div style="font-weight:700;margin-top:0.5rem;">${UI.escapeHtml(a.recipient_name)} · ${UI.escapeHtml(a.phone)}</div>
                            <div style="font-size:0.88rem;color:var(--muted);">
                              ${UI.escapeHtml(a.street_line1)}${a.street_line2 ? `, ${UI.escapeHtml(a.street_line2)}` : ""},
                              ${UI.escapeHtml(a.city)}, ${UI.escapeHtml(a.state)} ${UI.escapeHtml(a.postal_code)}
                            </div>
                          </div>
                          <button type="button" class="btn btn-danger-outline btn-sm" data-del-addr="${UI.escapeHtml(a.id)}">Delete</button>
                        </div>
                      </div>`
                    )
                    .join("")
                : `<div class="empty-state"><h3>No saved addresses</h3><p>Add an address for faster one-click checkout next time.</p></div>`
            }
          </div>

          <form class="card" id="addr-form">
            <h2 class="card-title">Add New Address</h2>
            <div class="auth-form">
              <div class="form-grid-2">
                <div class="field"><label>Label</label><input id="a-label" class="input" value="Home" required></div>
                <div class="field"><label>Recipient Name</label><input id="a-name" class="input" value="${UI.escapeHtml(user.full_name)}" required></div>
              </div>
              <div class="field"><label>Phone</label><input id="a-phone" class="input" value="${UI.escapeHtml(user.phone || "")}" required></div>
              <div class="field"><label>Street Line 1</label><input id="a-s1" class="input" required placeholder="House / Flat & Street"></div>
              <div class="field"><label>Street Line 2</label><input id="a-s2" class="input" placeholder="Area / Colony (Optional)"></div>
              <div class="form-grid-2">
                <div class="field"><label>City</label><input id="a-city" class="input" required></div>
                <div class="field"><label>State</label><input id="a-state" class="input" required></div>
              </div>
              <div class="form-grid-2">
                <div class="field"><label>Postal Code</label><input id="a-zip" class="input" required></div>
                <div class="field"><label>Landmark</label><input id="a-land" class="input"></div>
              </div>
              <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.86rem;">
                <input id="a-default" type="checkbox"> Set as default address
              </label>
              <button type="submit" class="btn btn-primary">Save Address</button>
            </div>
          </form>
        </div>
      `;

      container.querySelectorAll("[data-del-addr]").forEach((btn) => {
        btn.onclick = async () => {
          if (!confirm("Delete this saved address?")) return;
          try {
            await API.delete(`/users/me/addresses/${btn.dataset.delAddr}`);
            UI.toast("Address deleted", "info");
            loadAddresses();
          } catch (err) {
            UI.toast(err.message, "error");
          }
        };
      });

      document.getElementById("addr-form").addEventListener("submit", async (e) => {
        e.preventDefault();
        try {
          await API.post("/users/me/addresses", {
            label: document.getElementById("a-label").value.trim(),
            recipient_name: document.getElementById("a-name").value.trim(),
            phone: document.getElementById("a-phone").value.trim(),
            street_line1: document.getElementById("a-s1").value.trim(),
            street_line2: document.getElementById("a-s2").value.trim() || null,
            city: document.getElementById("a-city").value.trim(),
            state: document.getElementById("a-state").value.trim(),
            postal_code: document.getElementById("a-zip").value.trim(),
            landmark: document.getElementById("a-land").value.trim() || null,
            is_default: document.getElementById("a-default").checked,
          });
          UI.toast("Address saved!", "success");
          loadAddresses();
        } catch (err) {
          UI.toast(err.message, "error");
        }
      });
    } catch (err) {
      container.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
    }
  }

  await loadOrders();
});
