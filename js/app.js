// INCOMING DELIVERIES CONTROL SYSTEM
// Developed & Owned By: Sayed Abdelghany - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Application shell: authentication, navigation, routing, live synchronisation.
import { getApi } from './api.js';
import { store, loadAll, loadProfile, startLiveUpdates, stopLiveUpdates, computeAlerts } from './store.js';
import { APP, esc, label, fmtDateTime } from './util.js';
import { $, $$, h, toast, modal, loading, field } from './ui.js';
import { startDomTranslation, isAr, setLang } from './i18n.js';

startDomTranslation();
// language switch (English / العربية) - shown on the login screen and in the top bar
const langBtn = (cls = 'btn btn-sm') => `<button type="button" class="${cls} lang-btn no-i18n" data-lang="${isAr ? 'en' : 'ar'}" title="${isAr ? 'English' : 'العربية'}">${isAr ? 'English' : 'العربية'}</button>`;
document.addEventListener('click', (e) => { const b = e.target.closest('[data-lang]'); if (b) setLang(b.dataset.lang); });

const CFG = window.APP_CONFIG || {};
const ALL = 'all', ADMIN = 'admin';
const NAV = [
  ['dashboard', 'Dashboard', '▦', ALL],
  ['deliveries', 'All Deliveries', '☰', ALL],
  ['new', 'Add New Delivery', '＋', ADMIN],
  ['receiving', 'Physical Receiving', '⇩', ALL],
  ['wms', 'WMS Registration', '⌨', ALL],
  '-',
  ['factories', 'Factories & Branches', '⌂', ADMIN],
  ['employees', 'Employees', '☺', ADMIN],
  ['discrepancies', 'Discrepancies', '⚠', ALL],
  ['supplier-performance', 'Supplier Performance', '↗', ADMIN],
  ['employee-performance', 'Employee Performance', '✓', ADMIN],
  ['reports', 'Reports & Analytics', '▤', ADMIN],
  ['alerts', 'Notification Center', '◔', ALL],
  ['activity', 'Activity Log', '⟲', ALL],
  '-',
  ['backup', 'Backup & Restore', '⛁', ADMIN],
  ['settings', 'Settings', '⚙', ALL],
  ['about', 'About the System', 'ⓘ', ALL],
];
const PAGES = {
  dashboard: () => import('./pages/dashboard.js'),
  deliveries: () => import('./pages/deliveries.js'),
  delivery: () => import('./pages/delivery.js'),
  new: () => import('./pages/delivery-form.js'),
  edit: () => import('./pages/delivery-form.js'),
  receiving: () => import('./pages/receiving.js'),
  wms: () => import('./pages/wms.js'),
  factories: () => import('./pages/factories.js'),
  factory: () => import('./pages/factories.js'),
  employees: () => import('./pages/employees.js'),
  employee: () => import('./pages/employees.js'),
  discrepancies: () => import('./pages/discrepancies.js'),
  'supplier-performance': () => import('./pages/performance.js'),
  'employee-performance': () => import('./pages/performance.js'),
  reports: () => import('./pages/reports.js'),
  alerts: () => import('./pages/alerts.js'),
  activity: () => import('./pages/activity.js'),
  backup: () => import('./pages/backup.js'),
  settings: () => import('./pages/settings.js'),
  about: () => import('./pages/about.js'),
};
const ADMIN_ONLY = new Set(['new', 'edit', 'factories', 'factory', 'employees', 'employee', 'supplier-performance', 'employee-performance', 'reports', 'backup']);

let current = { name: null, params: [], cleanup: null };

function parseRoute() {
  const parts = (location.hash.replace(/^#\/?/, '') || 'dashboard').split('/').map(decodeURIComponent);
  return { name: parts[0], params: parts.slice(1) };
}
export function go(path) { location.hash = '#/' + path; }
window.__go = go;

// ---------------------------------------------------------------- boot
async function boot() {
  let api;
  try { api = getApi(); } catch (e) { return renderSetupNeeded(e.message); }
  api.onAuth(async (event, user) => {
    if (event === 'PASSWORD_RECOVERY') return askNewPassword();
    if (event === 'SIGNED_OUT') { stopLiveUpdates(); renderLogin(); }
  });
  try {
    const user = await api.getUser();
    if (!user) return renderLogin();
    await enter(user);
  } catch (e) {
    console.error(e);
    renderFatal(e.message);
  }
}

async function enter(user) {
  const app = $('#app');
  loading(app, 'Connecting to the database…');
  const profile = await loadProfile(user);
  if (!profile || profile.status !== 'active') return renderWaiting(profile, user);
  await loadAll();
  renderShell();
  startLiveUpdates(setSync);
  if (!enter.bound) { store.on(onStoreChange); window.addEventListener('hashchange', () => route()); enter.bound = true; }
  route();
}

function renderSetupNeeded(msg) {
  $('#app').innerHTML = `<div class="login-form"><div class="panel login-card" style="width:min(560px,100%)">
    <h1 style="font-size:18px">${esc(APP.name)}</h1><p class="notice bad">${esc(msg)}</p>
    <p class="small muted">Developed &amp; Owned By ${esc(APP.owner)} · ${esc(APP.copyright)}</p></div></div>`;
}
function renderFatal(msg) {
  $('#app').innerHTML = `<div class="login-form"><div class="panel login-card"><h2>Cannot start the application</h2>
    <p class="notice bad">${esc(msg)}</p><button class="btn btn-primary" onclick="location.reload()">Try again</button>
    <p class="small muted" style="margin-top:14px">${esc(APP.copyright)}</p></div></div>`;
}

// ---------------------------------------------------------------- login
function envBanner() {
  if (CFG.mode === 'test') return '<div class="test-banner">TEST MODE — local test database with sample data. Not real operational data.</div>';
  if (CFG.environmentLabel) return `<div class="test-banner">${esc(CFG.environmentLabel)}</div>`;
  return '';
}

function renderLogin(mode = 'signin') {
  stopLiveUpdates();
  const app = $('#app');
  app.innerHTML = `${envBanner()}<div class="login-wrap">
    <section class="login-art">
      <div><div class="owner-line">Warehouse Receiving &amp; Delivery Management</div>
        <h1>${esc(APP.name)}</h1>
        <ul><li>Planned deliveries &amp; notifications</li><li>Physical receiving — partial &amp; full</li>
        <li>WMS / ERP registration — tracked separately</li><li>Discrepancies, performance &amp; reports</li></ul></div>
      <div class="owner-line">Developed &amp; Owned By: <b>${esc(APP.owner)}</b><br>${esc(APP.copyright)}<br>Version ${esc(APP.version)}</div>
    </section>
    <section class="login-form"><form class="login-card" novalidate>
      <div style="display:flex;justify-content:flex-end;margin-bottom:8px">${langBtn()}</div>
      <h2>${mode === 'signup' ? 'Request an account' : mode === 'reset' ? 'Reset password' : 'Sign in'}</h2>
      <div class="form-slot"></div>
      ${mode === 'signup' ? field('name', 'Full name', '<input name="name" autocomplete="name" required>', { req: true }) : ''}
      ${field('email', 'E-mail', '<input name="email" type="email" autocomplete="username" required>', { req: true })}
      ${mode !== 'reset' ? field('password', 'Password', `<input name="password" type="password" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" required minlength="6">`, { req: true, hint: mode === 'signup' ? 'At least 8 characters recommended.' : '' }) : ''}
      <button class="btn btn-primary" style="width:100%;justify-content:center;margin-top:4px">${mode === 'signup' ? 'Create account' : mode === 'reset' ? 'Send reset link' : 'Sign in'}</button>
      <p class="small" style="margin-top:14px;display:flex;justify-content:space-between;gap:8px">
        ${mode === 'signin' ? '<a href="#" data-m="signup">Request an account</a><a href="#" data-m="reset">Forgot password?</a>' : '<a href="#" data-m="signin">← Back to sign in</a>'}
      </p>
      ${mode === 'signup' ? '<p class="small muted">New accounts must be approved by an administrator before they can be used.</p>' : ''}
      ${CFG.mode === 'test' && mode === 'signin' ? `<div class="notice info small">Test logins: <b>admin@test.local</b> or <b>employee@test.local</b>, password <b>test1234</b>
        <div style="margin-top:6px;display:flex;gap:6px"><button type="button" class="btn btn-sm" data-quick="admin@test.local">Admin</button><button type="button" class="btn btn-sm" data-quick="employee@test.local">Employee</button></div></div>` : ''}
    </form></section></div>`;
  const form = $('form', app);
  $$('[data-m]', app).forEach((a) => (a.onclick = (e) => { e.preventDefault(); renderLogin(a.dataset.m); }));
  $$('[data-quick]', app).forEach((b) => (b.onclick = () => { form.email.value = b.dataset.quick; form.password.value = 'test1234'; form.requestSubmit(); }));
  form.onsubmit = async (e) => {
    e.preventDefault();
    const slot = $('.form-slot', form); slot.innerHTML = '';
    const btn = $('button.btn-primary', form); btn.disabled = true;
    const email = form.email.value.trim();
    try {
      if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error('Enter a valid e-mail address.');
      const api = getApi();
      if (mode === 'reset') {
        await api.resetPassword(email);
        slot.innerHTML = '<div class="notice info">If this e-mail has an account, a reset link has been sent.</div>';
      } else if (mode === 'signup') {
        if (form.name.value.trim().length < 2) throw new Error('Enter your full name.');
        if (form.password.value.length < 6) throw new Error('Password must be at least 6 characters.');
        await api.signUp(email, form.password.value, form.name.value.trim());
        slot.innerHTML = '<div class="notice info">Account created. Confirm your e-mail if asked, then ask an administrator to activate your account.</div>';
      } else {
        const user = await api.signIn(email, form.password.value);
        // enter() replaces the login form, so a loading error must be shown on its own screen
        try { await enter(user); } catch (e2) { console.error(e2); renderFatal(e2.message); }
        return;
      }
    } catch (err) { slot.innerHTML = `<div class="form-error">${esc(err.message)}</div>`; }
    btn.disabled = false;
  };
}

function renderWaiting(profile, user) {
  const st = profile ? profile.status : 'pending';
  $('#app').innerHTML = `${envBanner()}<div class="login-form"><div class="panel login-card" style="width:min(480px,100%)">
    <h2>${st === 'disabled' ? 'Account disabled' : 'Waiting for approval'}</h2>
    <p>${st === 'disabled' ? 'Your account has been disabled by an administrator.' : `Your account (<b>${esc(user.email)}</b>) was created but must be activated by an administrator before you can use the system.`}</p>
    <div style="display:flex;gap:8px"><button class="btn btn-primary" id="w-retry">Check again</button><button class="btn" id="w-out">Sign out</button></div>
    <p class="small muted" style="margin-top:16px">${esc(APP.name)} · ${esc(APP.copyright)}</p></div></div>`;
  $('#w-retry').onclick = () => enter(user).catch((e) => toast(e.message, 'error'));
  $('#w-out').onclick = () => getApi().signOut().then(() => renderLogin());
}

function askNewPassword() {
  modal({
    title: 'Set a new password',
    body: field('pw', 'New password', '<input name="pw" type="password" minlength="8" autocomplete="new-password">', { req: true, hint: 'At least 8 characters.' }),
    actions: [{ label: 'Cancel' }, {
      label: 'Save password', kind: 'btn-primary',
      onClick: async (b) => { const pw = $('[name=pw]', b).value; if (pw.length < 8) throw new Error('Use at least 8 characters.'); await getApi().updatePassword(pw); toast('Password updated.'); },
    }],
  });
}

// ---------------------------------------------------------------- shell
function renderShell() {
  const p = store.profile;
  const navHtml = NAV.filter((n) => n === '-' || n[3] === ALL || store.isAdmin)
    .map((n) => (n === '-' ? '<div class="sep"></div>' : `<a href="#/${n[0]}" data-nav="${n[0]}"><span class="ico">${n[2]}</span>${esc(n[1])}</a>`)).join('');
  $('#app').innerHTML = `${envBanner()}<div class="shell">
    <aside class="side" id="side"><div class="brand"><b>INCOMING DELIVERIES<br>CONTROL SYSTEM</b><small>${esc(store.settings.warehouse_name || 'Warehouse')}</small></div>
      <nav class="nav" aria-label="Main navigation">${navHtml}</nav>
      <div class="side-foot">Developed &amp; Owned By<br><b style="color:#e2e8f0">${esc(APP.owner)}</b><br>v${esc(APP.version)}</div></aside>
    <div class="main">
      <header class="top no-print">
        <button class="icon-btn menu-btn" id="menu-btn" aria-label="Open menu">☰</button>
        <span class="sync" id="sync" title="Live synchronisation with the cloud database"><span class="dot"></span><span class="txt">Live</span></span>
        <span class="spacer"></span>
        <a class="icon-btn bell" href="#/alerts" title="Notification Center" aria-label="Notification Center">🔔<span class="count" id="bell-count" hidden></span></a>
        <button class="icon-btn" id="refresh-btn" title="Reload data from the database" aria-label="Reload">⟳</button>
        ${langBtn()}
        <div class="user-chip"><span dir="auto">${esc(p.full_name || p.email)}</span><small>${esc(label('role', p.role))}</small></div>
        <button class="btn btn-sm" id="logout-btn">Sign out</button>
      </header>
      <main class="content" id="page"></main>
      <footer class="app-footer"><span><b>${esc(APP.name)}</b> · v${esc(APP.version)}</span><span>Developed &amp; Owned By: ${esc(APP.owner)}</span><span>${esc(APP.copyright)}</span></footer>
    </div></div>`;
  $('#logout-btn').onclick = async () => { stopLiveUpdates(); await getApi().signOut(); renderLogin(); };
  $('#refresh-btn').onclick = async () => { try { await loadAll(); toast('Data reloaded from the database.'); } catch (e) { toast(e.message, 'error'); } };
  $('#menu-btn').onclick = () => $('#side').classList.toggle('open');
  $('#side').addEventListener('click', (e) => { if (e.target.closest('a')) $('#side').classList.remove('open'); });
  updateBell();
}

function setSync(status, err) {
  const s = $('#sync'); if (!s) return;
  s.innerHTML = status === 'ok' ? `<span class="dot"></span><span class="txt">Live · ${fmtDateTime(new Date().toISOString()).slice(-5)}</span>` : '<span class="dot err"></span><span class="txt">Offline - retrying</span>';
  if (err) console.warn(err);
}

function updateBell() {
  const c = $('#bell-count'); if (!c) return;
  const n = new Set(computeAlerts().filter((a) => a.severity >= 2).map((a) => a.delivery.id)).size;
  c.hidden = !n; c.textContent = n > 99 ? '99+' : n;
}

function onStoreChange() {
  updateBell();
  setSync('ok');
  // live refresh of the current page, unless the user is busy in a dialog or typing in a form
  if ($('.modal-back')) return;
  const a = document.activeElement;
  if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName) && a.closest('form,.filters,.no-live')) return;
  if (current.name && !['new', 'edit', 'settings', 'backup'].includes(current.name)) route(true);
}

async function route(isRefresh = false) {
  const { name, params } = parseRoute();
  const page = $('#page'); if (!page) return;
  $$('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === name || (name === 'delivery' && a.dataset.nav === 'deliveries')
    || (name === 'factory' && a.dataset.nav === 'factories') || (name === 'employee' && a.dataset.nav === 'employees') || (name === 'edit' && a.dataset.nav === 'deliveries')));
  if (!PAGES[name]) { page.innerHTML = '<div class="panel"><h2>Page not found</h2><a href="#/dashboard">Go to Dashboard</a></div>'; return; }
  if (ADMIN_ONLY.has(name) && !store.isAdmin) { page.innerHTML = '<div class="panel"><h2>Access denied</h2><p>This page is available to administrators only.</p></div>'; return; }
  const scroll = isRefresh ? window.scrollY : 0;
  if (!isRefresh) { if (current.cleanup) try { current.cleanup(); } catch { /* ignore */ } loading(page); }
  try {
    const mod = await PAGES[name]();
    const routeNow = parseRoute();
    if (routeNow.name !== name || routeNow.params.join('/') !== params.join('/')) return; // navigated away meanwhile
    const cleanup = await mod.render(page, { name, params, refresh: isRefresh });
    current = { name, params, cleanup };
    if (!isRefresh) { document.title = `${$('h1', page)?.textContent || 'Dashboard'} · ${APP.name}`; window.scrollTo(0, 0); }
    else window.scrollTo(0, scroll);
  } catch (e) {
    console.error(e);
    page.innerHTML = `<div class="panel"><h2>Something went wrong</h2><p class="notice bad">${esc(e.message)}</p></div>`;
  }
}

// ---------------------------------------------------------------- PWA (app shell only; data always comes from the cloud)
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}

boot();
