// Koyeb grid-bot service: opens futures grid bots on a symbol, watches the
// combined PnL of every bot it owns, and closes the whole book when it is in
// profit. Bot ids live in Upstash; PnL never leaves memory.
import http from 'node:http';
import crypto from 'node:crypto';

// The phone UI is embedded so a deploy only ever needs this one file.
// Regenerate with: node embed_ui.mjs
const UI_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">
<meta name="theme-color" content="#000000">
<title>GRID v4</title>
<style>
:root{--ink:#e8eef6;--dim:#93a1b3;--panel:#0b0f14;--line:rgba(255,255,255,.12);
--long:#16a34a;--short:#ef4444;--neutral:#eab308;--green:#22c55e;--red:#ef4444}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent}
html,body{margin:0;height:100%;background:transparent;overflow:hidden;
font:15px/1.35 -apple-system,Roboto,system-ui,sans-serif;color:var(--ink)}
button,input{font:inherit;color:var(--ink)}

#app{position:fixed;inset:0;pointer-events:none}
#app>*{pointer-events:auto}
.toprow{position:absolute;left:40.8vw;right:3.83vw;top:9.17vw;height:6.9vw;display:flex;justify-content:space-between;align-items:center}
.symbox{flex:0 0 44.64vw;height:100%;border:1px solid rgba(255,255,255,.22);border-radius:1.6vw;
background:var(--panel);display:flex;align-items:center;justify-content:center;
padding:0 3.4vw;font-size:4vw;font-weight:800;letter-spacing:.03em;overflow:hidden;white-space:nowrap;position:relative;
color:#ffffff;text-shadow:0 0 8px rgba(255,255,255,.22)}
.symbox.off{color:#64748b;font-weight:400;text-shadow:none;border-color:var(--line)}
.symbox b{position:absolute;right:1.4vw;top:50%;transform:translateY(-50%);font-weight:400;color:#8fa0b4;font-size:3vw}
.chip{width:6.9vw;height:6.9vw;flex:0 0 auto;border-radius:50%;border:0;
background:#e8eef6;color:#0b0f14;display:flex;align-items:center;justify-content:center;
font-size:4.4vw;font-weight:900;line-height:1;padding:0;box-shadow:0 1px 6px rgba(0,0,0,.45)}
.dock{position:absolute;left:0;right:0;top:85.2vw;bottom:0;background:#06090e;border-top:1px solid rgba(255,255,255,.07);border-radius:3.4vw 3.4vw 0 0}
.modes{position:absolute;left:1.94vw;right:1.94vw;top:87.4vw;height:10.6vw;display:flex;gap:1.39vw}
.m{flex:1;border:0;border-radius:2.4vw;font-size:4.3vw;font-weight:800;letter-spacing:.06em;color:#fff;
display:flex;align-items:center;justify-content:center;transition:transform .08s,filter .15s}
.m:active{transform:scale(.97)}
.m.long{background:var(--long)}
.m.neutral{background:var(--neutral);color:#1a1206}
.m.short{background:var(--short)}
.pnlbox{position:absolute;left:1.94vw;right:1.94vw;top:99.9vw;height:13.4vw;
background:transparent;border:0;padding:0 2.2vw;
display:flex;flex-direction:column;justify-content:center;align-items:center;gap:.5vw}
.pnl{font-size:7.2vw;font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;text-align:center}
.meta{font-size:3vw;color:var(--dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
.kill{position:absolute;left:1.94vw;right:1.94vw;top:115.2vw;height:9.4vw;border-radius:2vw;
border:1px solid #7f1d1d;background:#3b1417;color:#fecaca;font-size:4.4vw;font-weight:800;letter-spacing:.08em}
.kill.arm{background:#b91c1c;color:#fff;border-color:#ef4444}
.bots{position:absolute;left:1.94vw;right:1.94vw;top:126.4vw;max-height:52vw;overflow:auto;display:none;
background:var(--panel);border:1px solid var(--line);border-radius:1.8vw;padding:.6vw}
.bots.on{display:block}
.b{display:flex;justify-content:space-between;gap:2vw;padding:1.8vw 1.6vw;font-size:3.2vw;border-radius:1.2vw}
.b+.b{border-top:1px solid rgba(255,255,255,.06)}
.b i{color:var(--dim);font-style:normal}
.green{color:var(--green)}.red{color:var(--red)}
.note{position:absolute;left:0;right:0;top:127.4vw;text-align:center;font-size:3.3vw;color:#8aa0b6;
font-variant-numeric:tabular-nums}
.note.ok{color:#4ade80}
.note.bad{color:#f87171}
.ctr{position:absolute;left:50%;top:166.3vw;transform:translateX(-50%);width:12.5vw;height:12.5vw;
 border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:8.4vw;font-weight:900;
 line-height:1;color:#0b0f14;background:#fff;box-shadow:0 2px 12px rgba(0,0,0,.55);
 -webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;touch-action:manipulation}
.ctr.press{animation:popc .3s ease}
@keyframes popc{0%{transform:translateX(-50%) scale(.93)}55%{transform:translateX(-50%) scale(1.03)}
 100%{transform:translateX(-50%) scale(1)}}
.ctr.glow{animation:glowc .55s ease-out}
@keyframes glowc{0%{box-shadow:0 0 0 0 rgba(255,255,255,.6)}
 100%{box-shadow:0 0 26px 14px rgba(255,255,255,0)}}
.m.lock{opacity:.42;filter:saturate(.5)}
.m.press,.kill.press{animation:pop .3s ease}
@keyframes pop{0%{transform:scale(.955)}55%{transform:scale(1.02)}100%{transform:scale(1)}}
.glow{animation:glow .55s ease-out}
@keyframes glow{0%{box-shadow:0 0 0 0 rgba(255,255,255,.6)}100%{box-shadow:0 0 26px 14px rgba(255,255,255,0)}}
.toast{position:absolute;left:50%;top:21vw;z-index:9;transform:translateX(-50%);max-width:86vw;
background:#111827;border:1px solid var(--line);color:#fff;padding:2.2vw 4vw;border-radius:99px;
font-size:3.4vw;opacity:0;transition:opacity .18s;pointer-events:none;text-align:center}
.toast.on{opacity:1}
#pill{position:absolute;inset:0;display:none;align-items:center;justify-content:center;
background:#0b1220;border:2px solid #38bdf8;border-radius:14px;font-size:19px;font-weight:800;
padding:0 6px;font-variant-numeric:tabular-nums;white-space:nowrap}
body.mini #app{display:none}
body.mini #pill{display:flex}

#picker{display:none}
body.pick{background:#05070a}
body.pick #app,body.pick #pill{display:none}
body.pick #picker{display:flex;flex-direction:column;height:100%;padding:5vw 4vw 3vw;gap:3vw}
.phead{display:flex;align-items:center;justify-content:space-between;font-size:4.6vw;font-weight:800}
#pq{width:100%;height:12.5vw;border-radius:3vw;border:1px solid var(--line);background:#111a24;
padding:0 4vw;font-size:5vw;font-weight:600;outline:none}
#pq:focus{border-color:#3b82f6}
#pcount{font-size:3.4vw;color:var(--dim);min-height:4vw}
#presults{flex:1;overflow:auto;display:flex;flex-direction:column;gap:1.2vw}
.pr{display:flex;justify-content:space-between;align-items:center;padding:3.4vw 3.6vw;border-radius:2.4vw;
background:#111a24;border:1px solid rgba(255,255,255,.06);font-size:4.6vw;font-weight:700}
.pr span{font-size:3.4vw;color:var(--dim);font-weight:400}
.pr:active{background:#1b2735}
.pr .s{color:var(--ink);font-weight:700}
.pfoot{font-size:3.2vw;color:var(--dim);text-align:center;padding-bottom:2vw}
</style>
</head>
<body>
<div id="app">
  <div class="toprow">
    <div class="symbox off" id="symbox"><span id="symname">symbol</span><b>&#9662;</b></div>
    <button class="chip" id="hide" aria-label="hide panel">&#8722;</button>
  </div>
  <div class="dock"></div>
  <div class="modes">
    <button class="m long" data-mode="long">LONG</button>
    <button class="m neutral" data-mode="neutral">NEUTRAL</button>
    <button class="m short" data-mode="short">SHORT</button>
  </div>
  <div class="pnlbox" id="pnlbox">
    <div class="pnl" id="pnl">--</div>
    <div class="meta" id="meta">loading</div>
  </div>
  <button class="kill" id="kill">KILL ALL BOTS</button>
  <div class="note" id="note"></div>
  <div class="ctr" id="ctr" role="button" aria-label="minimize panel">&#8722;</div>
  <div class="bots" id="bots"></div>
  <div class="toast" id="toast"></div>
</div>
<div id="pill"><span id="pillpnl">--</span></div>

<div id="picker">
  <div class="phead"><span>select symbol</span><button class="chip" id="pclose">&#10005;</button></div>
  <input id="pq" type="search" placeholder="type: eva, pepe, btc" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="search">
  <div id="pcount"></div>
  <div id="presults"></div>
  <div class="pfoot">tap a symbol to choose it</div>
</div>
<script>
var AUTH = __AUTH__, KILLTOK = __KILL__;
var $ = function (id) { return document.getElementById(id); };
var PICK = location.search.indexOf("mode=pick") >= 0;
var syms = [], selected = "", busy = false, armed = 0, geo = null;
var pickOpened = 0, pickMisses = 0, pickSeq0 = null;
var bridge = window.Tasker || null;

function toast(msg) {
  var t = $("toast"); if (!t) return;
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove("on"); }, 3000);
}
function api(path, opts) {
  opts = opts || {};
  opts.headers = Object.assign({ Authorization: "Bearer " + (opts.kill ? KILLTOK : AUTH), "Content-Type": "application/json" }, opts.headers || {});
  delete opts.kill;
  return fetch(path, opts).then(function (r) {
    return r.json().catch(function () { return {}; }).then(function (j) {
      if (!r.ok || j.ok === false) throw new Error(j.error || ("http " + r.status));
      return j;
    });
  });
}
function overlay(cfg) {
  try { if (bridge && bridge.updateOverlayConfig) { bridge.updateOverlayConfig(cfg); return true; } } catch (e) {}
  return false;
}
function measure() { geo = { w: Math.round(window.innerWidth), h: Math.round(window.innerHeight) }; }
function expand() {
  document.body.classList.remove("mini");
  if (geo) overlay({ x: 0, y: 0, width: geo.w, height: geo.h, configTransitionMs: 150 });
}
function collapsePill() {
  measure(); document.body.classList.add("mini");
  overlay({
    x: Math.round(geo.w * 0.408), y: Math.round(geo.w * 0.0917),
    width: Math.round(geo.w * 0.4464), height: Math.round(geo.w * 0.082),
    configTransitionMs: 150
  });
}

function destroyScene() {
  try { if (bridge && bridge.dismissLayout) bridge.dismissLayout("GRID BOT 5"); } catch (e) {}
  try { if (bridge && bridge.dismissAllLayouts) bridge.dismissAllLayouts(); } catch (e) {}
}
function holdable(el, onHold, onTap) {
  var timer = null, fired = false;
  el.addEventListener("pointerdown", function () {
    fired = false;
    clearTimeout(timer);
    timer = setTimeout(function () { fired = true; onHold(); }, 650);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) {
    el.addEventListener(ev, function () { clearTimeout(timer); });
  });
  el.addEventListener("click", function (e) {
    if (fired) { fired = false; e.stopPropagation(); e.preventDefault(); return; }
    onTap(e);
  });
}
function pickUrl() {
  var u = new URL(location.href);
  u.searchParams.set("mode", "pick");
  return u.toString();
}
function pickLayout() {
  return {
    name: "GRID PICK",
    defaultDisplayMode: "Fullscreen",
    root: {
      type: "Box", id: "pickroot",
      modifiers: [{ type: "Background", color: "#05070a" }, { type: "FillSize" }],
      children: [{
        type: "WebView", id: "pickui", content: pickUrl(), jsBridgeEnabled: "true",
        useWideViewPort: "true", loadWithOverviewMode: "true",
        modifiers: [{ type: "FillSize" }]
      }]
    }
  };
}
function openPicker() {
  if (!bridge || !bridge.showLayout) { toast("picker needs the Tasker bridge"); return; }
  measure();
  pickOpened = Date.now();
  pickMisses = 0;
  pickSeq0 = null;
  overlay({ x: 0, y: 0, width: 2, height: 2 });
  var cfg = { id: "GRID PICK", mode: "Fullscreen", layoutJson: JSON.stringify(pickLayout()) };
  try {
    bridge.showLayout(cfg);
  } catch (e1) {
    try { bridge.showLayout(JSON.stringify(cfg)); }
    catch (e2) { pickOpened = 0; expand(); toast("picker failed: " + (e2.message || e1.message)); }
  }
}
function checkPick() {
  if (!pickOpened) return;
  if (Date.now() - pickOpened < 2500) return;
  var alive = false;
  try { alive = bridge && bridge.isLayoutActive ? bridge.isLayoutActive("GRID PICK") : false; } catch (e) {}
  pickMisses = alive ? 0 : pickMisses + 1;
  if (pickMisses >= 2 || Date.now() - pickOpened > 180000) { pickOpened = 0; pickMisses = 0; expand(); }
}
function dismissPicker() {
  try {
    if (bridge && bridge.dismissLayout) bridge.dismissLayout("GRID PICK");
    else if (bridge && bridge.dismissAllLayouts) bridge.dismissAllLayouts();
    else window.close();
  } catch (e) {}
}

function filter(q) {
  q = String(q || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!q) return [];
  var exact = [], prefix = [], inside = [];
  for (var i = 0; i < syms.length; i++) {
    var s = syms[i], l = s.toUpperCase();
    if (l === q) exact.push(s);
    else if (l.indexOf(q) === 0) prefix.push(s);
    else if (l.indexOf(q) > 0) inside.push(s);
  }
  prefix.sort(function (a, b) { return a.length - b.length || a.localeCompare(b); });
  inside.sort(function (a, b) { return a.length - b.length || a.localeCompare(b); });
  return exact.concat(prefix, inside).slice(0, 60);
}
function paintPicker() {
  var hits = filter($("pq").value);
  var box = $("presults");
  box.innerHTML = "";
  $("pcount").textContent = $("pq").value ? hits.length + " matches of " + syms.length : syms.length + " symbols";
  for (var i = 0; i < hits.length; i++) {
    (function (s) {
      var d = document.createElement("div");
      d.className = "pr";
      d.innerHTML = '<span class="s">' + s + '</span><span>' + (s === selected ? "chosen" : "") + '</span>';
      d.addEventListener("click", function () { choose(s); });
      box.appendChild(d);
    })(hits[i]);
  }
}
function choose(sym) {
  if (busy) return;
  busy = true;
  api("/select", { method: "POST", body: JSON.stringify({ symbol: sym }) })
    .then(function () { selected = sym; dismissPicker(); })
    .catch(function (e) { toast(e.message); })
    .then(function () { busy = false; });
}

function paint(st) {
  selected = st.selected || selected;
  if (pickOpened && pickSeq0 === null && typeof st.pickSeq === "number") pickSeq0 = st.pickSeq;
  if (pickOpened && pickSeq0 !== null && st.pickSeq !== pickSeq0) {
    pickOpened = 0; pickMisses = 0; expand();
  }
  $("symname").textContent = selected || "symbol";
  $("symbox").classList.toggle("off", !selected);
  var p = Number(st.combined || 0);
  var txt = (p >= 0 ? "+" : "") + p.toFixed(4);
  $("pnl").textContent = txt + " USDT";
  $("pnl").className = "pnl " + (p >= 0 ? "green" : "red");
  $("pillpnl").textContent = txt;
  $("pillpnl").className = p >= 0 ? "green" : "red";
  $("meta").textContent = st.count + " bots | realised " + Number(st.realised || 0).toFixed(4) + " | tp " +
    Number(st.threshold || 0.5).toFixed(2) + " | " +
    (st.standby ? "STANDBY" : "live") + (st.killing ? " | KILLING" : "") + (st.count && st.complete ? " | target hit" : "");
  var html = "";
  (st.bots || []).forEach(function (b) {
    var v = Number(b.pnl || 0);
    html += "<div class=b><span>" + b.symbol + " <i>" + b.mode + "</i></span><b class=" + (v >= 0 ? "green" : "red") + ">" +
      (v >= 0 ? "+" : "") + v.toFixed(4) + "</b></div>";
  });
  $("bots").innerHTML = html;
}
function refresh() {
  api("/status").then(paint).catch(function (e) { if (!PICK) $("meta").textContent = e.message; });
}

var LOCK_MS = 3000, lockUntil = 0;
function stamp() {
  var d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map(function (n) { return (n < 10 ? "0" : "") + n; }).join(":");
}
function note(msg, cls) {
  var n = $("note"); if (!n) return;
  n.textContent = msg;
  n.className = "note" + (cls ? " " + cls : "");
}
function flash(el) {
  if (!el) return;
  el.classList.remove("press", "glow");
  void el.offsetWidth;
  el.classList.add("press", "glow");
  setTimeout(function () { el.classList.remove("press", "glow"); }, 620);
}
function lockModes(on) {
  document.querySelectorAll(".m").forEach(function (b) { b.classList.toggle("lock", !!on); });
}
function cycleTarget() {
  var ladder = [0.5, 1, 2, 3, 5];
  api("/status").then(function (s) {
    var cur = Number(s.threshold) || 0.5, next = null;
    for (var i = 0; i < ladder.length; i++) { if (ladder[i] > cur + 1e-9) { next = ladder[i]; break; } }
    if (next === null) next = ladder[0];
    return api("/target", { method: "POST", body: JSON.stringify({ value: next }) })
      .then(function (r) { note(stamp() + " target \u2192 " + Number(r.threshold).toFixed(2) + " USDT", "ok"); refresh(); });
  }).catch(function (e) { note(stamp() + " target \u2192 failed: " + e.message, "bad"); });
}
function create(mode, el) {
  var now = Date.now();
  if (now < lockUntil) { note(stamp() + " " + mode + " ignored, " + Math.ceil((lockUntil - now) / 1000) + "s left", "bad"); return; }
  if (!selected) { toast("pick a symbol first"); openPicker(); return; }
  if (busy) return;
  flash(el);
  lockUntil = now + LOCK_MS;
  lockModes(true);
  setTimeout(function () { lockModes(false); }, LOCK_MS);
  note(stamp() + " " + mode + " pressed");
  busy = true;
  api("/bots", { method: "POST", body: JSON.stringify({ symbol: selected, mode: mode }) })
    .then(function (r) {
      var ok = r.bot && r.bot.id;
      note(stamp() + " " + mode + " \u2192 " + (ok ? "bot " + r.bot.id : "accepted"), "ok");
      toast(selected + " " + mode + ": " + (ok ? "started" : "ok"));
    })
    .catch(function (e) {
      note(stamp() + " " + mode + " \u2192 failed: " + e.message, "bad");
      toast(e.message);
    })
    .then(function () { busy = false; refresh(); });
}

if (!PICK) {
  document.body.classList.add("overlay");
  $("symbox").addEventListener("click", openPicker);
  holdable($("hide"), destroyScene, collapsePill);
  holdable($("ctr"), destroyScene, function () { flash($("ctr")); collapsePill(); });
  holdable($("pill"), destroyScene, function () { document.body.classList.remove("mini"); expand(); });
  document.querySelectorAll(".m").forEach(function (b) {
    b.addEventListener("click", function () { create(b.getAttribute("data-mode"), b); });
  });
  $("pnlbox").addEventListener("click", function () { $("bots").classList.toggle("on"); });
  holdable($("meta"), cycleTarget, function () {});
  $("kill").addEventListener("click", function () {
    var btn = $("kill");
    flash(btn);
    if (!armed) {
      armed = 1; btn.classList.add("arm"); btn.textContent = "TAP AGAIN TO KILL ALL";
      note(stamp() + " kill pressed \u2192 tap again", "bad");
      clearTimeout(btn.t); btn.t = setTimeout(function () { armed = 0; btn.classList.remove("arm"); btn.textContent = "KILL ALL BOTS"; }, 4000);
      return;
    }
    armed = 0; clearTimeout(btn.t); btn.classList.remove("arm"); btn.textContent = "KILL ALL BOTS";
    busy = true;
    note(stamp() + " killing all bots...");
    api("/kill", { method: "POST", kill: true, body: JSON.stringify({ reason: "phone overlay" }) })
      .then(function (r) {
        note(stamp() + " kill \u2192 closed " + r.kill.closed + ", failed " + r.kill.failed.length, r.kill.failed.length ? "bad" : "ok");
        toast("closed " + r.kill.closed + ", failed " + r.kill.failed.length);
      })
      .catch(function (e) { note(stamp() + " kill \u2192 failed: " + e.message, "bad"); toast("kill failed: " + e.message); })
      .then(function () { busy = false; refresh(); });
  });
  window.addEventListener("resize", function () { if (!pickOpened && !document.body.classList.contains("mini")) measure(); });
  measure();
  if (bridge && bridge.updateOverlayConfig) { try { overlay({ x: 0, y: 0, width: geo.w, height: geo.h }); } catch (e) {} }
} else {
  document.body.classList.add("pick");
  $("pq").addEventListener("input", paintPicker);
  var pre = new URL(location.href).searchParams.get("q");
  if (pre) $("pq").value = pre;
  $("pclose").addEventListener("click", function () {
    api("/picked", { method: "POST", body: "{}" }).catch(function () {}).then(dismissPicker);
  });
  $("pq").addEventListener("keydown", function (e) {
    if (e.key === "Enter") { e.preventDefault(); var hits = filter($("pq").value); if (hits.length) choose(hits[0]); }
  });
}

api("/symbols").then(function (r) { syms = r.symbols || []; if (PICK) { paintPicker(); if ($("pq").value) paintPicker(); } })
  .catch(function (e) { toast("symbols: " + e.message); });
refresh();
setInterval(refresh, 3000);
if (PICK) setTimeout(function () { try { $("pq").focus(); } catch (e) {} }, 250);
if (!PICK) setInterval(checkPick, 700);
</script>
</body>
</html>`;

// THRESHOLD is USDT - "0.5", "1", "1 usdt" all work. A typo must never quietly
// disable the kill switch, so an unparseable value fails the boot instead.
function parseThreshold(raw) {
  const txt = String(raw == null ? '' : raw).trim().toLowerCase().replace(/usdt/g, '').replace(/[\s,]/g, '');
  if (!txt) return 0.5;
  const n = Number(txt);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error('THRESHOLD must be a positive USDT amount such as 0.5 or 1, got ' + JSON.stringify(raw));
  }
  return n;
}

// The bot preset is env driven too: GRIDS, BAND_DOWN_PCT, BAND_UP_PCT, LEVERAGE,
// INVESTMENT. Bad values fail the boot rather than quietly creating a bot with
// the wrong shape.
function num(raw, fallback, label, min, max, whole) {
  const txt = String(raw == null ? '' : raw).trim().replace(/[,\s]/g, '');
  if (!txt) return fallback;
  const n = Number(txt);
  if (!Number.isFinite(n) || n < min || n > max || (whole && !Number.isInteger(n))) {
    throw new Error(label + ' must be ' + (whole ? 'a whole number ' : 'a number ') + min + '..' + max +
      ', got ' + JSON.stringify(raw));
  }
  return n;
}

const CONFIG = {
  port: Number(process.env.PORT || 8000),
  bybitBase: process.env.BYBIT_BASE || 'https://api.bybit.com',
  key: process.env.BYBIT_KEY || '',
  secret: process.env.BYBIT_SECRET || '',
  recv: process.env.RECV_WINDOW || '20000',
  auth: process.env.AUTH_TOKEN || '',
  killAuth: process.env.KILL_TOKEN || '',
  upstashUrl: process.env.UPSTASH_URL || '',
  upstashToken: process.env.UPSTASH_TOKEN || '',
  botsKey: process.env.BOTS_KEY || 'bots',
  investment: num(process.env.INVESTMENT, 30, 'INVESTMENT', 1, 100000),
  leverage: num(process.env.LEVERAGE, 5, 'LEVERAGE', 1, 100),
  grids: num(process.env.GRIDS, 100, 'GRIDS', 2, 500, true),
  downPct: num(process.env.BAND_DOWN_PCT, 50, 'BAND_DOWN_PCT', 1, 99),
  upPct: num(process.env.BAND_UP_PCT, 50, 'BAND_UP_PCT', 1, 99),
  gridType: num(process.env.GRID_TYPE, 2, 'GRID_TYPE', 1, 2, true),
  mode: num(process.env.DEFAULT_MODE, 1, 'DEFAULT_MODE', 1, 3, true),
  threshold: parseThreshold(process.env.THRESHOLD),
  maxBots: num(process.env.MAX_BOTS, 50, 'MAX_BOTS', 1, 50, true),
  perSec: num(process.env.CALLS_PER_SEC, 8, 'CALLS_PER_SEC', 1, 10, true),
  tpPct: process.env.TAKE_PROFIT_PCT || '',
  slPct: process.env.STOP_LOSS_PCT || '',
  mock: process.env.MOCK === '1',
  lockKey: process.env.LOCK_KEY || 'lock:grid-server',
  lockLeaseMs: Number(process.env.LOCK_LEASE_MS || 180000),
  lockRefreshMs: Number(process.env.LOCK_REFRESH_MS || 60000),
  standbyRetryMs: Number(process.env.STANDBY_RETRY_MS || 20000),
};

const MODES = { neutral: 1, long: 2, short: 3 };
const MODE_NAMES = { 1: 'neutral', 2: 'long', 3: 'short' };
// grid_mode -> Bybit direction field (neutral uses 3, as the live manager does).
const DIRECTION = { 1: 3, 2: 1, 3: 2 };
// Exact terminal names returned in detail.status. A bot in any of these is gone.
const TERMINAL_STATUSES = new Set([
  'FUTURE_GRID_STATUS_TERMINATED', 'FUTURE_GRID_STATUS_CLOSED', 'FUTURE_GRID_STATUS_COMPLETED',
  'FUTURE_GRID_STATUS_CANCELED', 'FUTURE_GRID_STATUS_CANCELLED', 'FUTURE_GRID_STATUS_FAILED',
  'FUTURE_GRID_STATUS_STOPPED', 'FUTURE_GRID_STATUS_REJECTED',
  'TERMINATED', 'CLOSED', 'COMPLETED', 'CANCELED', 'CANCELLED', 'FAILED', 'STOPPED', 'REJECTED',
]);
const ALREADY_CLOSED = /(not found|not exist|does not exist|no such|already closed|been closed|closed|terminated|completed|canceled|cancelled|invalid status|invalid bot|bot status)/i;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const round4 = (n) => Math.round(n * 1e4) / 1e4;

const state = {
  bots: new Map(),
  combined: 0,
  realised: 0,
  complete: false,
  updatedAt: 0,
  killing: false,
  killQueued: false,
  lastKill: null,
  selected: '',
  pickSeq: 0,
  standby: false,
  lockHolder: null,
  startedAt: Date.now(),
};

function log(...args) { console.log(new Date().toISOString(), ...args); }

// Creates are serialised: a burst of taps queues instead of fanning out into
// 50 parallel POSTs, and every queued create still pays the pacing gap.
let createChain = Promise.resolve();
function serial(fn) {
  const run = createChain.then(fn, fn);
  createChain = run.catch(() => {});
  return run;
}

// --- pacing ---------------------------------------------------------------
// One shared clock: no two Bybit calls start closer than 1000/perSec ms.
// This is what keeps a 50-bot sweep at ~6.25 s instead of a 50-request burst.
let nextSlot = 0;
async function pace(perSec) {
  const gap = 1000 / perSec;
  const now = Date.now();
  const at = Math.max(now, nextSlot);
  nextSlot = at + gap;
  if (at > now) await sleep(at - now);
}

// --- Upstash (REST) --------------------------------------------------------
async function redis(cmd) {
  const res = await fetch(CONFIG.upstashUrl, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + CONFIG.upstashToken, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(10000),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || j.error) throw new Error('redis: ' + (j.error || res.status));
  return j.result;
}

const store = {
  async add(meta) {
    if (!CONFIG.upstashUrl) return;
    await redis(['HSET', CONFIG.botsKey, meta.id, JSON.stringify(meta)]);
  },
  async remove(ids) {
    if (!CONFIG.upstashUrl || !ids.length) return;
    await redis(['HDEL', CONFIG.botsKey, ...ids]);
  },
  async all() {
    if (!CONFIG.upstashUrl) return [];
    const flat = (await redis(['HGETALL', CONFIG.botsKey])) || [];
    const out = [];
    for (let i = 0; i + 1 < flat.length; i += 2) {
      try { out.push(JSON.parse(flat[i + 1])); } catch { /* skip */ }
    }
    return out;
  },
};

// --- Bybit ----------------------------------------------------------------
// --- single-instance lease --------------------------------------------------
// Koyeb can briefly run two containers during a deploy. Two pollers would double
// every detail call and could fire two kills, so one instance holds a Redis lease
// and the other serves /health and waits. The live manager guards this with a
// drain flag; the host-level lease covers the case where a whole container exists
// twice.
const INSTANCE_ID = crypto.randomUUID();
const LOCK_REFRESH_LUA = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('pexpire',KEYS[1],ARGV[2]) else return 0 end";
const LOCK_RELEASE_LUA = "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end";
let lockTimer = null;
let lastLockOkAt = 0;

async function lockAcquire() {
  if (!CONFIG.upstashUrl) return true; // local/mock: one process by definition
  const set = await redis(['SET', CONFIG.lockKey, INSTANCE_ID, 'NX', 'PX', String(CONFIG.lockLeaseMs)]);
  if (set === 'OK') { state.lockHolder = null; lastLockOkAt = Date.now(); return true; }
  const holder = await redis(['GET', CONFIG.lockKey]).catch(() => null);
  state.lockHolder = holder ? String(holder).slice(0, 8) : null;
  return holder === INSTANCE_ID;
}

async function lockRefresh() {
  if (!CONFIG.upstashUrl) return true;
  const r = await redis(['EVAL', LOCK_REFRESH_LUA, '1', CONFIG.lockKey, INSTANCE_ID, String(CONFIG.lockLeaseMs)]);
  if (Number(r) === 1) lastLockOkAt = Date.now();
  return Number(r) === 1;
}

async function lockRelease() {
  if (!CONFIG.upstashUrl) return;
  await redis(['EVAL', LOCK_RELEASE_LUA, '1', CONFIG.lockKey, INSTANCE_ID]).catch(() => {});
}

async function loadStore() {
  if (!CONFIG.upstashUrl) return;
  const metas = await store.all();
  state.bots.clear();
  for (const m of metas) state.bots.set(m.id, { ...m, pnl: null, status: 'restored', lastOk: 0, unsynced: false, createdMs: Date.parse(m.created_at) || Date.now() });
  log('store loaded:', metas.length, 'bot(s)');
}

function startHeartbeat() {
  if (!CONFIG.upstashUrl || lockTimer) return;
  lockTimer = setInterval(async () => {
    try {
      if (await lockRefresh()) return;
      clearInterval(lockTimer); lockTimer = null;
      state.standby = true; state.killing = false;
      log('LOCK LOST - standing by');
      standbyLoop();
    } catch (e) {
      log('WARN lock refresh failed:', e.message);
      // If Redis stays unreachable past the lease, another instance may already
      // have taken over. Stop acting rather than risk a second poller.
      if (Date.now() - lastLockOkAt > CONFIG.lockLeaseMs) {
        clearInterval(lockTimer); lockTimer = null;
        state.standby = true; state.killing = false;
        log('lease unverifiable past', CONFIG.lockLeaseMs + 'ms - standing by');
        standbyLoop();
      }
    }
  }, CONFIG.lockRefreshMs);
  if (lockTimer.unref) lockTimer.unref();
}

async function standbyLoop() {
  for (;;) {
    await sleep(CONFIG.standbyRetryMs);
    try {
      if (!(await lockAcquire())) continue;
      try { await loadStore(); } catch (e) {
        log('FATAL store reload failed on takeover:', e.message);
        await lockRelease();
        continue;
      }
      state.standby = false;
      log('lease acquired - resuming');
      startHeartbeat();
      return;
    } catch (e) { log('WARN standby acquire failed:', e.message); }
  }
}

function sign(ts, payload) {
  return crypto.createHmac('sha256', CONFIG.secret).update(ts + CONFIG.key + CONFIG.recv + payload).digest('hex');
}

// --- server time ----------------------------------------------------------
// Bybit rejects a request whose timestamp is more than recv_window from its
// clock (retCode 10002). Host clocks are usually fine, but a container with a
// skewed clock would fail every signed call, so the offset is measured against
// the public time endpoint and applied to every signature.
let timeOffsetMs = 0;
let timeSyncedAt = 0;

async function syncTime(force = false) {
  if (CONFIG.mock) return timeOffsetMs;
  if (!force && timeSyncedAt && Date.now() - timeSyncedAt < 5 * 60 * 1000) return timeOffsetMs;
  try {
    const t0 = Date.now();
    const res = await fetch(CONFIG.bybitBase + '/v5/market/time', { signal: AbortSignal.timeout(8000) });
    const t1 = Date.now();
    const j = await res.json().catch(() => ({}));
    const ms = j?.result?.timeNano ? Number(j.result.timeNano) / 1e6
      : j?.result?.timeSecond ? Number(j.result.timeSecond) * 1000
      : Number(j?.time || 0);
    if (res.ok && ms > 0) {
      const prev = timeOffsetMs;
      timeOffsetMs = Math.round(ms - (t1 - Math.round((t1 - t0) / 2)));
      timeSyncedAt = Date.now();
      if (!prev || Math.abs(timeOffsetMs - prev) > 50) log('time offset', timeOffsetMs + 'ms', 'rtt', (t1 - t0) + 'ms');
    }
  } catch (e) { log('WARN time sync failed:', e.message); }
  return timeOffsetMs;
}

// Symbol catalogue for the phone UI. Cached for 10 minutes: it is 843 rows and
// the UI only needs it to narrow a search.
let symCache = { at: 0, list: [] };
async function symbolList() {
  if (Date.now() - symCache.at < 10 * 60 * 1000 && symCache.list.length) return symCache.list;
  const r = await call('GET', '/v5/market/instruments-info', { category: 'linear', limit: '1000' });
  const list = (r.json?.result?.list || [])
    .filter((i) => i.contractType === 'LinearPerpetual' && i.quoteCoin === 'USDT' && i.status === 'Trading')
    .map((i) => i.symbol)
    .sort();
  if (list.length) symCache = { at: Date.now(), list };
  return symCache.list;
}

async function call(method, path, params) {
  const query = method === 'GET' ? new URLSearchParams(params || {}).toString() : '';
  const payload = method === 'GET' ? query : JSON.stringify(params || {});
  for (let attempt = 0; ; attempt++) {
  const ts = String(Math.round(Date.now() + timeOffsetMs));
  const headers = {
    'X-BAPI-API-KEY': CONFIG.key,
    'X-BAPI-SIGN': sign(ts, payload),
    'X-BAPI-TIMESTAMP': ts,
    'X-BAPI-RECV-WINDOW': CONFIG.recv,
  };
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  const res = await fetch(CONFIG.bybitBase + path + (query ? '?' + query : ''), {
    method, headers, body: method === 'POST' ? payload : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (json.retCode === 10002 && attempt === 0) {
    // Timestamp outside the window: re-measure the offset and sign once more.
    log('retCode 10002 - resyncing time');
    await syncTime(true);
    continue;
  }
  return { status: res.status, json };
  }
}

// Mock keeps the whole flow testable without keys: create/detail/close behave
// like Bybit and PnL drifts upward so the kill switch can be observed.
const mock = { bots: new Map(), seq: 0 };
const mockApi = {
  async price() { return 43000; },
  async tick() { return '0.01'; },
  async create(body) {
    mock.seq += 1;
    const id = String(900000000000000000n + BigInt(mock.seq));
    mock.bots.set(id, { pnl: 0 });
    log('mock create', body.symbol, 'mode=' + body.grid_mode, 'dir=' + body.direction, body.min_price + '-' + body.max_price);
    return { json: { retCode: 0, result: { status_code: 200, bot_id: id, check_code: 'FGRID_CHECK_CODE_SUCCESS' } } };
  },
  async detail(id) {
    // A real exchange still holds bots this process did not create, e.g. after a
    // restart. Synthesise them so the store-restore path is testable.
    let b = mock.bots.get(id);
    if (!b) { b = { pnl: 0.5 }; mock.bots.set(id, b); }
    b.pnl += 0.005;
    return { json: { retCode: 0, result: { detail: { bot_id: id, status: 'FUTURE_GRID_STATUS_RUNNING', pnl: b.pnl.toFixed(2), pnl_per: (b.pnl / 30).toFixed(8), realised_pnl: '0', unrealised_pnl: b.pnl.toFixed(4), total_investment: '30' } } } };
  },
  async close(id) {
    if (!mock.bots.has(id)) return { json: { retCode: 10001, retMsg: 'bot not found' } };
    mock.bots.delete(id);
    return { json: { retCode: 0, result: { status_code: 0, bot_id: id } } };
  },
};

const realApi = {
  async price(symbol) {
    const r = await call('GET', '/v5/market/tickers', { category: 'linear', symbol });
    const last = r.json?.result?.list?.[0]?.lastPrice;
    if (!last) throw new Error('no price for ' + symbol);
    return Number(last);
  },
  async tick(symbol) {
    const r = await call('GET', '/v5/market/instruments-info', { category: 'linear', symbol });
    return r.json?.result?.list?.[0]?.priceFilter?.tickSize || '0.01';
  },
  async create(body) { return call('POST', '/v5/fgridbot/create', body); },
  async detail(id) { return call('POST', '/v5/fgridbot/detail', { bot_id: id }); },
  async close(id) { return call('POST', '/v5/fgridbot/close', { bot_id: id, close_type: 1 }); },
};

const api = CONFIG.mock ? mockApi : realApi;

async function roundPrice(symbol, price) {
  const tick = await api.tick(symbol);
  const decimals = (String(tick).split('.')[1] || '').length;
  const stepped = Math.round(price / Number(tick)) * Number(tick);
  return stepped.toFixed(decimals);
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// --- create ----------------------------------------------------------------
async function createBot(symbol, modeName) {
  if (!/^[A-Z0-9]{2,20}$/.test(symbol)) throw httpError(400, 'bad symbol');
  // A create during a kill would join after the kill snapshot, escaping the flatten
  // and doubling the call rate at the worst moment.
  if (state.killing) throw httpError(409, 'kill in progress');
  if (state.bots.size >= CONFIG.maxBots) throw httpError(409, 'max bots reached (' + CONFIG.maxBots + ')');
  const raw = modeName === undefined || modeName === null || modeName === '' ? CONFIG.mode : modeName;
  const mode = typeof raw === 'number' ? raw : (MODES[String(raw).toLowerCase()] ?? Number(raw));
  if (!MODE_NAMES[mode]) throw httpError(400, 'mode must be neutral|long|short (1|2|3)');
  if (state.bots.size === 0) state.realised = 0; // a new book starts a new cycle

  await pace(CONFIG.perSec);
  const last = await api.price(symbol);
  // Bybit bounds (help centre): lower bound may not go below 10% of market price,
  // upper bound may not exceed 999,999. Clamp before rounding so a create is never
  // wasted on a range the exchange would reject.
  const min = await roundPrice(symbol, Math.max(last * (1 - CONFIG.downPct / 100), last * 0.1));
  const max = await roundPrice(symbol, Math.min(last * (1 + CONFIG.upPct / 100), 999999));
  if (!(Number(min) > 0) || !(Number(max) > Number(min))) throw httpError(422, 'bad range ' + min + '-' + max + ' at price ' + last);
  if (Number(max) < last * 1.005) throw httpError(422, 'upper bound ' + max + ' is under market*1.005 (' + last + ')');
  const body = {
    symbol,
    grid_mode: mode,
    direction: DIRECTION[mode],
    min_price: min,
    max_price: max,
    cell_number: CONFIG.grids,
    leverage: String(CONFIG.leverage),
    grid_type: CONFIG.gridType,
    total_investment: String(CONFIG.investment),
  };
  if (CONFIG.tpPct && CONFIG.slPct) {
    body.tp_sl_type = 1;
    body.take_profit_per = CONFIG.tpPct;
    body.stop_loss_per = CONFIG.slPct;
  }

  const r = await api.create(body);
  const result = r.json?.result || {};
  const check = result.check_code;
  const botId = result.bot_id ? String(result.bot_id) : '';
  // Same acceptance as the live manager, and as the docs: a live bot_id is the
  // proof. check_code is advisory (a successful create can report UNSPECIFIED).
  if (r.json?.retCode !== 0 || !botId || botId === '0') {
    throw httpError(422, 'create rejected: retCode=' + r.json?.retCode + ' ' + (r.json?.retMsg || '') +
      (check ? ' check=' + check : '') + (result.debug_msg ? ' ' + result.debug_msg : ''));
  }

  state.selected = symbol;
  const meta = { id: botId, symbol, mode, investment: body.total_investment, created_at: new Date().toISOString() };
  state.bots.set(meta.id, { ...meta, pnl: null, status: 'new', lastOk: 0, unsynced: false, createdMs: Date.now() });
  if (state.killing) {
    // A kill that began while this create was in flight snapshotted its ids before
    // this bot existed. Flag it so the first sweep after the kill closes it.
    state.bots.get(meta.id).needsClose = true;
    log('created during kill, will close:', meta.id);
  }
  try { await store.add(meta); } catch (e) {
    state.bots.get(meta.id).unsynced = true;
    log('WARN store write failed for', meta.id, e.message);
  }
  log('created', meta.id, symbol, 'mode=' + MODE_NAMES[mode], 'range=' + min + '-' + max);
  return { ...meta, mode: MODE_NAMES[mode], min_price: min, max_price: max, last_price: last };
}

async function drop(id, why) {
  state.bots.delete(id);
  try { await store.remove([id]); log('pruned', id, why); } catch (e) { log('WARN prune store failed', id, e.message); }
}

// --- watcher ---------------------------------------------------------------
async function sweep() {
  if (state.standby) return;
  const ids = [...state.bots.keys()];
  if (!ids.length) {
    state.combined = 0; state.complete = true; state.updatedAt = Date.now();
    await sleep(1000);
    return;
  }
  // 1 bot -> 1 call/s; 8+ bots -> 8 calls/s; the sweep lengthens, never bursts.
  const perSec = Math.min(CONFIG.perSec, Math.max(1, ids.length));
  let sum = 0, ok = 0;
  for (const id of ids) {
    if (state.killing) return;
    await pace(perSec);
    const bot = state.bots.get(id);
    if (!bot) continue;
    if (bot.unsynced && Date.now() - (bot.lastStoreTry || 0) > 10000) {
      // The id exists on Bybit but not yet in Redis; a restart before this succeeds
      // would orphan the bot. Retry at most every 10 s until it lands.
      bot.lastStoreTry = Date.now();
      try {
        await store.add({ id: bot.id, symbol: bot.symbol, mode: bot.mode, investment: bot.investment, created_at: bot.created_at });
        bot.unsynced = false;
        log('store recovered', bot.id);
      } catch (e) { log('WARN store retry failed', bot.id, e.message); }
    }
    if (bot.needsClose) {
      // A close that failed once must never wait for the threshold again.
      const c = await api.close(id).catch(() => null);
      const cmsg = ((c?.json?.retMsg || '') + ' ' + (c?.json?.result?.debug_msg || ''));
      const gone = c && (c.json?.retCode === 0 || Number(c.json?.result?.status_code) === 404 || ALREADY_CLOSED.test(cmsg));
      if (gone) {
        state.bots.delete(id);
        try { await store.remove([id]); } catch (e) { log('WARN prune store failed', id, e.message); }
        log('retry close ok', id);
        continue;
      }
      bot.status = 'close-failed';
      await pace(perSec);
    }
    try {
      const r = await api.detail(id);
      // The live manager re-checks after every await: a kill that started while
      // this call was in flight may already have removed (and closed) the bot.
      if (state.killing) return;
      if (!state.bots.has(id)) continue;
      const detail = r.json?.result?.detail;
      if (r.json?.retCode === 0 && detail) {
        bot.hadDetail = true; bot.nullChecks = 0; bot.notFound = 0;
        const status = String(detail.status || '');
        bot.status = status || bot.status;
        bot.lastOk = Date.now();
        // pnl_per is a fraction of investment with 0.01% resolution; plain pnl is
        // rounded, which is useless when the target is 0.5 USDT across 50 bots.
        const hasPer = detail.pnl_per !== undefined && detail.pnl_per !== null && String(detail.pnl_per).trim() !== '';
        const per = hasPer ? Number(detail.pnl_per) : NaN;
        const invest = Number(bot.investment || detail.total_investment || 0);
        const realised = Number(detail.realised_pnl);
        const unrealised = Number(detail.unrealised_pnl);
        let pnl;
        if (Number.isFinite(per) && invest > 0) pnl = per * invest;
        else if (Number.isFinite(realised) && Number.isFinite(unrealised)) pnl = realised + unrealised;
        else pnl = Number(detail.pnl);
        if (TERMINAL_STATUSES.has(status)) {
          // A bot that closes itself keeps its loss: bank it so the remaining
          // open bots can never fake a positive combined figure.
          if (Number.isFinite(pnl)) state.realised = round4(state.realised + pnl);
          await drop(id, status);
          continue;
        }
        if (Number.isFinite(pnl)) { bot.pnl = pnl; sum += pnl; ok += 1; }
      } else if (r.json?.retCode === 0 && !detail) {
        // Live-manager rules: 3 consecutive 404s proves the id is gone; a bot that
        // never once returned a detail is a ghost and is closed defensively.
        const code = Number(r.json?.result?.status_code || 0);
        if (code === 404) {
          bot.notFound = (bot.notFound || 0) + 1;
          bot.status = 'not-found ' + bot.notFound + '/3';
          if (bot.notFound >= 3) { await drop(id, '404 x3'); continue; }
        } else {
          bot.nullChecks = (bot.nullChecks || 0) + 1;
          bot.status = 'uninitialised ' + bot.nullChecks + '/60';
          const age = Date.now() - (bot.createdMs || Date.parse(bot.created_at) || Date.now());
          if (!bot.hadDetail && bot.nullChecks >= 60 && age >= 60000) {
            bot.ghostTries = (bot.ghostTries || 0) + 1;
            const c = await api.close(id).catch(() => null);
            const cmsg = ((c?.json?.retMsg || '') + ' ' + (c?.json?.result?.debug_msg || ''));
            const gone = c && (c.json?.retCode === 0 || Number(c.json?.result?.status_code) === 404 || ALREADY_CLOSED.test(cmsg));
            if (gone || bot.ghostTries >= 3) { await drop(id, 'ghost x' + bot.ghostTries); continue; }
          }
        }
      } else if (r.json?.retCode === 10001 || /not found|does not exist/i.test(r.json?.retMsg || '')) {
        bot.notFound = (bot.notFound || 0) + 1;
        bot.status = 'not-found ' + bot.notFound + '/3';
        if (bot.notFound >= 3) { await drop(id, 'not found x3'); continue; }
      } else {
        bot.status = 'error';
      }
    } catch (e) {
      bot.status = 'error';
    }
  }
  if (state.killing) return;
  const complete = ok === ids.length && ok > 0;
  if (complete) state.combined = round4(sum + state.realised);
  state.complete = complete;
  state.updatedAt = Date.now();

  const cooling = state.lastKill && Date.now() - state.lastKill.at < 15000;
  if (complete && state.combined >= CONFIG.threshold && !state.killQueued && !cooling) {
    state.killQueued = true;
    log('threshold hit: ' + state.combined + ' >= ' + CONFIG.threshold);
    killAll('threshold').catch((e) => log('kill failed', e.message)).finally(() => { state.killQueued = false; });
  }
}

async function watchLoop() {
  while (true) {
    if (state.standby) { await sleep(1000); continue; }
    if (state.killing) { await sleep(300); continue; }
    try { await sweep(); } catch (e) { log('sweep error', e.message); await sleep(1000); }
  }
}

// --- kill ------------------------------------------------------------------
async function killAll(reason) {
  if (state.killing) throw httpError(409, 'kill already running');
  state.killing = true;
  const ids = [...state.bots.keys()];
  const closed = [], failed = [];
  let banked = 0;
  log('kill start:', ids.length, 'bot(s), reason=' + reason);
  try {
    for (const id of ids) {
      await pace(CONFIG.perSec);
      try {
        const r = await api.close(id);
        const res = r.json?.result || {};
        const msg = (r.json?.retMsg || '') + ' ' + (res.debug_msg || '');
        // Same rule as the live manager: retCode 0 confirms the close; a 404 or an
        // already-closed/invalid-status reply means the bot is gone either way.
        const ok = r.json?.retCode === 0 || Number(res.status_code) === 404 || ALREADY_CLOSED.test(msg);
        if (ok) {
          banked += Number(state.bots.get(id)?.pnl) || 0;
          closed.push(id);
          state.bots.delete(id);
        } else {
          const still = state.bots.get(id);
          if (still) still.needsClose = true; // sweep keeps retrying until it is gone
          failed.push({ id, error: 'retCode=' + r.json?.retCode + ' ' + (r.json?.retMsg || '') + ' status_code=' + (res.status_code ?? '') });
        }
      } catch (e) {
        // A thrown close (timeout, socket reset) has no response body to inspect.
        // Without this flag the bot waits for the threshold to be hit again, which
        // may never happen once its PnL has been banked.
        const still = state.bots.get(id);
        if (still) still.needsClose = true;
        failed.push({ id, error: e.message });
      }
    }
    if (closed.length) {
      try { await store.remove(closed); } catch (e) { log('WARN store remove failed', e.message); }
    }
    state.lastKill = { at: Date.now(), reason, closed: closed.length, failed, banked: round4(banked) };
    state.updatedAt = Date.now();
    if (failed.length === 0) {
      state.combined = 0;
      state.realised = 0;
    } else {
      // Partial kill: the closed bots' result stays on the books, so the
      // remaining ones cannot pretend the book is flat or green.
      state.realised = round4(state.realised + banked);
      state.combined = state.realised;
    }
    state.updatedAt = Date.now();
    log('kill done: closed=' + closed.length + ' failed=' + failed.length);
    return state.lastKill;
  } finally {
    state.killing = false;
  }
}

// --- http ------------------------------------------------------------------
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization,content-type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
};

function json(res, status, body) {
  const text = JSON.stringify(body);
  res.writeHead(status, { ...CORS, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(text) });
  res.end(text);
}

function bearer(req) {
  const h = req.headers.authorization || '';
  return h.startsWith('Bearer ') ? h.slice(7) : '';
}

function same(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function requireToken(req, expected) {
  if (!expected) throw httpError(500, 'server token not configured');
  if (!same(bearer(req), expected)) throw httpError(401, 'unauthorized');
}

async function readJson(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) throw httpError(413, 'body too large');
    chunks.push(chunk);
  }
  if (!size) return {};
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { throw httpError(400, 'invalid json'); }
}

function statusBody() {
  return {
    ok: true,
    combined: state.combined,
    realised: state.realised,
    complete: state.complete,
    count: state.bots.size,
    updatedAt: state.updatedAt,
    ageMs: state.updatedAt ? Date.now() - state.updatedAt : null,
    invested: [...state.bots.values()].reduce((a, b) => a + (Number(b.investment) || 0), 0),
    threshold: CONFIG.threshold,
    preset: {
      grids: CONFIG.grids, leverage: CONFIG.leverage, investment: CONFIG.investment,
      bandDownPct: CONFIG.downPct, bandUpPct: CONFIG.upPct, mode: CONFIG.mode,
    },
    selected: state.selected,
    pickSeq: state.pickSeq,
    killing: state.killing,
    standby: state.standby,
    lockHolder: state.lockHolder,
    timeOffsetMs: timeOffsetMs,
    timeSyncedAt: timeSyncedAt || null,
    lastKill: state.lastKill,
    bots: [...state.bots.values()].map((b) => ({
      id: b.id,
      symbol: b.symbol,
      mode: MODE_NAMES[b.mode] || b.mode,
      pnl: b.pnl,
      pnlPct: b.pnl !== null && b.pnl !== undefined && Number(b.investment) > 0
        ? Math.round((b.pnl / Number(b.investment)) * 100 * 1000) / 1000
        : null,
      ageMs: b.lastOk ? Date.now() - b.lastOk : null,
      status: b.status,
      unsynced: b.unsynced,
      needsClose: Boolean(b.needsClose),
    })),
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  // UptimeRobot and most uptime probes ask with HEAD; answer it exactly like GET
  // (Node keeps the headers and drops the body for HEAD).
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  try {
    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS);
      return res.end();
    }
    if (method === 'GET' && url.pathname === '/health') {
      return json(res, 200, { ok: true, bots: state.bots.size, killing: state.killing, standby: state.standby, updatedAt: state.updatedAt });
    }
    if (method === 'GET' && url.pathname === '/status') {
      requireToken(req, CONFIG.auth);
      return json(res, 200, statusBody());
    }
    if (method === 'GET' && url.pathname === '/symbols') {
      requireToken(req, CONFIG.auth);
      const list = await symbolList();
      return json(res, 200, { ok: true, count: list.length, symbols: list });
    }
    if (method === 'GET' && url.pathname === '/ui') {
      const t = url.searchParams.get('t') || '';
      const k = url.searchParams.get('k') || '';
      if (!CONFIG.auth || !same(t, CONFIG.auth)) return json(res, 401, { ok: false, error: 'unauthorized' });
      const html = UI_HTML.replace('__AUTH__', JSON.stringify(t)).replace('__KILL__', JSON.stringify(k));
      res.writeHead(200, { ...CORS, 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Content-Length': Buffer.byteLength(html) });
      return res.end(html);
    }
    if (req.method === 'POST' && url.pathname === '/select') {
      requireToken(req, CONFIG.auth);
      const body = await readJson(req);
      const symbol = String(body.symbol || '').toUpperCase();
      if (!/^[A-Z0-9]{2,20}$/.test(symbol)) throw httpError(400, 'bad symbol');
      // Only symbols this account can actually trade; the picker list is the same
      // one the page searched, so a hit here means the create will not 404.
      const list = await symbolList();
      if (list.length && !list.includes(symbol)) throw httpError(404, 'unknown symbol ' + symbol);
      state.selected = symbol;
      state.pickSeq++;
      return json(res, 200, { ok: true, selected: symbol, pickSeq: state.pickSeq });
    }
    if (req.method === 'POST' && url.pathname === '/picked') {
      requireToken(req, CONFIG.auth);
      state.pickSeq++;
      return json(res, 200, { ok: true, pickSeq: state.pickSeq, selected: state.selected });
    }
    if (req.method === 'POST' && url.pathname === '/bots') {
      requireToken(req, CONFIG.auth);
      if (state.standby) throw httpError(503, 'standby: another instance holds the lease');
      const body = await readJson(req);
      const symbol = String(body.symbol || '').toUpperCase();
      const meta = await serial(() => createBot(symbol, body.mode));
      return json(res, 200, { ok: true, bot: meta });
    }
    if (req.method === 'POST' && url.pathname === '/target') {
      requireToken(req, CONFIG.auth);
      const body = await readJson(req);
      const v = Number(body.value);
      if (!Number.isFinite(v) || v < 0.01 || v > 100) throw httpError(400, 'target must be 0.01..100');
      CONFIG.threshold = round4(v);
      log('threshold set to', CONFIG.threshold);
      return json(res, 200, { ok: true, threshold: CONFIG.threshold });
    }
    if (req.method === 'POST' && url.pathname === '/kill') {
      requireToken(req, CONFIG.killAuth);
      if (state.standby) throw httpError(503, 'standby: another instance holds the lease');
      const body = await readJson(req);
      const out = await killAll(String(body.reason || 'manual'));
      return json(res, 200, { ok: true, kill: out });
    }
    if (method === 'GET' && url.pathname === '/') {
      return json(res, 200, { service: 'grid-bot', docs: ['GET /health', 'GET /status', 'GET /symbols', 'GET /ui?t=..&k=..', 'POST /select', 'POST /picked', 'POST /bots', 'POST /kill', 'POST /target'] });
    }
    json(res, 404, { ok: false, error: 'not found' });
  } catch (e) {
    json(res, e.status || 500, { ok: false, error: e.message });
  }
});

// Bound how long a stalled client can hold a socket or a shutdown.
server.headersTimeout = 10000;
server.requestTimeout = 30000;
server.keepAliveTimeout = 5000;

async function boot() {
  if (!CONFIG.mock) {
    if (!CONFIG.key || !CONFIG.secret) throw new Error('BYBIT_KEY / BYBIT_SECRET missing');
    if (!CONFIG.auth || !CONFIG.killAuth) throw new Error('AUTH_TOKEN / KILL_TOKEN missing');
  }
  if (CONFIG.upstashUrl) {
    try {
      await loadStore();
    } catch (e) {
      // Starting without the id set would orphan every running bot.
      log('FATAL store unreachable at boot:', e.message);
      throw e;
    }
  } else {
    log('WARN no UPSTASH_URL - ids are memory only');
  }
  await syncTime(true);
  setInterval(() => { syncTime().catch(() => {}); }, 10 * 60 * 1000).unref?.();
  if (!(await lockAcquire())) {
    state.standby = true;
    log('lease held by', state.lockHolder || '?', '- standby');
    standbyLoop();
  } else {
    log('lease acquired:', INSTANCE_ID.slice(0, 8));
    startHeartbeat();
  }
  server.listen(CONFIG.port, '0.0.0.0', () => {
    log('listening on :' + CONFIG.port, CONFIG.mock ? '(mock)' : '(live)', 'threshold=' + CONFIG.threshold,
    CONFIG.grids + ' grids, +/-' + Math.round(CONFIG.downPct) + '/' + Math.round(CONFIG.upPct) + '%, ' +
    CONFIG.leverage + 'x, ' + CONFIG.investment + ' USDT');
    watchLoop();
  });
}

server.on('error', (e) => { log('FATAL server error:', e.message); process.exit(1); });

let shuttingDown = false;
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, async () => {
    if (shuttingDown) return;
    shuttingDown = true;
    log(sig, '- shutting down');
    // Stop polling before handing the lease over: the handler waits up to 5 s for
    // open connections, and a sweep must not call Bybit after the lease is gone.
    state.standby = true;
    if (lockTimer) { clearInterval(lockTimer); lockTimer = null; }
    await lockRelease();
    server.close(() => process.exit(0));
    server.closeAllConnections?.();
    setTimeout(() => process.exit(0), 5000);
  });
}

process.on('unhandledRejection', (e) => log('unhandledRejection:', (e && e.message) || e));
process.on('uncaughtException', (e) => { log('uncaughtException:', (e && e.stack) || e); process.exit(1); });

boot().catch((e) => { log('boot failed:', e.message); process.exit(1); });
