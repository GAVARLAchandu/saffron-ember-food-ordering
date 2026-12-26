/**
 * Homepage dynamic loader: categories & chef's featured dishes.
 */
document.addEventListener("DOMContentLoaded", async () => {
  UI.renderHeader("home");
  UI.renderFooter();

  const catGrid = document.getElementById("home-categories");
  const featGrid = document.getElementById("home-featured");

  catGrid.innerHTML = Array.from({ length: 6 })
    .map(() => `<div class="skeleton" style="aspect-ratio:4/4.2;border-radius:var(--radius-lg);"></div>`)
    .join("");
  featGrid.innerHTML = UI.renderProductSkeletons(4);

  const productsById = new Map();

  try {
    const [categories, productList] = await Promise.all([
      API.get("/categories", { skipAuth: true }),
      API.get("/products?is_featured=true&page_size=8", { skipAuth: true }),
    ]);

    if (categories.length === 0) {
      catGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3>No categories yet</h3><p>Run <code>database/seed.sql</code> in Supabase or add categories via the Admin Dashboard.</p></div>`;
    } else {
      catGrid.innerHTML = categories
        .map(
          (cat) => `
          <a href="menu.html?category=${encodeURIComponent(cat.slug)}" class="category-card">
            <img src="${UI.escapeHtml(cat.image_url || UI.FALLBACK_IMAGE)}" alt="${UI.escapeHtml(cat.name)}" loading="lazy" onerror="this.src='${UI.FALLBACK_IMAGE}'">
            <div class="category-card-overlay">
              <h3>${UI.escapeHtml(cat.name)}</h3>
              <span>${cat.product_count ?? 0} dish${cat.product_count === 1 ? "" : "es"}</span>
            </div>
          </a>`
        )
        .join("");
    }

    const items = productList.items || [];
    items.forEach((p) => productsById.set(p.id, p));

    if (items.length === 0) {
      featGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3>Menu coming soon</h3><p>Run <code>database/seed.sql</code> or add dishes in the Admin Dashboard.</p></div>`;
    } else {
      featGrid.innerHTML = items.map(UI.buildProductCard).join("");
    }
  } catch (err) {
    UI.showBackendNotice(err);
    catGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3>Categories unavailable</h3><p>${UI.escapeHtml(err.message)}</p></div>`;
    featGrid.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><h3>Featured dishes unavailable</h3><p>${UI.escapeHtml(err.message)}</p></div>`;
  }

  featGrid.addEventListener("click", (e) => {
    const addBtn = e.target.closest("[data-add-product]");
    if (addBtn) {
      const product = productsById.get(addBtn.dataset.addProduct);
      if (product) Cart.addItem(product, 1);
      return;
    }
    const openEl = e.target.closest("[data-open-product]");
    if (openEl) {
      const product = productsById.get(openEl.dataset.openProduct);
      if (product) UI.openProductModal(product);
    }
  });
});
