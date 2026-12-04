import { createHmac, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { isIP } from "node:net";
import { asset, confirmHTML, loginHTML } from "./pages.mjs";
import { hasServiceAuthorization, isUUID, normalizeEmail } from "./policy.mjs";
import { getAuthenticatorName } from "@better-auth/passkey";

const BODY_LIMIT = 16 * 1024;
const IP_WINDOW_SECONDS = 60;
const IP_WINDOW_MAX = 10;
const EMAIL_WINDOW_SECONDS = 15 * 60;
const EMAIL_WINDOW_MAX = 3;
const PASSKEY_METHODS = {
  "generate-register-options": "POST",
  "verify-registration": "POST",
  "generate-authenticate-options": "POST",
  "verify-authentication": "POST",
  "list-user-passkeys": "GET",
  "delete-passkey": "POST",
  "update-passkey": "POST",
};
const PASSKEY_NAME_MAX = 60;
const GOOGLE_ORIGIN = "https://accounts.google.com";
const SETTINGS_PATH = "/einstellungen";
const LOGIN_FAILED = "/auth/login?google=failed";
const FRESH_SESSION_MS = 60 * 60 * 1000; // session.freshAge in auth-config.mjs
// The callback calls Google while holding the global identity lock; a hanging Google must not block other logins.
const GOOGLE_CALLBACK_TIMEOUT_MS = 10_000;

export function createAuthHTTPServer({
  auth,
  getAuthRuntime,
  pool,
  identityLockPool,
  mode,
  authOrigin,
  serviceSecret,
  hasSessionAccess,
  mockHelpers,
  google = false,
  beforeMagicLinkVerify,
  onTestFailure,
}) {
  const origin = new URL(authOrigin).origin;
  const getRuntime = getAuthRuntime || (async () => ({ auth, hasSessionAccess, mockHelpers }));
  const server = createServer((req, res) => {
    void route(req, res).catch((error) => {
      if (error?.message === "body too large") return sendJSON(res, 413, { error: "too_large" });
      return sendJSON(res, 503, { error: "service_unavailable" });
    });
  });

  // Sign-in works for disabled users (login_enabled), but new credentials may only be enrolled by admitted users.
  async function mayEnrol(userId) {
    const result = await pool.query("SELECT 1 FROM users WHERE id = $1 AND admitted = true AND login_enabled = true", [userId]);
    return result.rowCount === 1;
  }

  async function route(req, res) {
    const method = req.method || "GET";
    const url = new URL(req.url || "/", origin);
    if (method === "GET" && url.pathname === "/healthz") {
      try {
        await pool.query("SELECT 1");
        return sendJSON(res, 200, { status: "ok" });
      } catch {
        return sendJSON(res, 503, { status: "unavailable" });
      }
    }

    if (method === "GET" && url.pathname === "/internal/session") {
      if (!hasServiceAuthorization(req.headers.authorization, serviceSecret)) {
        return sendJSON(res, 401, { error: "unauthorized" });
      }
      try {
        const runtimeConfig = await getRuntime();
        const runtime = await pool.query("SELECT mode FROM auth_runtime_state WHERE singleton = true");
        if (runtime.rowCount !== 1 || runtime.rows[0].mode !== mode) {
          return sendJSON(res, 503, { error: "auth_mode_unavailable" });
        }
        const cookie = req.headers.cookie;
        if (!cookie) return sendJSON(res, 401, { error: "unauthorized" });
        const sessionData = await runtimeConfig.auth.api.getSession({ headers: new Headers({ cookie }) });
        if (!sessionData?.session || !sessionData?.user) {
          return sendJSON(res, 401, { error: "unauthorized" });
        }
        if (!(await runtimeConfig.hasSessionAccess(sessionData.user.id))) {
          return sendJSON(res, 401, { error: "unauthorized" });
        }
        return sendJSON(res, 200, {
          user_id: sessionData.user.id,
          session_id: sessionData.session.id,
          expires_at: new Date(sessionData.session.expiresAt).toISOString(),
          mode,
        });
      } catch {
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    if (method === "GET" && url.pathname.startsWith("/auth/assets/")) {
      const file = asset(url.pathname.slice("/auth/assets/".length));
      if (!file) return sendJSON(res, 404, { error: "not_found" });
      res.statusCode = 200;
      setSecurityHeaders(res);
      res.setHeader("content-type", "font/woff2");
      res.setHeader("cache-control", "public, max-age=604800");
      return res.end(file);
    }
    if (method === "GET" && url.pathname === "/auth/login") {
      return sendHTML(res, loginPage(mode, google));
    }
    if (method === "GET" && url.pathname === "/auth/magic-link") {
      return sendHTML(res, magicLinkPage());
    }

    if (mode === "mock" && (mockHelpers || getAuthRuntime) && method === "GET" && url.pathname === "/auth/mock-users") {
      try {
        const result = await pool.query(
          "SELECT id, name FROM users WHERE login_enabled = true ORDER BY name, id",
        );
        return sendJSON(res, 200, result.rows.map((row) => ({ id: row.id, name: row.name })));
      } catch {
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    if (mode === "mock" && (mockHelpers || getAuthRuntime) && method === "POST" && url.pathname === "/auth/mock-login") {
      if (!isSameOrigin(req, origin)) return sendJSON(res, 403, { error: "origin_denied" });
      const body = await readJSON(req);
      if (!isUUID(body?.user_id)) return sendJSON(res, 400, { error: "invalid_request" });
      try {
        const runtimeConfig = await getRuntime();
        const cookies = await withIdentityLock(identityLockPool, () => runtimeConfig.mockHelpers.login(body.user_id));
        if (!cookies?.length) return sendJSON(res, 401, { error: "login_unavailable" });
        return sendJSON(res, 303, null, { location: "/", setCookie: cookies.map(formatMockCookie) });
      } catch {
        return sendJSON(res, 401, { error: "login_unavailable" });
      }
    }

    if (method === "POST" && url.pathname === "/api/auth/sign-in/magic-link") {
      if (!isSameOrigin(req, origin)) return sendJSON(res, 403, { error: "origin_denied" });
      const requestStarted = Date.now();
      const body = await readJSON(req);
      const email = normalizeEmail(body?.email);
      if (!email) return sendJSON(res, 400, { error: "invalid_request" });
      let withinAddressLimit = false;
      try {
        withinAddressLimit = await consumeLoginLimits(pool, serviceSecret, email, getClientIP(req));
      } catch (error) {
        onTestFailure?.("email_rate_limit", error);
        await minimumDelay(requestStarted, 150);
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
      if (!withinAddressLimit) {
        await minimumDelay(requestStarted, 150);
        return sendJSON(res, 429, { status: true }, { "retry-after": "900" });
      }

      const headers = requestHeaders(req);
      headers.delete("cookie");
      headers.set("content-type", "application/json");
      const authRequest = new Request(origin + "/api/auth/sign-in/magic-link", {
        method: "POST",
        headers,
        body: JSON.stringify({ email, callbackURL: "/", errorCallbackURL: "/auth/login" }),
      });
      try {
        const runtimeConfig = await getRuntime();
        const response = await runtimeConfig.auth.handler(authRequest);
        await minimumDelay(requestStarted, 150);
        if (response.status === 429) return sendJSON(res, 429, { status: true }, { "retry-after": "900" });
        if (response.status >= 500) {
          onTestFailure?.("better_auth_response", new Error("status " + response.status));
          return sendJSON(res, 503, { error: "auth_unavailable" });
        }
        return sendJSON(res, 200, { status: true });
      } catch (error) {
        onTestFailure?.("better_auth_handler", error);
        await minimumDelay(requestStarted, 150);
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    if (method === "POST" && url.pathname === "/api/auth/magic-link/confirm") {
      if (!isSameOrigin(req, origin)) return sendJSON(res, 403, { error: "origin_denied" });
      const body = await readJSON(req);
      if (typeof body?.token !== "string" || body.token.length < 20 || body.token.length > 512 || /[\u0000-\u001f\u007f]/u.test(body.token)) {
        return sendJSON(res, 400, { error: "invalid_link" });
      }
      const verifyURL = new URL("/api/auth/magic-link/verify", origin);
      verifyURL.searchParams.set("token", body.token);
      verifyURL.searchParams.set("callbackURL", "/");
      try {
        const runtimeConfig = await getRuntime();
        const verifyHeaders = new Headers({ origin, accept: "text/html,application/json" });
        if (req.headers["x-forwarded-for"]) verifyHeaders.set("x-forwarded-for", req.headers["x-forwarded-for"]);
        if (req.headers["user-agent"]) verifyHeaders.set("user-agent", req.headers["user-agent"]);
        const response = await withIdentityLock(identityLockPool, async () => {
          await beforeMagicLinkVerify?.({ token: body.token });
          return runtimeConfig.auth.handler(new Request(verifyURL, {
            method: "GET",
            headers: verifyHeaders,
          }));
        });
        const location = response.headers.get("location");
        if (response.status >= 300 && response.status < 400 && location) {
          const redirect = new URL(location, origin);
          if (redirect.origin !== origin || redirect.searchParams.has("error")) {
            return sendJSON(res, 401, { error: "invalid_link" });
          }
          return sendJSON(res, 204, null, { setCookie: response.headers.getSetCookie?.() || [] });
        }
        return sendJSON(res, 401, { error: "invalid_link" });
      } catch (error) {
        onTestFailure?.("magic_link_confirm", error);
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    if (method === "POST" && url.pathname === "/api/auth/sign-out") {
      if (!isSameOrigin(req, origin)) return sendJSON(res, 403, { error: "origin_denied" });
      try {
        const body = await readBody(req);
        const headers = requestHeaders(req);
        const request = new Request(origin + "/api/auth/sign-out", {
          method: "POST",
          headers,
          ...(body.length ? { body } : {}),
        });
        const runtimeConfig = await getRuntime();
        return await writeWebResponse(res, await runtimeConfig.auth.handler(request));
      } catch {
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    const passkeyName = url.pathname.startsWith("/api/auth/passkey/") ? url.pathname.slice("/api/auth/passkey/".length) : "";
    // The development mock is only an account picker: no passkeys, so none can reach real mode.
    if (mode !== "mock" && Object.hasOwn(PASSKEY_METHODS, passkeyName) && PASSKEY_METHODS[passkeyName] === method) {
      if (method === "POST" && !isSameOrigin(req, origin)) return sendJSON(res, 403, { error: "origin_denied" });
      try {
        return await passkeyRoute(passkeyName, req, res, await getRuntime());
      } catch (error) {
        if (error?.message === "body too large") throw error;
        onTestFailure?.("passkey_" + passkeyName, error);
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    // google is false in mock mode (auth-config.mjs never configures the provider there).
    if (google && url.pathname === "/api/auth/callback/google" && method === "GET") {
      try {
        return await googleCallback(req, res, url, await getRuntime());
      } catch (error) {
        onTestFailure?.("google_callback", error);
        return sendJSON(res, 303, null, { location: LOGIN_FAILED });
      }
    }
    const googleRoute = {
      "/api/auth/sign-in/social": "POST",
      "/api/auth/link-social": "POST",
      "/api/auth/list-accounts": "GET",
      "/api/auth/unlink-account": "POST",
    }[url.pathname];
    if (google && googleRoute === method) {
      if (method === "POST" && !isSameOrigin(req, origin)) return sendJSON(res, 403, { error: "origin_denied" });
      try {
        return await googleAccountRoute(url.pathname.slice("/api/auth/".length), req, res, await getRuntime());
      } catch (error) {
        if (error?.message === "body too large") throw error;
        onTestFailure?.("google_" + url.pathname, error);
        return sendJSON(res, 503, { error: "auth_unavailable" });
      }
    }

    if (url.pathname.startsWith("/api/auth/")) return sendJSON(res, 404, { error: "not_found" });
    return sendJSON(res, 404, { error: "not_found" });
  }

  // Google calls are rebuilt like passkey calls: fixed path and body, only the forwarding headers and the cookie.
  function googleCall(runtime, httpMethod, path, req, body) {
    const headers = new Headers({ origin });
    for (const key of ["x-forwarded-for", "user-agent", "cookie"]) if (req.headers[key]) headers.set(key, req.headers[key]);
    if (body) headers.set("content-type", "application/json");
    return runtime.auth.handler(new Request(origin + "/api/auth/" + path, {
      method: httpMethod,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
  }

  // Answers with the Google authorization URL; the page navigates there itself (form-action stays 'self').
  async function sendAuthorizationURL(res, response) {
    if (response.status === 429) return sendJSON(res, 429, { error: "rate_limited" }, { "retry-after": response.headers.get("x-retry-after") || "60" });
    const target = response.ok ? (await response.json())?.url : "";
    if (typeof target !== "string" || !target.startsWith(GOOGLE_ORIGIN + "/")) return sendJSON(res, 503, { error: "auth_unavailable" });
    return sendJSON(res, 200, { url: target }, { setCookie: response.headers.getSetCookie?.() || [] });
  }

  async function googleAccountRoute(name, req, res, runtime) {
    const body = method => method === "POST" ? readJSON(req) : null;
    if (name === "sign-in/social") {
      await body("POST");
      const response = await googleCall(runtime, "POST", name, { headers: { ...req.headers, cookie: undefined } }, {
        provider: "google",
        callbackURL: "/",
        errorCallbackURL: LOGIN_FAILED,
        disableRedirect: true,
      });
      return sendAuthorizationURL(res, response);
    }
    if (name === "link-social") {
      await body("POST");
      // Better Auth only asks for a session here; linking a new way to sign in requires a recent login.
      const sessionData = req.headers.cookie
        ? await runtime.auth.api.getSession({ headers: new Headers({ cookie: req.headers.cookie }) })
        : null;
      if (!sessionData?.session || !(await runtime.hasSessionAccess(sessionData.user.id))) return sessionFailure(res, 401);
      if (!(await mayEnrol(sessionData.user.id))) return sendJSON(res, 403, { error: "not_admitted" });
      if (Date.now() - new Date(sessionData.session.createdAt).getTime() >= FRESH_SESSION_MS) return sessionFailure(res, 403);
      const response = await googleCall(runtime, "POST", name, req, {
        provider: "google",
        callbackURL: SETTINGS_PATH,
        errorCallbackURL: SETTINGS_PATH,
        disableRedirect: true,
      });
      if (!response.ok && response.status !== 429) return sessionFailure(res, response.status);
      return sendAuthorizationURL(res, response);
    }
    const listed = await googleCall(runtime, "GET", "list-accounts", req);
    if (!listed.ok) return sessionFailure(res, listed.status);
    const accounts = (await listed.json()).filter((row) => row.providerId === "google");
    if (name === "list-accounts") {
      return sendJSON(res, 200, accounts.map((row) => ({ id: row.id, email: row.email ?? null, created_at: row.createdAt })));
    }
    const { id } = (await body("POST")) || {};
    if (!isUUID(id) || !accounts.some((row) => row.id === id)) return sendJSON(res, 404, { error: "not_found" });
    const response = await googleCall(runtime, "POST", "unlink-account", req, { accountId: id });
    if (response.ok) return sendJSON(res, 204, null);
    return response.status === 401 || response.status === 403 ? sessionFailure(res, response.status) : sendJSON(res, 404, { error: "not_found" });
  }

  // Top-level navigation back from Google: state cookie and PKCE protect it, so no Origin check. Every failure
  // lands on one fixed address, so the outcome never tells whether an email belongs to an account.
  async function googleCallback(req, res, url, runtime) {
    const callbackURL = new URL("/api/auth/callback/google", origin);
    for (const key of ["code", "state", "error", "iss"]) {
      const value = url.searchParams.get(key);
      if (value !== null) callbackURL.searchParams.set(key, value);
    }
    const headers = new Headers();
    for (const key of ["x-forwarded-for", "user-agent", "cookie"]) if (req.headers[key]) headers.set(key, req.headers[key]);
    const response = await withIdentityLock(identityLockPool, () => Promise.race([
      runtime.auth.handler(new Request(callbackURL, { method: "GET", headers })),
      new Promise((_, reject) => setTimeout(() => reject(new Error("google callback timeout")), GOOGLE_CALLBACK_TIMEOUT_MS).unref()),
    ]));
    const location = response.headers.get("location");
    const redirect = location ? new URL(location, origin) : null;
    const linking = redirect?.origin === origin && redirect.pathname === SETTINGS_PATH;
    const ok = redirect?.origin === origin && !redirect.searchParams.has("error") && response.status >= 300 && response.status < 400;
    const target = linking ? SETTINGS_PATH + (ok ? "?google=linked" : "?google=failed") : ok ? "/" : LOGIN_FAILED;
    return sendJSON(res, 303, null, { location: target, setCookie: response.headers.getSetCookie?.() || [] });
  }

  // Passkey calls are rebuilt from validated fields only: fixed headers, fixed paths, no query, and a body
  // containing nothing but the credential response, the passkey id or a trimmed name.
  function passkeyCall(runtime, httpMethod, path, req, { cookie = true, body } = {}) {
    const headers = new Headers({ origin });
    for (const key of ["x-forwarded-for", "user-agent"]) if (req.headers[key]) headers.set(key, req.headers[key]);
    if (cookie && req.headers.cookie) headers.set("cookie", req.headers.cookie);
    if (body) headers.set("content-type", "application/json");
    return runtime.auth.handler(new Request(origin + "/api/auth/passkey/" + path, {
      method: httpMethod,
      headers,
      ...(body ? { body: JSON.stringify(body) } : {}),
    }));
  }

  function sessionFailure(res, status) {
    if (status === 401) return sendJSON(res, 401, { error: "unauthorized" });
    if (status === 403) return sendJSON(res, 403, { error: "session_not_fresh" });
    return sendJSON(res, 503, { error: "auth_unavailable" });
  }

  async function passkeyRoute(name, req, res, runtime) {
    const cookies = (response) => response.headers.getSetCookie?.() || [];
    if ((name === "generate-register-options" || name === "verify-registration") && req.headers.cookie) {
      const sessionData = await runtime.auth.api.getSession({ headers: new Headers({ cookie: req.headers.cookie }) });
      if (sessionData?.user && !(await mayEnrol(sessionData.user.id))) return sendJSON(res, 403, { error: "not_admitted" });
    }
    if (name === "generate-register-options" || name === "generate-authenticate-options") {
      const registering = name === "generate-register-options";
      const response = await passkeyCall(runtime, "GET", name, req, { cookie: registering });
      if (!response.ok) return registering ? sessionFailure(res, response.status) : sendJSON(res, 503, { error: "auth_unavailable" });
      return sendJSON(res, 200, await response.json(), { setCookie: cookies(response) });
    }
    if (name === "list-user-passkeys") {
      const response = await passkeyCall(runtime, "GET", name, req);
      if (!response.ok) return sessionFailure(res, response.status);
      const rows = await response.json();
      // Without a chosen name, the provider known from the AAGUID ("Apple Passwords", "Windows Hello", …).
      return sendJSON(res, 200, rows.map((row) => ({ id: row.id, name: row.name || getAuthenticatorName(row.aaguid) || null, created_at: row.createdAt })));
    }
    const body = await readJSON(req);
    if (name === "delete-passkey" || name === "update-passkey") {
      if (!isUUID(body?.id)) return sendJSON(res, 404, { error: "not_found" });
      const label = typeof body.name === "string" ? body.name.trim() : "";
      if (name === "update-passkey" && (!label || label.length > PASSKEY_NAME_MAX)) return sendJSON(res, 400, { error: "invalid_name" });
      const listed = await passkeyCall(runtime, "GET", "list-user-passkeys", req);
      if (!listed.ok) return sessionFailure(res, listed.status);
      if (!(await listed.json()).some((row) => row.id === body.id)) return sendJSON(res, 404, { error: "not_found" });
      const response = await passkeyCall(runtime, "POST", name, req, { body: name === "update-passkey" ? { id: body.id, name: label } : { id: body.id } });
      if (response.ok) return sendJSON(res, 204, null);
      return response.status === 401 ? sessionFailure(res, 401) : sendJSON(res, 404, { error: "not_found" });
    }
    const registering = name === "verify-registration";
    const credential = body?.response;
    if (!credential || typeof credential !== "object" || Array.isArray(credential)) {
      return sendJSON(res, registering ? 400 : 401, { error: "invalid_passkey" });
    }
    // No challenge cookie, no verification: refuse before taking the shared identity lock.
    if (!/better-auth-passkey=/u.test(req.headers.cookie || "")) return sendJSON(res, registering ? 400 : 401, { error: "invalid_passkey" });
    const response = await withIdentityLock(identityLockPool, () => passkeyCall(runtime, "POST", name, req, { body: { response: credential } }));
    if (response.ok) return sendJSON(res, 204, null, registering ? {} : { setCookie: cookies(response) });
    if (registering && (response.status === 401 || response.status === 403)) return sessionFailure(res, response.status);
    return sendJSON(res, registering ? 400 : 401, { error: "invalid_passkey" });
  }

  return server;
}

async function withIdentityLock(pool, action) {
  if (!pool) throw new Error("identity lock pool is required");
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SELECT pg_advisory_xact_lock(74120984::bigint)");
    const result = await action();
    await client.query("COMMIT");
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK").catch(() => {});
    transactionStarted = false;
    throw error;
  } finally {
    client.release();
  }
}

function isSameOrigin(req, origin) {
  if (req.headers.origin !== origin) return false;
  const fetchSite = req.headers["sec-fetch-site"];
  return !fetchSite || fetchSite === "same-origin";
}

async function consumeLoginLimits(pool, secret, email, ip) {
  const ipHash = createHmac("sha256", secret).update("ip:" + ip).digest("hex");
  if (!(await consumeCounter(pool, ipHash, IP_WINDOW_SECONDS, IP_WINDOW_MAX))) return false;
  const emailHash = createHmac("sha256", secret).update("email:" + email).digest("hex");
  const withinEmailLimit = await consumeCounter(pool, emailHash, EMAIL_WINDOW_SECONDS, EMAIL_WINDOW_MAX);
  await pool.query("DELETE FROM auth_email_rate_limits WHERE window_started_at < now() - interval '1 day'");
  return withinEmailLimit;
}

async function consumeCounter(pool, keyHash, windowSeconds, limit) {
  const query = [
    "INSERT INTO auth_email_rate_limits (key_hash, window_started_at, count) VALUES ($1, now(), 1)",
    "ON CONFLICT (key_hash) DO UPDATE SET",
    "count = CASE WHEN auth_email_rate_limits.window_started_at <= now() - ($2 * interval '1 second') THEN 1 ELSE auth_email_rate_limits.count + 1 END,",
    "window_started_at = CASE WHEN auth_email_rate_limits.window_started_at <= now() - ($2 * interval '1 second') THEN now() ELSE auth_email_rate_limits.window_started_at END",
    "RETURNING count",
  ].join(" ");
  const result = await pool.query(query, [keyHash, windowSeconds]);
  return Number(result.rows[0].count) <= limit;
}

function getClientIP(req) {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") {
    const candidate = forwarded.split(",", 1)[0].trim();
    if (isIP(candidate)) return candidate;
  }
  const remote = req.socket.remoteAddress;
  return remote && isIP(remote) ? remote : "unknown";
}

async function minimumDelay(startedAt, milliseconds) {
  const remaining = milliseconds - (Date.now() - startedAt);
  if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > BODY_LIMIT) throw new Error("body too large");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJSON(req) {
  const body = await readBody(req);
  try {
    return JSON.parse(body.toString("utf8"));
  } catch {
    return null;
  }
}

function requestHeaders(req) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined || key === "connection" || key === "content-length" || key === "host" || key === "transfer-encoding") continue;
    if (Array.isArray(value)) {
      for (const item of value) headers.append(key, item);
    } else {
      headers.set(key, value);
    }
  }
  return headers;
}

function sendJSON(res, statusCode, value, options = {}) {
  res.statusCode = statusCode;
  res.setHeader("content-type", "application/json; charset=utf-8");
  if (options.location) res.setHeader("location", options.location);
  if (options.setCookie?.length) res.setHeader("set-cookie", options.setCookie);
  for (const [key, value] of Object.entries(options)) {
    if (key !== "location" && key !== "setCookie") res.setHeader(key, value);
  }
  setSecurityHeaders(res);
  if (statusCode === 204) return res.end();
  return res.end(JSON.stringify(value));
}

function sendHTML(res, html) {
  res.statusCode = 200;
  res.setHeader("content-type", "text/html; charset=utf-8");
  setSecurityHeaders(res);
  res.setHeader("content-security-policy", html.policy(html.nonce));
  res.end(html.body);
}

async function writeWebResponse(res, response) {
  res.statusCode = response.status;
  response.headers.forEach((value, key) => {
    if (key.toLowerCase() !== "set-cookie") res.setHeader(key, value);
  });
  const setCookies = response.headers.getSetCookie?.() || [];
  if (setCookies.length) res.setHeader("set-cookie", setCookies);
  setSecurityHeaders(res);
  if (response.status === 204 || response.status === 304) return res.end();
  return res.end(Buffer.from(await response.arrayBuffer()));
}

function setSecurityHeaders(res) {
  res.setHeader("cache-control", "no-store, max-age=0");
  res.setHeader("referrer-policy", "no-referrer");
  res.setHeader("x-content-type-options", "nosniff");
  res.setHeader("x-frame-options", "DENY");
  res.setHeader("permissions-policy", "camera=(), microphone=(), geolocation=()");
  res.setHeader("content-security-policy", "default-src 'none'; base-uri 'none'; frame-ancestors 'none'");
}

function makePage(body, policy) {
  const nonce = randomBytes(18).toString("base64");
  return { body: body.replaceAll("__NONCE__", nonce), nonce, policy };
}

function loginPage(mode, google) {
  return makePage(loginHTML(mode, google), pageCSP);
}

function magicLinkPage() {
  return makePage(confirmHTML(), pageCSP);
}

// Always Path=/ and never a Domain (the test helper reports one), as __Host- cookies require.
function formatMockCookie(cookie) {
  const parts = [cookie.name + "=" + cookie.value, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=86400"];
  if (cookie.secure) parts.push("Secure");
  return parts.join("; ");
}

const pageCSP = (nonce) => "default-src 'none'; style-src 'nonce-" + nonce + "'; font-src 'self'; img-src 'self'; script-src 'nonce-" + nonce + "'; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
