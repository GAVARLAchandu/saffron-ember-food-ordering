/**
 * Menu page controller: live search, category chips, price range,
 * dietary toggles, sorting, and product detail modal.
 */
document.addEventListener("DOMContentLoaded", async () => {
  UI.renderHeader("menu");
  UI.renderFooter();

  const params = new URLSearchParams(window.location.search);
  const state = {
    search: params.get("search") || "",
    category: params.get("category") || "",
    min_price: params.get("min_price") || "",
    max_price: params.get("max_price") || "",
    sort: params.get("sort") || "featured",
    is_vegetarian: params.get("is_vegetarian") === "true",
    is_spicy: params.get("is_spicy") === "true",
  };

  const searchInput = document.getElementById("search-input");
  const minInput = document.getElementById("min-price");
  const maxInput = document.getElementById("max-price");
  const sortSelect = document.getElementById("sort-select");
  const chipsContainer = document.getElementById("category-chips");
  const vegToggle = document.getElementById("veg-toggle");
  const spicyToggle = document.getElementById("spicy-toggle");
  const countLabel = document.getElementById("results-count");
  const grid = document.getElementById("menu-products");
  const form = document.getElementById("menu-filter-form");
  const resetBtn = document.getElementById("reset-filters-btn");

  const productsById = new Map();

  function syncControlsFromState() {
    searchInput.value = state.search;
    minInput.value = state.min_price;
    maxInput.value = state.max_price;
    sortSelect.value = state.sort;
    vegToggle.classList.toggle("active", state.is_vegetarian);
    spicyToggle.classList.toggle("active", state.is_spicy);
    chipsContainer.querySelectorAll(".chip").forEach((chip) => {
      chip.classList.toggle("active", chip.dataset.category === state.category);
    });
  }

  async function loadCategories() {
    try {
      const categories = await API.get("/categories", { skipAuth: true });
      const html = [
        `<button type="button" class="chip ${state.category === "" ? "active" : ""}" data-category="">All Categories</button>`,
        ...categories.map(
          (c) => `
          <button type="button" class="chip ${state.category === c.slug ? "active" : ""}" data-category="${UI.escapeHtml(c.slug)}">
            ${UI.escapeHtml(c.name)} (${c.product_count ?? 0})
          </button>`
        ),
      ].join("");
      chipsContainer.innerHTML = html;
    } catch (err) {
      UI.showBackendNotice(err);
    }
  }

  async function loadProducts() {
    grid.innerHTML = UI.renderProductSkeletons(8);
    const qs = new URLSearchParams();
    if (state.search) qs.set("search", state.search);
    if (state.category) qs.set("category", state.category);
    if (state.min_price !== "") qs.set("min_price", state.min_price);
    if (state.max_price !== "") qs.set("max_price", state.max_price);
    if (state.is_vegetarian) qs.set("is_vegetarian", "true");
    if (state.is_spicy) qs.set("is_spicy", "true");
    if (state.sort) qs.set("sort", state.sort);
    qs.set("page_size", "48");

    try {
      const data = await API.get(`/products?${qs.toString()}`, { skipAuth: true });
      const items = data.items || [];
      productsById.clear();
      items.forEach((p) => productsById.set(p.id, p));

      countLabel.textContent = `${data.total ?? items.length} dish${items.length === 1 ? "" : "es"} found`;

      if (!items.length) {
        grid.innerHTML = `
          <div class="empty-state" style="grid-column:1/-1;">
            <div class="empty-icon">🍽️</div>
            <h3>No dishes matched your filters</h3>
            <p>Try clearing the search query or adjusting the price range to explore more of our menu.</p>
            <button type="button" class="btn btn-primary" id="empty-reset-btn">Show All Dishes</button>
          </div>`;
        document.getElementById("empty-reset-btn").onclick = resetFilters;
        return;
      }

      grid.innerHTML = items.map(UI.buildProductCard).join("");
    } catch (err) {
      UI.showBackendNotice(err);
      countLabel.textContent = "";
      grid.innerHTML = `
        <div class="empty-state" style="grid-column:1/-1;">
          <div class="empty-icon">⚠️</div>
          <h3>Unable to load menu</h3>
          <p>${UI.escapeHtml(err.message)}</p>
        </div>`;
    }
  }

  function resetFilters() {
    state.search = "";
    state.category = "";
    state.min_price = "";
    state.max_price = "";
    state.sort = "featured";
    state.is_vegetarian = false;
    state.is_spicy = false;
    syncControlsFromState();
    loadProducts();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    state.search = searchInput.value.trim();
    state.min_price = minInput.value.trim();
    state.max_price = maxInput.value.trim();
    state.sort = sortSelect.value;
    loadProducts();
  });

  sortSelect.addEventListener("change", () => {
    state.sort = sortSelect.value;
    loadProducts();
  });

  resetBtn.addEventListener("click", resetFilters);

  chipsContainer.addEventListener("click", (e) => {
    const chip = e.target.closest("[data-category]");
    if (!chip) return;
    state.category = chip.dataset.category;
    syncControlsFromState();
    loadProducts();
  });

  vegToggle.addEventListener("click", () => {
    state.is_vegetarian = !state.is_vegetarian;
    syncControlsFromState();
    loadProducts();
  });

  spicyToggle.addEventListener("click", () => {
    state.is_spicy = !state.is_spicy;
    syncControlsFromState();
    loadProducts();
  });

  let searchTimer = null;
  searchInput.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.search = searchInput.value.trim();
      loadProducts();
    }, 320);
  });

  grid.addEventListener("click", (e) => {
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

  syncControlsFromState();
  await loadCategories();
  await loadProducts();
});
