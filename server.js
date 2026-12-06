// Umschalten – kleiner Server ohne Abhängigkeiten.
// Liefert die App aus, schützt sie mit einem Passwort und speichert alles in einer JSON-Datei.
"use strict";
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

const PORT = Number(process.env.PORT || 8080);
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "state.json");
const PUBLIC = path.join(__dirname, "public");
const PASSWORD = process.env.APP_PASSWORD || "";
const SECRET = process.env.SESSION_SECRET || crypto.createHash("sha256").update("umschalten:" + PASSWORD).digest("hex");
const COOKIE = "umschalten_session";
const SECURE = process.env.NODE_ENV === "production";

if (!PASSWORD) console.warn("WARNUNG: APP_PASSWORD ist nicht gesetzt. Die App ist ohne Passwort erreichbar.");

// ---------- Speicher ----------
fs.mkdirSync(DATA_DIR, { recursive: true });
let state = { cfg: null, days: {} };
try { state = Object.assign(state, JSON.parse(fs.readFileSync(DATA_FILE, "utf8"))); }
catch (e) { if (e.code !== "ENOENT") console.error("state.json konnte nicht gelesen werden:", e.message); }

let writing = Promise.resolve();
function persist() {
  const snapshot = JSON.stringify(state);
  writing = writing.then(async () => {
    const tmp = DATA_FILE + ".tmp";
    await fs.promises.writeFile(tmp, snapshot);
    await fs.promises.rename(tmp, DATA_FILE); // atomar: nie halb geschriebene Datei
  }).catch(e => console.error("Speichern fehlgeschlagen:", e.message));
  return writing;
}

// ---------- Anmeldung ----------
const token = () => crypto.createHmac("sha256", SECRET).update("ok").digest("hex");
function cookies(req) {
  const out = {};
  (req.headers.cookie || "").split(";").forEach(p => { const i = p.indexOf("="); if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim()); });
  return out;
}
function authed(req) {
  if (!PASSWORD) return true;
  const c = cookies(req)[COOKIE] || "";
  const t = token();
  return c.length === t.length && crypto.timingSafeEqual(Buffer.from(c), Buffer.from(t));
}
function setSession(res) {
  res.setHeader("Set-Cookie", `${COOKIE}=${token()}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 365}${SECURE ? "; Secure" : ""}`);
}

const loginPage = (err) => `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Umschalten · Anmelden</title><meta name="theme-color" content="#161b23"><link rel="icon" href="/icon.svg" type="image/svg+xml">
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#161b23;color:#eef2f8;font:15px/1.45 system-ui,sans-serif;padding:16px;box-sizing:border-box}
form{width:100%;max-width:340px;display:flex;flex-direction:column;gap:12px}h1{font:800 1.9rem system-ui;margin:0 0 8px;display:flex;align-items:center;gap:12px}h1 img{width:44px;height:44px}
input{font:inherit;font-size:16px;padding:12px 14px;border-radius:12px;border:1px solid #343e4c;background:#232a35;color:#eef2f8}input:focus{outline:2px solid #8fb3ea}
button{font:600 1rem system-ui;padding:12px;border-radius:12px;border:0;background:linear-gradient(180deg,#4f73ad,#34528a);color:#fff;cursor:pointer}p{margin:0;color:#e8907c}</style></head>
<body><form method="post" action="/login"><h1><img src="/icon.svg" alt="">Umschalten</h1><label for="pw" style="color:#9aa5b6">Passwort</label>
<input id="pw" name="password" type="password" autocomplete="current-password" autofocus required>${err ? "<p>Falsches Passwort.</p>" : ""}<button>Anmelden</button></form></body></html>`;

// ---------- Hilfen ----------
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json", ".json": "application/json" };
function send(res, code, body, type) {
  res.writeHead(code, { "Content-Type": type || "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  res.end(body);
}
function readBody(req, limit = 1_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", c => { size += c.length; if (size > limit) { reject(new Error("too large")); req.destroy(); } else chunks.push(c); });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}
function cleanScores(s) {
  const out = {};
  if (s && typeof s === "object") for (const [k, v] of Object.entries(s)) {
    if (typeof k === "string" && k.length <= 64 && (v === 0 || v === 1 || v === 2)) out[k] = v;
  }
  return out;
}

// ---------- Server ----------
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    const p = url.pathname;

    if (p === "/healthz") return send(res, 200, "ok", "text/plain");
    // Öffentliche Dateien, die auch vor der Anmeldung gebraucht werden
    if (["/icon.svg", "/icon-192.png", "/icon-512.png", "/manifest.webmanifest"].includes(p)) {
      const f = path.join(PUBLIC, p);
      return fs.readFile(f, (e, b) => e ? send(res, 404, "not found", "text/plain") : send(res, 200, b, MIME[path.extname(f)]));
    }

    if (p === "/login" && req.method === "GET") return send(res, 200, loginPage(false), MIME[".html"]);
    if (p === "/login" && req.method === "POST") {
      const pw = new URLSearchParams(await readBody(req, 10_000)).get("password") || "";
      const a = crypto.createHash("sha256").update(pw).digest(), b = crypto.createHash("sha256").update(PASSWORD).digest();
      if (PASSWORD && crypto.timingSafeEqual(a, b)) { setSession(res); res.writeHead(303, { Location: "/" }); return res.end(); }
      await new Promise(r => setTimeout(r, 800)); // bremst Rateversuche
      return send(res, 401, loginPage(true), MIME[".html"]);
    }
    if (p === "/logout") {
      res.setHeader("Set-Cookie", `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${SECURE ? "; Secure" : ""}`);
      res.writeHead(303, { Location: "/login" }); return res.end();
    }

    if (!authed(req)) {
      if (p.startsWith("/api/")) return send(res, 401, JSON.stringify({ error: "auth" }));
      res.writeHead(303, { Location: "/login" }); return res.end();
    }

    // ---- API ----
    if (p === "/api/state" && req.method === "GET") return send(res, 200, JSON.stringify(state));
    if (p === "/api/export" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="umschalten-backup-${new Date().toISOString().slice(0, 10)}.json"` });
      return res.end(JSON.stringify(state, null, 2));
    }
    if (p === "/api/config" && req.method === "PUT") {
      const c = JSON.parse(await readBody(req));
      if (!c || !Array.isArray(c.pairs)) return send(res, 400, JSON.stringify({ error: "pairs fehlt" }));
      state.cfg = { pairs: c.pairs, cats: Array.isArray(c.cats) ? c.cats : [], fx: c.fx || "stark", diamond: c.diamond || null };
      await persist(); res.writeHead(204); return res.end();
    }
    const m = p.match(/^\/api\/day\/(\d{4}-\d{2}-\d{2})$/);
    if (m && req.method === "PUT") {
      const b = JSON.parse(await readBody(req));
      const s = cleanScores(b && b.s);
      if (Object.keys(s).length) state.days[m[1]] = { s }; else delete state.days[m[1]];
      await persist(); res.writeHead(204); return res.end();
    }
    if (p.startsWith("/api/")) return send(res, 404, JSON.stringify({ error: "not found" }));

    // ---- App ----
    if (p === "/" || p === "/index.html") {
      return fs.readFile(path.join(PUBLIC, "index.html"), (e, b) => e ? send(res, 500, "index fehlt", "text/plain") : send(res, 200, b, MIME[".html"]));
    }
    send(res, 404, "not found", "text/plain");
  } catch (e) {
    console.error(e);
    if (!res.headersSent) send(res, 400, JSON.stringify({ error: "bad request" }));
  }
});

server.listen(PORT, "0.0.0.0", () => console.log(`Umschalten läuft auf Port ${PORT}, Daten in ${DATA_FILE}`));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { server.close(); writing.finally(() => process.exit(0)); });
