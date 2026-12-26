/**
 * Authentication session manager (JWT + refresh token + cached profile).
 * Authoritative verification always happens server-side on FastAPI.
 */
const Auth = (() => {
  const KEYS = {
    access: "se_access_token",
    refresh: "se_refresh_token",
    user: "se_user_profile",
  };

  function getUser() {
    try {
      const raw = localStorage.getItem(KEYS.user);
      return raw ? JSON.parse(raw) : null;
    } catch (_e) {
      return null;
    }
  }

  function isAuthenticated() {
    return Boolean(localStorage.getItem(KEYS.access) && getUser());
  }

  function isAdmin() {
    const user = getUser();
    return Boolean(isAuthenticated() && user && user.role === "admin");
  }

  function saveSession(session) {
    if (session.access_token) localStorage.setItem(KEYS.access, session.access_token);
    if (session.refresh_token) localStorage.setItem(KEYS.refresh, session.refresh_token);
    if (session.user) localStorage.setItem(KEYS.user, JSON.stringify(session.user));
  }

  function clearSession() {
    localStorage.removeItem(KEYS.access);
    localStorage.removeItem(KEYS.refresh);
    localStorage.removeItem(KEYS.user);
  }

  async function register(payload) {
    const res = await window.API.post("/auth/register", payload, { skipAuth: true });
    if (res.access_token) {
      saveSession(res);
    }
    return res;
  }

  async function login(email, password) {
    const res = await window.API.post("/auth/login", { email, password }, { skipAuth: true });
    saveSession(res);
    return res;
  }

  async function tryRefresh() {
    const refreshToken = localStorage.getItem(KEYS.refresh);
    if (!refreshToken) return false;
    try {
      const res = await window.API.post(
        "/auth/refresh",
        { refresh_token: refreshToken },
        { skipAuth: true }
      );
      if (res && res.access_token) {
        saveSession(res);
        return true;
      }
    } catch (_e) {
      clearSession();
    }
    return false;
  }

  async function syncProfile() {
    if (!localStorage.getItem(KEYS.access)) return null;
    try {
      const profile = await window.API.get("/auth/me");
      localStorage.setItem(KEYS.user, JSON.stringify(profile));
      return profile;
    } catch (_e) {
      clearSession();
      return null;
    }
  }

  async function logout(redirect = false) {
    try {
      await window.API.post("/auth/logout", {}, { skipAuth: true });
    } catch (_e) {
      /* ignore */
    }
    clearSession();
    if (redirect) {
      window.location.href = "index.html";
    }
  }

  return {
    getUser,
    isAuthenticated,
    isAdmin,
    saveSession,
    clearSession,
    register,
    login,
    tryRefresh,
    syncProfile,
    logout,
  };
})();
window.Auth = Auth;
