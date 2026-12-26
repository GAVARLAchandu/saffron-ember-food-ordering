/**
 * Fetch API wrapper with automatic JWT Bearer token attachment,
 * transparent token refresh on 401, and structured error handling.
 */
const API = (() => {
  class ApiError extends Error {
    constructor(message, status, data = null) {
      super(message);
      this.name = "ApiError";
      this.status = status;
      this.data = data;
    }
  }

  async function request(path, options = {}, _retried = false) {
    const baseUrl = window.APP_CONFIG.getApiUrl();
    const url = path.startsWith("http") ? path : `${baseUrl}${path}`;
    const headers = new Headers(options.headers || {});

    const isFormData = options.body instanceof FormData;
    if (!isFormData && options.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }

    const token = localStorage.getItem("se_access_token");
    if (token && !headers.has("Authorization") && !options.skipAuth) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    let response;
    try {
      response = await fetch(url, {
        ...options,
        headers,
      });
    } catch (_networkErr) {
      throw new ApiError(
        "Unable to reach the server. Please verify the FastAPI backend is running.",
        0
      );
    }

    // Attempt a single token refresh on 401
    if (response.status === 401 && !_retried && !options.skipAuth && window.Auth) {
      const refreshed = await window.Auth.tryRefresh();
      if (refreshed) {
        return request(path, options, true);
      }
    }

    let payload = null;
    const contentType = response.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
      try {
        payload = await response.json();
      } catch (_e) {
        payload = null;
      }
    } else {
      payload = await response.text().catch(() => null);
    }

    if (!response.ok) {
      const msg =
        (payload && (payload.error || payload.detail || payload.message)) ||
        `Request failed with status ${response.status}`;
      throw new ApiError(
        typeof msg === "string" ? msg : JSON.stringify(msg),
        response.status,
        payload
      );
    }

    return payload;
  }

  return {
    ApiError,
    get: (path, opts) => request(path, { ...opts, method: "GET" }),
    post: (path, body, opts) =>
      request(path, {
        ...opts,
        method: "POST",
        body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      }),
    patch: (path, body, opts) =>
      request(path, {
        ...opts,
        method: "PATCH",
        body: body instanceof FormData ? body : JSON.stringify(body ?? {}),
      }),
    delete: (path, opts) => request(path, { ...opts, method: "DELETE" }),
  };
})();
window.API = API;
