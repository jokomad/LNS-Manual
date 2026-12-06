// Local control server for the Bybit grid-bot workflow (port 2354).
// Boot: close only the instance that owns our DevTools port, start a fresh one
// via THORIUM.BAT, wait for the trade page in the NORMAL window, then stop and
// wait for a manual login if the session is not signed in.
import http from 'node:http';
import { spawn, execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { closeBrowser, createTarget, closeTarget, listTargets, getBrowserContexts, evaluateTarget } from './lib/cdp.mjs';

const CONFIG = {
  port: 2354,
  bat: 'D:\\LNS-Manager\\Thorium_Bybit\\THORIUM.BAT',
  portableDir: 'D:\\LNS-Manager\\Thorium_Bybit',
  exeName: 'thorium.exe',
  debugPort: 9333,
  startUrl: 'https://www.bybit.com/en/trade/usdt/BTCUSDT',
  urlMatch: '/trade/usdt/BTCUSDT',
  loginPollMs: 5000,
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const state = {
  startedAt: new Date().toISOString(),
  lastError: null,
  pageReady: null,
  loggedIn: null,
  tradeTarget: null,
  pnl: null,
};
let watchingLogin = false;

async function debugJson(path) {
  const res = await fetch('http://127.0.0.1:' + CONFIG.debugPort + path);
  if (!res.ok) throw new Error(path + ' -> HTTP ' + res.status);
  return res.json();
}

async function tryVersion() {
  try { return await debugJson('/json/version'); } catch { return null; }
}

// Read-only lookup, used only to explain why a launch failed. Never kills.
function ourPids() {
  return new Promise((resolve) => {
    const ps = 'Get-CimInstance Win32_Process -Filter "Name=\'' + CONFIG.exeName + '\'" | '
      + 'Where-Object { $_.CommandLine -like \'*Thorium_Bybit*\' -and $_.CommandLine -notmatch \'--type=\' } | '
      + 'Select-Object -ExpandProperty ProcessId';
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true }, (err, stdout) => {
      if (err || !stdout) return resolve([]);
      resolve(stdout.split(/\s+/).map((s) => s.trim()).filter(Boolean));
    });
  });
}

async function waitPortDown(ms = 20000) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    if (!(await tryVersion())) return true;
    await sleep(300);
  }
  return !(await tryVersion());
}

// Only an instance answering on our DevTools port is ours to close.
async function closeExisting() {
  if (!(await tryVersion())) return { closed: false, reason: 'nothing on ' + CONFIG.debugPort };
  log('closing running instance via DevTools');
  try { await closeBrowser(CONFIG.debugPort); } catch (err) { log('cdp close failed:', err.message); }
  if (await waitPortDown(20000)) {
    state.pageReady = null;
    state.loggedIn = null;
    state.tradeTarget = null;
    log('closed');
    return { closed: true };
  }
  return { closed: false, reason: 'DevTools port still open after close' };
}

async function launchViaBat() {
  if (!existsSync(CONFIG.bat)) throw new Error('launcher not found: ' + CONFIG.bat);
  log('starting browser via THORIUM.BAT');
  const child = spawn('cmd.exe', ['/c', CONFIG.bat], { cwd: CONFIG.portableDir, detached: true, stdio: 'ignore', windowsHide: true });
  child.unref();
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    const v = await tryVersion();
    if (v) return v;
    await sleep(400);
  }
  const pids = await ourPids();
  throw new Error('no DevTools port on ' + CONFIG.debugPort + ' after launch.'
    + (pids.length
      ? ' A Thorium for this profile is already running without the debug port (pid ' + pids.join(',') + '); close it and try again - this server does not kill it.'
      : ' Check that THORIUM.BAT has --remote-debugging-port=' + CONFIG.debugPort + '.'));
}

// Pages in the normal window only. This Chromium reports a context id for the
// default window too, so the test is 'not in the incognito context list'.
async function normalPages() {
  try {
    const [targets, incognito] = await Promise.all([
      listTargets(CONFIG.debugPort),
      getBrowserContexts(CONFIG.debugPort),
    ]);
    const incognitoIds = new Set(incognito);
    return targets.filter((t) => t.type === 'page' && !(t.browserContextId && incognitoIds.has(t.browserContextId)));
  } catch { return []; }
}

async function incognitoCount() {
  try {
    const [targets, incognito] = await Promise.all([
      listTargets(CONFIG.debugPort),
      getBrowserContexts(CONFIG.debugPort),
    ]);
    const ids = new Set(incognito);
    return targets.filter((t) => t.type === 'page' && t.browserContextId && ids.has(t.browserContextId)).length;
  } catch { return 0; }
}

async function findTradePage() {
  const pages = await normalPages();
  return pages.find((p) => (p.url || '').includes(CONFIG.urlMatch)) || null;
}

async function ensureTradeTab() {
  const found = await findTradePage();
  if (found) { state.tradeTarget = found.targetId; return found; }
  log('opening trade page in the normal window');
  const created = await createTarget(CONFIG.debugPort, CONFIG.startUrl);
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    await sleep(500);
    const page = await findTradePage();
    if (page) { state.tradeTarget = page.targetId; return page; }
  }
  return null;
}

const PAGE_STATE = "(() => ({ ready: document.readyState, url: location.href, chars: document.body ? document.body.innerText.length : 0 }))()";

async function waitForPageLoaded(targetId, timeoutMs = 60000) {
  if (!targetId) return false;
  const deadline = Date.now() + timeoutMs;
  let prev = null;
  let last = null;
  while (Date.now() < deadline) {
    try { last = await evaluateTarget(CONFIG.debugPort, targetId, PAGE_STATE); } catch { /* target busy */ }
    const done = last && last.ready === 'complete' && last.chars > 900;
    if (done && prev !== null && Math.abs(last.chars - prev) <= 10) {
      await sleep(600);
      state.pageReady = { at: new Date().toISOString(), url: last.url, chars: last.chars };
      log('page loaded: text settled (' + last.chars + ' chars)');
      return true;
    }
    prev = done ? last.chars : null;
    await sleep(700);
  }
  log('page did not finish loading in time');
  return false;
}

// Logged out looks like: no isLogin cookie plus visible Log In / Sign Up controls.
// 'Assets' text is NOT usable - it also appears in the logged-out marketing menu.
const LOGIN_STATE = String.raw`(() => {
  const t = document.body ? document.body.innerText : '';
  let isLogin = null;
  for (const p of document.cookie.split(';')) { const [k, ...v] = p.trim().split('='); if (k === 'isLogin') isLogin = v.join('='); }
  const norm = (s) => (s || '').replace(/\s+/g, ' ').trim();
  const count = (re) => Array.from(document.querySelectorAll('a, button')).filter((e) => re.test(norm(e.innerText))).length;
  return { isLogin, loginButtons: count(/^log\s*in$/i), signupButtons: count(/^sign\s*up$/i), chars: t.length };
})()`;

async function checkLogin(targetId) {
  if (!targetId) return { loggedIn: false, reason: 'no page' };
  try {
    const s = await evaluateTarget(CONFIG.debugPort, targetId, LOGIN_STATE);
    const loggedIn = s.isLogin === '1' && s.loginButtons === 0;
    return { loggedIn, detail: s };
  } catch (err) {
    return { loggedIn: false, reason: err.message };
  }
}

const BANNER_ID = 'lns-logout-banner';

// Injected look of the warning. pointer-events:none keeps the page usable,
// so the Log In button underneath can still be clicked.
const BANNER_SHOW = String.raw`(() => {
  const ID = 'lns-logout-banner';
  if (document.getElementById(ID)) return 'present';
  const el = document.createElement('div');
  el.id = ID;
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483647;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1.2rem;background:rgba(0,0,0,0.78);pointer-events:none;font-family:system-ui,Segoe UI,Arial,sans-serif';
  const title = document.createElement('div');
  title.textContent = 'LOGGED OUT';
  title.style.cssText = 'font-size:clamp(44px,8.5vw,170px);font-weight:900;letter-spacing:0.05em;color:#ff1f1f;text-shadow:0 0 30px rgba(255,0,0,0.6);line-height:1.05;text-align:center;padding:0 4vw';
  const sub = document.createElement('div');
  sub.textContent = 'Log in in this window - the server is waiting';
  sub.style.cssText = 'font-size:clamp(14px,1.3vw,22px);color:#f2f2f2;opacity:0.9;padding:0 4vw;text-align:center';
  el.appendChild(title);
  el.appendChild(sub);
  document.documentElement.appendChild(el);
  return 'added';
})()`;

const BANNER_HIDE = String.raw`(() => {
  const el = document.getElementById('lns-logout-banner');
  if (el) { el.remove(); return 'removed'; }
  return 'absent';
})()`;

async function showBanner(targetId) {
  try { return await evaluateTarget(CONFIG.debugPort, targetId, BANNER_SHOW); }
  catch (err) { return 'error: ' + err.message; }
}

async function hideBanner(targetId) {
  try { return await evaluateTarget(CONFIG.debugPort, targetId, BANNER_HIDE); }
  catch (err) { return 'error: ' + err.message; }
}

// Keeps the login state live after boot: shows the banner while signed out,
// clears it as soon as a manual sign-in is detected. Never types or clicks.
let monitoring = false;

async function ensureBadge(targetId) {
  try {
    const alive = await evaluateTarget(CONFIG.debugPort, targetId, "!!(window.__LNS_PNL && document.getElementById('lns-pnl-badge'))");
    if (alive) return;
    if (!(await evaluateTarget(CONFIG.debugPort, targetId, "(() => (document.body.innerText||'').includes('Show all Futures Grid Bots'))()"))) return;
    state.pnl = await installPnlBadge(targetId);
  } catch { /* page busy; next tick */ }
}
let busy = false;
let paused = false;
let retryAfter = 0;
async function loginMonitor() {
  if (monitoring) return;
  monitoring = true;
  while (true) {
    await sleep(CONFIG.loginPollMs);
    const page = await findTradePage();
    if (!page) continue;
    state.tradeTarget = page.targetId;
    const r = await checkLogin(page.targetId);
    const was = state.loggedIn;
    state.loggedIn = r.loggedIn;
    if (!r.loggedIn) {
      await showBanner(page.targetId);
      if (was !== false) log('NOT LOGGED IN: waiting for a manual sign-in in the browser window');
    } else {
      if (was === false) { await hideBanner(page.targetId); log('logged in - ready'); }
      await ensureBadge(page.targetId);
    }
  }
}

const BOT_BUTTON_SEL = '.integrated-order-tool-bot';

const BOT_CLICK = String.raw`(() => {
  const b = document.querySelector('.integrated-order-tool-bot');
  if (!b) return 'no-button';
  b.click();
  return 'clicked';
})()`;

// The dock container always exists, so only this label proves the bot panel is
// really open; it only renders inside that panel.
const BOT_STATE = String.raw`(() => {
  const t = document.body.innerText || '';
  return { showAll: t.includes('Show all Futures Grid Bots'), button: !!document.querySelector('.integrated-order-tool-bot') };
})()`;

// Opens the Trading Bot panel in the bottom dock. A plain element click is used
// because the control is a React span; synthetic mouse events can land before
// its handler is bound.
async function openTradingBot(targetId) {
  if (!targetId) return { opened: false, reason: 'no page' };
  try {
    const now = await evaluateTarget(CONFIG.debugPort, targetId, BOT_STATE);
    if (now.showAll) return { opened: true, alreadyOpen: true };
  } catch { /* keep going */ }

  const findDeadline = Date.now() + 25000;
  let clicked = null;
  while (Date.now() < findDeadline) {
    try { clicked = await evaluateTarget(CONFIG.debugPort, targetId, BOT_CLICK); }
    catch (err) { clicked = 'error: ' + err.message; }
    if (clicked === 'clicked') break;
    await sleep(500);
  }
  if (clicked !== 'clicked') {
    log('Trading Bot button not found (' + clicked + ')');
    return { opened: false, reason: clicked };
  }

  const openDeadline = Date.now() + 20000;
  while (Date.now() < openDeadline) {
    await sleep(400);
    try {
      const s = await evaluateTarget(CONFIG.debugPort, targetId, BOT_STATE);
      if (s.showAll) { log('Trading Bot panel opened'); return { opened: true }; }
    } catch { /* panel may be re-rendering */ }
  }
  log('Trading Bot clicked but the panel did not appear');
  return { opened: false, reason: 'panel did not appear' };
}

// In-page live watcher. It is injected only after the Trading Bot panel is open,
// sums the Total P&L column of EVERY row listed (not one bot, not the first),
// repaints the badge every second, and publishes window.__LNS_PNL for the
// server. Green = combined positive, red = combined negative.
const PNL_SCRIPT = String.raw`(() => {
  const ID = 'lns-pnl-badge';
  const HEAD = 'Total P&L';
  const parseNum = (s) => {
    const m = String(s || '').replace(/\u00a0/g, ' ').match(/-?\d[\d,]*(?:\.\d+)?/);
    return m ? parseFloat(m[0].replace(/,/g, '')) : null;
  };
  const findTable = () => {
    for (const t of document.querySelectorAll('table')) {
      const heads = Array.from(t.querySelectorAll('thead th, thead td')).map((h) => (h.innerText || '').replace(/\s+/g, ' ').trim());
      if (heads.includes(HEAD)) return t;
    }
    return null;
  };
  const sample = () => {
    const t = findTable();
    if (!t) return { ok: false, reason: 'panel closed' };
    const heads = Array.from(t.querySelectorAll('thead th, thead td')).map((h) => (h.innerText || '').replace(/\s+/g, ' ').trim());
    const idx = heads.indexOf(HEAD);
    const rows = Array.from(t.querySelectorAll('tbody tr'));
    const vals = [];
    let missing = 0;
    for (const r of rows) {
      const cells = r.querySelectorAll('td');
      const v = cells[idx] ? parseNum(cells[idx].innerText) : null;
      if (v === null) { missing++; continue; }
      vals.push(v);
    }
    if (!vals.length) return { ok: false, reason: 'no bots listed', rows: rows.length, missing };
    const total = vals.reduce((a, b) => a + b, 0);
    // A total that silently skips a row is worse than no total: it is exactly the
    // 'one bot's profit vs everyone's loss' mistake. Mark it incomplete instead.
    return { ok: missing === 0, complete: missing === 0, count: vals.length, rows: rows.length,
             missing, total: Math.round(total * 1e6) / 1e6 };
  };
  const render = (s) => {
    let el = document.getElementById(ID);
    if (!el) {
      el = document.createElement('div');
      el.id = ID;
      el.style.cssText = 'position:fixed;top:14px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;font-family:system-ui,Segoe UI,Arial,sans-serif;font-weight:800;font-size:22px;letter-spacing:0.02em;padding:10px 20px;border-radius:12px;background:rgba(10,12,16,0.84);box-shadow:0 4px 18px rgba(0,0,0,0.45);border:1px solid rgba(255,255,255,0.14);white-space:nowrap';
      document.documentElement.appendChild(el);
    }
    if (s.ok) {
      el.style.color = s.total >= 0 ? '#16c784' : '#ea3943';
      el.textContent = 'Combined PnL ' + (s.total > 0 ? '+' : '') + s.total.toFixed(4) + ' USDT  ·  ' + s.count + ' bot' + (s.count === 1 ? '' : 's');
    } else if (s.total !== undefined && s.count) {
      el.style.color = '#f0b90b';
      el.textContent = 'Combined PnL (partial) ' + (s.total > 0 ? '+' : '') + s.total.toFixed(4) + ' USDT  ·  ' + s.count + '/' + s.rows + ' bots';
    } else {
      el.style.color = '#9aa4b2';
      el.textContent = 'Combined PnL \u2014 ' + s.reason;
    }
    window.__LNS_PNL = { ok: s.ok, complete: s.complete !== false, count: s.count || 0, rows: s.rows || 0,
      missing: s.missing || 0, total: s.total, reason: s.reason || null, at: Date.now(), text: el.textContent };
  };
  const tick = () => {
    try { render(sample()); }
    catch (e) { window.__LNS_PNL = { ok: false, count: 0, reason: 'error', error: String(e), at: Date.now() }; }
  };
  tick();
  if (!window.__LNS_PNL_TIMER) window.__LNS_PNL_TIMER = setInterval(tick, 1000);
  return window.__LNS_PNL;
})()`;

// The panel lists only the current symbol unless this filter is on, and a
// combined number must cover every bot, so force it on before summing.
const SHOW_ALL_SCRIPT = String.raw`(() => {
  const label = Array.from(document.querySelectorAll('span, label, div'))
    .find((e) => (e.textContent || '').trim() === 'Show all Futures Grid Bots');
  if (!label) return 'label-missing';
  const box = (label.closest('label') ? label.closest('label').querySelector('input') : null)
    || (label.parentElement ? label.parentElement.querySelector('input') : null);
  if (!box) return 'input-missing';
  if (!box.checked) { box.click(); return 'checked'; }
  return 'already';
})()`;

async function installPnlBadge(targetId) {
  if (!targetId) return { ok: false, reason: 'no page' };
  try {
    const filter = await evaluateTarget(CONFIG.debugPort, targetId, SHOW_ALL_SCRIPT);
    if (filter === 'checked') {
      await sleep(1500);
      log('ticked Show all Futures Grid Bots so every bot is counted');
    }
    let sample = await evaluateTarget(CONFIG.debugPort, targetId, PNL_SCRIPT);
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline && (!sample || !sample.ok)) {
      await sleep(700);
      try { sample = await evaluateTarget(CONFIG.debugPort, targetId, 'window.__LNS_PNL || null'); } catch { /* retry */ }
    }
    if (sample && sample.ok) {
      log('PnL badge live: ' + sample.count + ' bot(s), combined ' + sample.total + ' USDT');
    } else {
      log('PnL badge installed, idle: ' + (sample && (sample.reason || sample.error)));
    }
    return sample || { ok: false, reason: 'no sample' };
  } catch (err) {
    log('PnL badge failed:', err.message);
    return { ok: false, reason: err.message };
  }
}

async function closeBlankTabs() {
  let pages = await normalPages();
  if (pages.length <= 1) return pages;
  const trade = pages.find((p) => (p.url || '').includes(CONFIG.urlMatch));
  if (!trade) return pages;
  state.tradeTarget = trade.targetId;
  for (const p of pages) {
    const blank = (p.url || '').startsWith('chrome://newtab');
    const duplicate = p.targetId !== trade.targetId && (p.url || '').includes(CONFIG.urlMatch);
    if (blank || duplicate) {
      try { await closeTarget(CONFIG.debugPort, p.targetId); } catch (err) { log('tab close failed:', err.message); }
    }
  }
  pages = await normalPages();
  return pages;
}

async function startFresh() {
  if (busy) return { launched: false, reason: 'busy' };
  busy = true;
  try {
    await closeExisting();
    const version = await launchViaBat();
    const page = await ensureTradeTab();
    const loaded = await waitForPageLoaded(page ? page.targetId : null);
    const clean = await closeBlankTabs();
    const trade = (clean || []).find((p) => (p.url || '').includes(CONFIG.urlMatch)) || null;
    if (trade) state.tradeTarget = trade.targetId;
    const login = trade ? await checkLogin(trade.targetId) : { loggedIn: false };
    state.loggedIn = login.loggedIn;
    state.lastError = null;
    let bot = { opened: false };
    if (login.loggedIn && trade) {
      bot = await openTradingBot(trade.targetId);
      if (bot.opened) state.pnl = await installPnlBadge(trade.targetId);
    }
    if (!login.loggedIn && trade) await showBanner(trade.targetId);
    loginMonitor();
    return { launched: true, version, pages: clean, loaded, loggedIn: login.loggedIn, bot };
  } finally {
    busy = false;
  }
}

async function ensureRunning() {
  if (busy) return { launched: false, reason: 'busy' };
  const version = await tryVersion();
  if (!version) return startFresh();
  const page = await ensureTradeTab();
  const loaded = await waitForPageLoaded(page ? page.targetId : null, 20000);
  const login = page ? await checkLogin(page.targetId) : { loggedIn: false };
  state.loggedIn = login.loggedIn;
  state.lastError = null;
  const bot = login.loggedIn && page ? await openTradingBot(page.targetId) : { opened: false };
  if (bot.opened && page) state.pnl = await installPnlBadge(page.targetId);
  if (!login.loggedIn && page) await showBanner(page.targetId);
  loginMonitor();
  return { launched: false, version, pages: await normalPages(), loaded, loggedIn: login.loggedIn, bot };
}

// If the portable browser dies while the server is up (crash, task kill, someone
// closing it), rebuild the same state: fresh browser, trade page, login check,
// bot panel - then the tasks we add later keep running.
const WATCHDOG_MS = 5000;
const RETRY_MS = 30000;

async function watchdogTick() {
  if (busy || paused) return;
  if (Date.now() < retryAfter) return;

  const version = await tryVersion();
  if (!version) {
    log('browser is gone - starting a new one');
    try {
      const r = await startFresh();
      log('recovered: loaded=' + r.loaded + ', loggedIn=' + r.loggedIn
        + ', tradingBot=' + (r.bot && r.bot.opened ? 'open' : 'closed'));
    } catch (err) {
      state.lastError = String(err.message || err);
      retryAfter = Date.now() + RETRY_MS;
      log('recovery failed:', state.lastError, '- next attempt in ' + RETRY_MS / 1000 + 's');
    }
    return;
  }

  const page = await findTradePage();
  if (page) return;

  log('trade page is gone - reopening');
  try {
    const p = await ensureTradeTab();
    const loaded = await waitForPageLoaded(p ? p.targetId : null, 30000);
    if (p) {
      const login = await checkLogin(p.targetId);
      state.loggedIn = login.loggedIn;
      if (login.loggedIn) {
        const bot = await openTradingBot(p.targetId);
        if (bot.opened) state.pnl = await installPnlBadge(p.targetId);
      }
      else await showBanner(p.targetId);
    }
    log('page reopened: loaded=' + loaded);
  } catch (err) {
    log('reopen failed:', err.message);
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1:' + CONFIG.port);
  const send = (code, body) => {
    res.writeHead(code, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body, null, 2));
  };
  try {
    if (url.pathname === '/health') {
      const version = await tryVersion();
      return send(200, {
        ok: !!version,
        serverStartedAt: state.startedAt,
        port: CONFIG.port,
        debugPort: CONFIG.debugPort,
        browser: version ? version.Browser : null,
        loggedIn: state.loggedIn,
        pageReady: state.pageReady,
        tradeTarget: state.tradeTarget,
        incognitoTabs: await incognitoCount(),
        pages: (await normalPages()).map((p) => ({ title: p.title, url: p.url })),
        lastError: state.lastError,
      });
    }
    if (url.pathname === '/tabs') {
      return send(200, { pages: (await normalPages()).map((p) => ({ title: p.title, url: p.url, id: p.targetId })) });
    }
    if (url.pathname === '/login') {
      const page = await findTradePage();
      const r = page ? await checkLogin(page.targetId) : { loggedIn: false, reason: 'no trade page' };
      state.loggedIn = r.loggedIn;
      return send(200, { loggedIn: r.loggedIn, detail: r.detail || null, reason: r.reason || null });
    }
    if (url.pathname === '/pnl') {
      const page = await findTradePage();
      let pnl = null;
      if (page) {
        try { pnl = await evaluateTarget(CONFIG.debugPort, page.targetId, 'window.__LNS_PNL || null'); }
        catch (err) { pnl = { ok: false, reason: err.message }; }
      }
      return send(200, { pnl, loggedIn: state.loggedIn });
    }
    if (url.pathname === '/launch' && req.method === 'POST') {
      paused = false;
      retryAfter = 0;
      const b = await ensureRunning();
      return send(200, { ok: true, launched: b.launched, loaded: b.loaded, loggedIn: b.loggedIn, browser: b.version ? b.version.Browser : null });
    }
    if (url.pathname === '/restart' && req.method === 'POST') {
      const b = await startFresh();
      return send(200, { ok: true, restarted: true, loaded: b.loaded, loggedIn: b.loggedIn, tradingBot: b.bot, pnl: state.pnl, browser: b.version.Browser });
    }
    if (url.pathname === '/close' && req.method === 'POST') {
      paused = true;
      log('close requested - auto-recovery paused until /launch');
      return send(200, { ok: true, ...(await closeExisting()) });
    }
    return send(404, { error: 'not found', routes: ['GET /health', 'GET /tabs', 'GET /login', 'POST /launch', 'POST /restart', 'POST /close'] });
  } catch (err) {
    state.lastError = String(err.message || err);
    log('error:', state.lastError);
    return send(500, { ok: false, error: state.lastError });
  }
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    log('port ' + CONFIG.port + ' is already in use - is the server already running?');
    process.exit(1);
  }
  log('server error:', err.message);
  process.exit(1);
});

server.listen(CONFIG.port, '127.0.0.1', async () => {
  log('server listening on http://127.0.0.1:' + CONFIG.port);
  setInterval(() => { watchdogTick().catch((err) => log('watchdog error:', err.message)); }, WATCHDOG_MS);
  try {
    const b = await startFresh();
    log('ready: ' + (b.loaded ? 'page loaded' : 'page NOT loaded')
      + ', ' + (b.pages ? b.pages.length : 0) + ' normal tab(s)'
      + ', loggedIn=' + b.loggedIn + ', tradingBot=' + (b.bot && b.bot.opened ? 'open' : 'closed')
      + ', pnl=' + (state.pnl && state.pnl.ok ? state.pnl.total + ' (' + state.pnl.count + ' bots)' : 'n/a'));
  } catch (err) {
    state.lastError = String(err.message || err);
    log('boot failed:', state.lastError);
  }
});
