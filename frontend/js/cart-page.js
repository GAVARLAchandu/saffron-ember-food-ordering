/**
 * Shopping cart page controller with dynamic quantity controls
 * and server-verified pricing breakdown.
 */
document.addEventListener("DOMContentLoaded", () => {
  UI.renderHeader("cart");
  UI.renderFooter();

  const root = document.getElementById("cart-root");

  async function render() {
    const items = Cart.getItems();
    if (!items.length) {
      root.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🛒</div>
          <h3>Your cart is empty</h3>
          <p>Explore our wood-fired flatbreads, signature curries, and charcoal starters to start your order.</p>
          <a href="menu.html" class="btn btn-primary btn-lg">Browse Menu</a>
        </div>`;
      return;
    }

    root.innerHTML = `
      <div class="split-layout">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.15rem;">
            <h2 class="card-title" style="margin:0;">Selected Dishes (${Cart.getCount()})</h2>
            <button type="button" class="btn btn-ghost btn-sm" id="clear-cart-btn" style="color:var(--danger);">Clear Cart</button>
          </div>
          <div id="cart-items-list">
            ${items
              .map(
                (item) => `
                <div class="cart-item" data-pid="${UI.escapeHtml(item.product_id)}">
                  <img class="cart-thumb" src="${UI.escapeHtml(item.image_url || UI.FALLBACK_IMAGE)}" alt="${UI.escapeHtml(item.name)}" onerror="this.src='${UI.FALLBACK_IMAGE}'">
                  <div>
                    <div style="font-weight:700;margin-bottom:0.2rem;">${UI.escapeHtml(item.name)}</div>
                    <div style="font-size:0.84rem;color:var(--muted);">${UI.formatCurrency(item.price)} each</div>
                    <button type="button" class="btn btn-ghost btn-sm" data-remove="${UI.escapeHtml(item.product_id)}" style="padding:0.2rem 0;color:var(--danger);font-size:0.8rem;margin-top:0.25rem;">
                      Remove
                    </button>
                  </div>
                  <div class="cart-item-actions" style="text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:0.45rem;">
                    <div class="qty-control">
                      <button type="button" class="qty-btn" data-dec="${UI.escapeHtml(item.product_id)}">−</button>
                      <span class="qty-value">${item.quantity}</span>
                      <button type="button" class="qty-btn" data-inc="${UI.escapeHtml(item.product_id)}">+</button>
                    </div>
                    <div style="font-weight:700;">${UI.formatCurrency(item.price * item.quantity)}</div>
                  </div>
                </div>`
              )
              .join("")}
          </div>
        </div>

        <aside class="card card-sticky" id="cart-summary-card">
          <h2 class="card-title">Bill Summary</h2>
          <div class="skeleton" style="height:140px;"></div>
        </aside>
      </div>
    `;

    root.querySelector("#clear-cart-btn").onclick = () => {
      Cart.clear();
      UI.toast("Cart cleared", "info");
    };

    root.querySelectorAll("[data-dec]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.dec;
        const curr = Cart.getItems().find((i) => i.product_id === pid);
        if (curr) Cart.updateQuantity(pid, curr.quantity - 1);
      };
    });

    root.querySelectorAll("[data-inc]").forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.dataset.inc;
        const curr = Cart.getItems().find((i) => i.product_id === pid);
        if (curr) Cart.updateQuantity(pid, curr.quantity + 1);
      };
    });

    root.querySelectorAll("[data-remove]").forEach((btn) => {
      btn.onclick = () => {
        Cart.removeItem(btn.dataset.remove);
        UI.toast("Item removed from cart", "info");
      };
    });

    const summaryCard = document.getElementById("cart-summary-card");
    const quote = await Cart.fetchServerQuote();
    if (!quote || !summaryCard) return;

    const deliveryNote =
      Number(quote.amount_to_free_delivery) > 0
        ? `Add ${UI.formatCurrency(quote.amount_to_free_delivery)} more to unlock free delivery!`
        : `🎉 You've unlocked FREE delivery!`;

    const taxPct = Math.round(Number(quote.tax_rate) * 1000) / 10;

    summaryCard.innerHTML = `
      <h2 class="card-title">Bill Summary</h2>
      ${
        quote.is_estimate
          ? `<div class="notice-banner" style="margin-bottom:0.85rem;font-size:0.78rem;">Offline estimate shown (${UI.escapeHtml(quote.estimate_error)}). Exact pricing is verified on checkout.</div>`
          : `<div style="font-size:0.76rem;color:var(--olive);font-weight:600;margin-bottom:0.65rem;">✓ Verified live by backend server</div>`
      }
      <div class="summary-row">
        <span>Subtotal</span>
        <span>${UI.formatCurrency(quote.subtotal)}</span>
      </div>
      <div class="summary-row">
        <span>GST / Tax (${taxPct}%)</span>
        <span>${UI.formatCurrency(quote.tax_amount)}</span>
      </div>
      <div class="summary-row">
        <span>Delivery Fee</span>
        <span>${Number(quote.delivery_fee) === 0 ? '<strong style="color:var(--olive);">FREE</strong>' : UI.formatCurrency(quote.delivery_fee)}</span>
      </div>
      <div class="delivery-banner">${deliveryNote}</div>
      <div class="summary-row total">
        <span>Total Payable</span>
        <span>${UI.formatCurrency(quote.total_amount)}</span>
      </div>
      <a href="checkout.html" class="btn btn-primary btn-block btn-lg" style="margin-top:1.15rem;">
        Proceed to Checkout →
      </a>
      <a href="menu.html" class="btn btn-ghost btn-block btn-sm" style="margin-top:0.5rem;">
        + Add More Dishes
      </a>
    `;
  }

  window.addEventListener("cart:updated", render);
  render();
});
