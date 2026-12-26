/**
 * Persistent Shopping Cart Store.
 * Stores selected product metadata & validated quantities in localStorage.
 * Authoritative totals are always recalculated by POST /api/v1/cart/quote
 * and again inside POST /api/v1/orders.
 */
const Cart = (() => {
  const STORAGE_KEY = "se_cart_items";

  function readItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (i) => i && i.product_id && Number.isInteger(i.quantity) && i.quantity > 0
      );
    } catch (_e) {
      return [];
    }
  }

  function writeItems(items) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    updateBadge();
    window.dispatchEvent(new CustomEvent("cart:updated", { detail: items }));
  }

  function getCount() {
    return readItems().reduce((sum, item) => sum + item.quantity, 0);
  }

  function updateBadge() {
    const badge = document.getElementById("nav-cart-badge");
    if (badge) badge.textContent = String(getCount());
  }

  function addItem(product, quantity = 1) {
    const qty = Math.floor(Number(quantity));
    const maxQty = window.APP_CONFIG.MAX_ITEM_QUANTITY || 25;
    if (!Number.isFinite(qty) || qty < 1) {
      window.UI.toast("Please enter a valid quantity.", "error");
      return;
    }

    const items = readItems();
    const existing = items.find((i) => i.product_id === product.id);
    if (existing) {
      if (existing.quantity + qty > maxQty) {
        window.UI.toast(`Maximum ${maxQty} units allowed per dish.`, "warning");
        existing.quantity = maxQty;
      } else {
        existing.quantity += qty;
      }
      // Keep display metadata fresh
      existing.name = product.name;
      existing.price = Number(product.price);
      existing.image_url = product.image_url || existing.image_url;
    } else {
      items.push({
        product_id: product.id,
        name: product.name,
        price: Number(product.price),
        image_url: product.image_url || null,
        is_vegetarian: Boolean(product.is_vegetarian),
        quantity: Math.min(qty, maxQty),
      });
    }

    writeItems(items);
    window.UI.toast(`${product.name} added to cart`, "success");
  }

  function updateQuantity(productId, newQuantity) {
    const qty = Math.floor(Number(newQuantity));
    const maxQty = window.APP_CONFIG.MAX_ITEM_QUANTITY || 25;
    if (!Number.isFinite(qty)) return;
    if (qty <= 0) {
      removeItem(productId);
      return;
    }
    const items = readItems();
    const item = items.find((i) => i.product_id === productId);
    if (!item) return;
    if (qty > maxQty) {
      window.UI.toast(`Maximum ${maxQty} units allowed per dish.`, "warning");
      item.quantity = maxQty;
    } else {
      item.quantity = qty;
    }
    writeItems(items);
  }

  function removeItem(productId) {
    const items = readItems().filter((i) => i.product_id !== productId);
    writeItems(items);
  }

  function clear() {
    writeItems([]);
  }

  /**
   * Request authoritative pricing breakdown from FastAPI backend.
   * Falls back to an explicitly marked local estimate only if server is offline.
   */
  async function fetchServerQuote() {
    const items = readItems();
    if (!items.length) return null;

    const payload = {
      items: items.map((i) => ({ product_id: i.product_id, quantity: i.quantity })),
    };

    try {
      const quote = await window.API.post("/cart/quote", payload, { skipAuth: true });
      return { ...quote, is_estimate: false };
    } catch (err) {
      // Compute display estimate for offline preview, clearly flagged.
      const subtotal = items.reduce((s, i) => s + Number(i.price || 0) * i.quantity, 0);
      const taxRate = window.APP_CONFIG.TAX_RATE;
      const taxAmount = Math.round(subtotal * taxRate * 100) / 100;
      const threshold = window.APP_CONFIG.FREE_DELIVERY_THRESHOLD;
      const deliveryFee = subtotal >= threshold ? 0 : window.APP_CONFIG.DEFAULT_DELIVERY_FEE;
      const total = Math.round((subtotal + taxAmount + deliveryFee) * 100) / 100;
      return {
        items: items.map((i) => ({
          product_id: i.product_id,
          product_name: i.name,
          product_image_url: i.image_url,
          unit_price: i.price,
          quantity: i.quantity,
          line_total: i.price * i.quantity,
        })),
        subtotal,
        tax_rate: taxRate,
        tax_amount: taxAmount,
        delivery_fee: deliveryFee,
        free_delivery_threshold: threshold,
        amount_to_free_delivery: Math.max(0, threshold - subtotal),
        total_amount: total,
        is_estimate: true,
        estimate_error: err.message,
      };
    }
  }

  return {
    getItems: readItems,
    getCount,
    updateBadge,
    addItem,
    updateQuantity,
    removeItem,
    clear,
    fetchServerQuote,
  };
})();
window.Cart = Cart;
