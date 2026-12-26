/**
 * Saffron & Ember — Public Frontend Runtime Configuration
 *
 * SECURITY RULE:
 * Never place Supabase service_role keys or any secret credentials here.
 * All privileged database, auth, pricing, and storage operations run through
 * the FastAPI backend API.
 */
(function () {
  const isLocal =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";

  const isSameOriginTunnel =
    window.location.hostname.endsWith(".trycloudflare.com") ||
    window.location.hostname.endsWith(".loca.lt") ||
    window.location.hostname.endsWith(".ngrok-free.app");

  // After deploying FastAPI to Render, replace the URL below with your live
  // Render service URL (NO trailing slash, e.g. "https://saffron-ember-api.onrender.com").
  // Netlify serves the static frontend; this connects it to Render.
  const defaultApiOrigin = isLocal
    ? "http://127.0.0.1:8000"
    : isSameOriginTunnel
      ? ""
      : "https://saffron-ember-food-ordering.onrender.com";

  window.APP_CONFIG = {
    BRAND_NAME: "Saffron & Ember",
    API_BASE_URL: `${defaultApiOrigin}/api/v1`,
    CURRENCY_SYMBOL: "₹",
    CURRENCY_CODE: "INR",
    FREE_DELIVERY_THRESHOLD: 499,
    DEFAULT_DELIVERY_FEE: 49,
    TAX_RATE: 0.05,
    MAX_ITEM_QUANTITY: 25,
    // Allows overriding API URL via localStorage during testing if desired:
    getApiUrl() {
      const override = localStorage.getItem("se_api_base_url");
      return (override || this.API_BASE_URL).replace(/\/+$/, "");
    },
  };
})();
