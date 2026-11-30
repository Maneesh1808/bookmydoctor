(function () {
  "use strict";

  const TOKEN_KEY = "bmd_token_v1";
  const USER_KEY = "bmd_user_v1";
  const GUEST_KEY = "bmd_guest_id_v1";
  const LOCAL_USERS_KEY = "bmd_local_users_v1";

  function getGuestId() {
    let gid = localStorage.getItem(GUEST_KEY);
    if (!gid) {
      gid = "guest-up-" + Math.random().toString(36).slice(2, 10);
      localStorage.setItem(GUEST_KEY, gid);
    }
    return gid;
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY) || "";
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setSession(token, user) {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearSession() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }

  function authHeaders(extra) {
    const headers = Object.assign(
      { "Content-Type": "application/json", "X-Guest-Id": getGuestId() },
      extra || {}
    );
    const token = getToken();
    if (token) headers["Authorization"] = "Bearer " + token;
    return headers;
  }

  function isHttpOrigin() {
    return window.location.protocol === "http:" || window.location.protocol === "https:";
  }

  async function apiRequest(url, options) {
    const opts = Object.assign({ headers: authHeaders() }, options || {});
    const res = await fetch(url, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || "Request failed");
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // Fallback local auth only when opened directly via file:// without server.py
  function getLocalUsers() {
    try {
      const raw = localStorage.getItem(LOCAL_USERS_KEY);
      const list = raw ? JSON.parse(raw) : [];
      if (!list.some((u) => u.email === "demo@bookmydoctor.up.in")) {
        list.push({
          id: 1,
          full_name: "Aarav Verma (UP Demo)",
          email: "demo@bookmydoctor.up.in",
          phone: "9876543210",
          city: "Lucknow",
          password: "Demo@123"
        });
        localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(list));
      }
      return list;
    } catch {
      return [];
    }
  }

  async function loginUser(identifier, password) {
    if (isHttpOrigin()) {
      try {
        const data = await apiRequest("/api/auth/login", {
          method: "POST",
          body: JSON.stringify({ identifier, password })
        });
        setSession(data.token, data.user);
        return { user: data.user, mode: "backend" };
      } catch (err) {
        if (err.status) throw err;
      }
    }

    // Offline file:// fallback
    const users = getLocalUsers();
    const identLower = identifier.trim().toLowerCase();
    const identDigits = identifier.replace(/\D/g, "");
    const match = users.find(
      (u) =>
        (u.email === identLower || (identDigits && u.phone === identDigits)) &&
        u.password === password
    );
    if (!match) throw new Error("Invalid email/mobile or password.");
    const safeUser = {
      id: match.id,
      full_name: match.full_name,
      email: match.email,
      phone: match.phone,
      city: match.city
    };
    setSession("offline-demo-token", safeUser);
    return { user: safeUser, mode: "offline" };
  }

  async function registerUser(payload) {
    if (isHttpOrigin()) {
      try {
        const data = await apiRequest("/api/auth/register", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        setSession(data.token, data.user);
        return { user: data.user, mode: "backend" };
      } catch (err) {
        if (err.status) throw err;
      }
    }

    // Offline file:// fallback
    const users = getLocalUsers();
    const email = payload.email.trim().toLowerCase();
    const phone = payload.phone.replace(/\D/g, "");
    if (users.some((u) => u.email === email || u.phone === phone)) {
      throw new Error("An account with this email or mobile number already exists.");
    }
    const newUser = {
      id: Date.now(),
      full_name: payload.fullName.trim(),
      email,
      phone,
      city: payload.city,
      password: payload.password
    };
    users.push(newUser);
    localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
    const safeUser = {
      id: newUser.id,
      full_name: newUser.full_name,
      email: newUser.email,
      phone: newUser.phone,
      city: newUser.city
    };
    setSession("offline-demo-token", safeUser);
    return { user: safeUser, mode: "offline" };
  }

  async function logoutUser() {
    if (isHttpOrigin() && getToken()) {
      try {
        await apiRequest("/api/auth/logout", { method: "POST" });
      } catch {
        // Ignore network errors on logout
      }
    }
    clearSession();
  }

  async function syncSessionFromServer() {
    if (!isHttpOrigin() || !getToken()) return getUser();
    try {
      const data = await apiRequest("/api/auth/me", { method: "GET" });
      setSession(getToken(), data.user);
      return data.user;
    } catch (err) {
      if (err.status === 401) clearSession();
      return null;
    }
  }

  window.BMD_AUTH = {
    getGuestId,
    getToken,
    getUser,
    setSession,
    clearSession,
    authHeaders,
    isHttpOrigin,
    apiRequest,
    loginUser,
    registerUser,
    logoutUser,
    syncSessionFromServer
  };
})();
