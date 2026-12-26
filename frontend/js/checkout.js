/**
 * Checkout page controller: saved addresses, delivery details,
 * Cash on Delivery order submission, and order confirmation screen.
 */
document.addEventListener("DOMContentLoaded", async () => {
  UI.renderHeader("checkout");
  UI.renderFooter();

  const root = document.getElementById("checkout-root");
  const items = Cart.getItems();

  if (!items.length) {
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🛒</div>
        <h3>Nothing to check out yet</h3>
        <p>Add some dishes from the menu before proceeding to checkout.</p>
        <a href="menu.html" class="btn btn-primary btn-lg">Explore Menu</a>
      </div>`;
    return;
  }

  if (!Auth.isAuthenticated()) {
    root.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">🔐</div>
        <h3>Sign in to complete your order</h3>
        <p>Sign in or create a free account so we can securely save your order, calculate your bill, and let you track delivery status.</p>
        <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;">
          <a href="login.html?next=checkout.html" class="btn btn-primary btn-lg">Sign In</a>
          <a href="register.html" class="btn btn-outline btn-lg">Create Account</a>
        </div>
      </div>`;
    return;
  }

  const user = Auth.getUser();
  let savedAddresses = [];
  let quote = null;

  root.innerHTML = `<div class="skeleton" style="height:360px;border-radius:var(--radius-lg);"></div>`;

  try {
    [savedAddresses, quote] = await Promise.all([
      API.get("/users/me/addresses").catch(() => []),
      Cart.fetchServerQuote(),
    ]);
  } catch (err) {
    UI.toast(err.message, "error");
  }

  const defaultAddr = savedAddresses.find((a) => a.is_default) || savedAddresses[0] || null;
  const taxPct = quote ? Math.round(Number(quote.tax_rate) * 1000) / 10 : 5;

  root.innerHTML = `
    <div id="checkout-alert" style="margin-bottom:1.25rem;"></div>
    <div class="split-layout">
      <form class="card" id="checkout-form">
        <h2 class="card-title">1. Contact Details</h2>
        <div class="form-grid-2" style="margin-bottom:1.25rem;">
          <div class="field">
            <label for="co-name">Full Name *</label>
            <input id="co-name" class="input" type="text" required minlength="2" value="${UI.escapeHtml(defaultAddr?.recipient_name || user.full_name || "")}">
          </div>
          <div class="field">
            <label for="co-phone">Phone Number *</label>
            <input id="co-phone" class="input" type="tel" required minlength="7" maxlength="20" value="${UI.escapeHtml(defaultAddr?.phone || user.phone || "")}" placeholder="+91 98765 43210">
          </div>
        </div>
        <div class="field" style="margin-bottom:1.75rem;">
          <label for="co-email">Email Address *</label>
          <input id="co-email" class="input" type="email" required value="${UI.escapeHtml(user.email || "")}">
        </div>

        <h2 class="card-title">2. Delivery Address</h2>
        ${
          savedAddresses.length
            ? `<div style="margin-bottom:1rem;">
                 <label style="font-size:0.82rem;font-weight:600;color:var(--ink-soft);display:block;margin-bottom:0.45rem;">Use a saved address</label>
                 <div style="display:flex;gap:0.5rem;flex-wrap:wrap;" id="saved-addr-chips">
                   ${savedAddresses
                     .map(
                       (a, idx) => `
                       <button type="button" class="chip ${defaultAddr && a.id === defaultAddr.id ? "active" : ""}" data-addr-idx="${idx}">
                         ${UI.escapeHtml(a.label)}: ${UI.escapeHtml(a.street_line1.slice(0, 24))}
                       </button>`
                     )
                     .join("")}
                 </div>
               </div>`
            : ""
        }
        <div class="field" style="margin-bottom:1rem;">
          <label for="co-street1">Street Address / House No. *</label>
          <input id="co-street1" class="input" type="text" required minlength="4" value="${UI.escapeHtml(defaultAddr?.street_line1 || "")}" placeholder="Flat 402, Amber Residency, MG Road">
        </div>
        <div class="field" style="margin-bottom:1rem;">
          <label for="co-street2">Apartment / Area (Optional)</label>
          <input id="co-street2" class="input" type="text" value="${UI.escapeHtml(defaultAddr?.street_line2 || "")}" placeholder="Indiranagar">
        </div>
        <div class="form-grid-2" style="margin-bottom:1rem;">
          <div class="field">
            <label for="co-city">City *</label>
            <input id="co-city" class="input" type="text" required value="${UI.escapeHtml(defaultAddr?.city || "")}" placeholder="Bengaluru">
          </div>
          <div class="field">
            <label for="co-state">State *</label>
            <input id="co-state" class="input" type="text" required value="${UI.escapeHtml(defaultAddr?.state || "")}" placeholder="Karnataka">
          </div>
        </div>
        <div class="form-grid-2" style="margin-bottom:1rem;">
          <div class="field">
            <label for="co-postal">Postal / PIN Code *</label>
            <input id="co-postal" class="input" type="text" required minlength="3" value="${UI.escapeHtml(defaultAddr?.postal_code || "")}" placeholder="560038">
          </div>
          <div class="field">
            <label for="co-landmark">Landmark (Optional)</label>
            <input id="co-landmark" class="input" type="text" value="${UI.escapeHtml(defaultAddr?.landmark || "")}" placeholder="Near Metro Station">
          </div>
        </div>

        <label style="display:flex;align-items:center;gap:0.5rem;font-size:0.86rem;margin-bottom:1.5rem;cursor:pointer;">
          <input id="co-save-addr" type="checkbox">
          Save this address to my address book
        </label>

        <div class="field" style="margin-bottom:1.75rem;">
          <label for="co-notes">Special Instructions (Optional)</label>
          <textarea id="co-notes" class="textarea" maxlength="500" placeholder="Less spicy, extra mint chutney, ring doorbell twice..."></textarea>
        </div>

        <h2 class="card-title">3. Payment Method</h2>
        <div style="display:flex;flex-direction:column;gap:0.7rem;margin-bottom:1.75rem;">
          <label class="payment-option selected">
            <input type="radio" name="payment_method" value="COD" checked style="margin-top:0.2rem;">
            <div>
              <strong>Cash on Delivery (COD)</strong>
              <div style="font-size:0.82rem;color:var(--muted);">Pay with cash or UPI directly at your doorstep upon delivery.</div>
            </div>
          </label>
          <div class="payment-option disabled" title="Online payments coming soon">
            <input type="radio" name="payment_method" value="Online" disabled style="margin-top:0.2rem;">
            <div>
              <strong>Online Payment (Coming Soon)</strong>
              <div style="font-size:0.82rem;color:var(--muted);">Extensible gateway layer is architected on the backend for future Razorpay / Stripe integration.</div>
            </div>
          </div>
        </div>

        <button type="submit" class="btn btn-primary btn-block btn-lg" id="place-order-btn">
          Place Order (Cash on Delivery)
        </button>
      </form>

      <aside class="card card-sticky">
        <h2 class="card-title">Order Review</h2>
        <div style="display:flex;flex-direction:column;gap:0.65rem;margin-bottom:1rem;padding-bottom:1rem;border-bottom:1px solid var(--border);">
          ${(quote ? quote.items : items)
            .map(
              (i) => `
              <div style="display:flex;justify-content:space-between;gap:0.75rem;font-size:0.88rem;">
                <span><strong>${i.quantity}×</strong> ${UI.escapeHtml(i.product_name || i.name)}</span>
                <span style="white-space:nowrap;">${UI.formatCurrency(i.line_total ?? i.price * i.quantity)}</span>
              </div>`
            )
            .join("")}
        </div>
        ${
          quote
            ? `<div class="summary-row"><span>Subtotal</span><span>${UI.formatCurrency(quote.subtotal)}</span></div>
               <div class="summary-row"><span>GST / Tax (${taxPct}%)</span><span>${UI.formatCurrency(quote.tax_amount)}</span></div>
               <div class="summary-row"><span>Delivery Fee</span><span>${Number(quote.delivery_fee) === 0 ? '<strong style="color:var(--olive);">FREE</strong>' : UI.formatCurrency(quote.delivery_fee)}</span></div>
               <div class="summary-row total"><span>Total Payable</span><span>${UI.formatCurrency(quote.total_amount)}</span></div>
               <p class="form-hint" style="margin-top:0.75rem;">
                 ${quote.is_estimate ? "⚠️ Offline estimate shown. Final total will be verified by the backend upon submission." : "✓ Authoritative total verified live by FastAPI backend."}
               </p>`
            : ""
        }
      </aside>
    </div>
  `;

  // Fill address fields when a saved address chip is clicked
  const chipsWrap = document.getElementById("saved-addr-chips");
  if (chipsWrap) {
    chipsWrap.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-addr-idx]");
      if (!btn) return;
      const addr = savedAddresses[Number(btn.dataset.addrIdx)];
      if (!addr) return;
      chipsWrap.querySelectorAll(".chip").forEach((c) => c.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("co-name").value = addr.recipient_name || "";
      document.getElementById("co-phone").value = addr.phone || "";
      document.getElementById("co-street1").value = addr.street_line1 || "";
      document.getElementById("co-street2").value = addr.street_line2 || "";
      document.getElementById("co-city").value = addr.city || "";
      document.getElementById("co-state").value = addr.state || "";
      document.getElementById("co-postal").value = addr.postal_code || "";
      document.getElementById("co-landmark").value = addr.landmark || "";
    });
  }

  const form = document.getElementById("checkout-form");
  const alertBox = document.getElementById("checkout-alert");
  const submitBtn = document.getElementById("place-order-btn");

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    alertBox.innerHTML = "";
    submitBtn.disabled = true;
    submitBtn.innerHTML = '<span class="spinner"></span> Confirming order...';

    const payload = {
      items: Cart.getItems().map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
      customer_name: document.getElementById("co-name").value.trim(),
      customer_email: document.getElementById("co-email").value.trim(),
      customer_phone: document.getElementById("co-phone").value.trim(),
      delivery_address: {
        street_line1: document.getElementById("co-street1").value.trim(),
        street_line2: document.getElementById("co-street2").value.trim() || null,
        city: document.getElementById("co-city").value.trim(),
        state: document.getElementById("co-state").value.trim(),
        postal_code: document.getElementById("co-postal").value.trim(),
        landmark: document.getElementById("co-landmark").value.trim() || null,
      },
      special_instructions: document.getElementById("co-notes").value.trim() || null,
      payment_method: "COD",
      save_address: document.getElementById("co-save-addr").checked,
      address_label: "Saved Address",
    };

    try {
      const order = await API.post("/orders", payload);
      Cart.clear();
      UI.toast(`Order ${order.order_number} placed!`, "success");
      renderConfirmation(order);
    } catch (err) {
      alertBox.innerHTML = `<div class="form-error">${UI.escapeHtml(err.message)}</div>`;
      window.scrollTo({ top: 0, behavior: "smooth" });
      submitBtn.disabled = false;
      submitBtn.textContent = "Place Order (Cash on Delivery)";
    }
  });

  function renderConfirmation(order) {
    root.innerHTML = `
      <div class="card" style="max-width:680px;margin-inline:auto;text-align:center;padding:2.75rem 2rem;">
        <div style="width:72px;height:72px;border-radius:50%;background:var(--olive-soft);color:var(--olive);display:grid;place-items:center;font-size:2rem;margin:0 auto 1.25rem;">
          ✓
        </div>
        <div class="eyebrow" style="justify-content:center;">Order Confirmed</div>
        <h2 style="font-size:2rem;margin-bottom:0.5rem;">Thank you, ${UI.escapeHtml(order.customer_name.split(" ")[0])}!</h2>
        <p style="color:var(--muted);margin-bottom:1.5rem;">
          Your order has been received by our kitchen and saved securely. Please keep cash ready upon delivery.
        </p>

        <div style="background:var(--bg);border:1px solid var(--border);border-radius:var(--radius-md);padding:1.25rem;text-align:left;margin-bottom:1.5rem;">
          <div style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.75rem;">
            <div>
              <div style="font-size:0.75rem;color:var(--muted);text-transform:uppercase;font-weight:700;">Order ID</div>
              <div style="font-size:1.15rem;font-weight:700;">${UI.escapeHtml(order.order_number)}</div>
            </div>
            <div>${UI.statusBadge(order.status)}</div>
          </div>
          <div style="font-size:0.86rem;color:var(--ink-soft);margin-bottom:0.75rem;">
            <strong>Delivering to:</strong> ${UI.escapeHtml(order.delivery_address_text)}
          </div>
          <div style="border-top:1px solid var(--border);padding-top:0.75rem;">
            ${(order.items || [])
              .map(
                (item) => `
                <div style="display:flex;justify-content:space-between;font-size:0.88rem;padding-block:0.2rem;">
                  <span>${item.quantity}× ${UI.escapeHtml(item.product_name)}</span>
                  <span>${UI.formatCurrency(item.line_total)}</span>
                </div>`
              )
              .join("")}
            <div class="summary-row total" style="margin-top:0.5rem;padding-top:0.65rem;">
              <span>Total (Cash on Delivery)</span>
              <span>${UI.formatCurrency(order.total_amount)}</span>
            </div>
          </div>
        </div>

        <div style="display:flex;gap:0.75rem;justify-content:center;flex-wrap:wrap;">
          <a href="orders.html" class="btn btn-primary btn-lg">Track Order Status</a>
          <a href="menu.html" class="btn btn-outline btn-lg">Back to Menu</a>
        </div>
      </div>
    `;
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
});
