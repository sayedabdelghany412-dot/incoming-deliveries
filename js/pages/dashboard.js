// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store, computeAlerts, ALERT_KINDS, facName } from '../store.js';
import { APP, LABELS, esc, num, pct, label, badge, todayISO, monthStart, monthEnd, addDays, inRange, sum, groupBy, fmtDate, fmtTime, fmtDateTime, monthLabel, daysBetween } from '../util.js';

// colour of the dot in "Recent Activities"
const actTone = (a) => (/void|cancel|reject|disabled/.test(a) ? 'bad' : /signup|pending|resched|discrep/.test(a) ? 'warn' : /approv|receiv|wms|complete|created/.test(a) ? 'good' : 'info');
import { $, $$, field, select, input, kpiCard, pageHeader, dataTable, exportButtons, bindExport } from '../ui.js';
import { barChart, lineChart, doughnutChart, destroyCharts, chartImage, SERIES, STATUS } from '../charts.js';
import { empName } from '../store.js';

const F = { from: null, to: null, type: '', factory: '' };

export function filterDeliveries(f = F) {
  return store.overview.filter((d) => inRange(d.current_expected_date, f.from, f.to) && (!f.type || d.delivery_type === f.type) && (!f.factory || d.factory_id === f.factory));
}

export function kpiSet(rows) {
  const act = rows.filter((d) => !d.is_cancelled);
  const today = todayISO();
  return [
    ['Total Planned Deliveries', act.length, 'accent', '#/deliveries'],
    ['Expected Deliveries Today', store.overview.filter((d) => !d.is_cancelled && d.current_expected_date === today).length, 'info', '#/deliveries/today'],
    ['Deliveries Received', act.filter((d) => d.received_cartons > 0).length, 'good'],
    ['Not Yet Received', act.filter((d) => d.received_cartons === 0).length, ''],
    ['Fully Received', act.filter((d) => d.physical_status === 'fully_received').length, 'good'],
    ['Partially Received', act.filter((d) => d.physical_status === 'partially_received').length, 'warn'],
    ['Delayed Deliveries', act.filter((d) => d.is_overdue).length, 'bad', '#/deliveries/overdue'],
    ['Not Notified', act.filter((d) => d.notification_status === 'not_notified').length, 'bad'],
    ['Not Registered in WMS', act.filter((d) => d.received_cartons > 0 && d.registered_cartons === 0).length, 'warn'],
    ['Partially Registered in WMS', act.filter((d) => d.wms_status === 'partially_registered').length, 'warn'],
    ['Completed Deliveries', act.filter((d) => d.overall_status === 'completed').length, 'good'],
    ['Total Expected Cartons', sum(act, 'expected_cartons'), 'accent'],
    ['Physically Received Cartons', sum(act, 'received_cartons'), 'good'],
    ['WMS Registered Cartons', sum(act, 'registered_cartons'), 'good'],
    ['Pending WMS Registration Cartons', sum(act, 'pending_wms_cartons'), 'warn', '#/wms'],
  ];
}

function periods(from, to) {
  const days = daysBetween(from, to);
  return days <= 31 ? { by: 'day', key: (iso) => iso.slice(0, 10), fmt: (k) => fmtDate(k).slice(0, 6) } : { by: 'month', key: (iso) => iso.slice(0, 7), fmt: monthLabel };
}
function periodKeys(from, to, p) {
  const out = []; let d = from;
  while (d <= to && out.length < 400) { const k = p.key(d); if (!out.includes(k)) out.push(k); d = addDays(d, 1); }
  return out;
}

export async function render(host) {
  const t = todayISO();
  if (!F.from) { F.from = monthStart(t); F.to = monthEnd(t); }
  destroyCharts();
  const rows = filterDeliveries();
  const act = rows.filter((d) => !d.is_cancelled);
  const kpis = kpiSet(rows);
  const facOpts = store.factories.map((f) => [f.id, f.name]);

  // ---- headline figures (all computed from the live database rows above - nothing is estimated)
  const today = store.overview.filter((d) => !d.is_cancelled && d.current_expected_date === t);
  const completed = act.filter((d) => d.overall_status === 'completed').length;
  const open = act.length - completed;
  const delayed = act.filter((d) => d.is_overdue).length;
  const txScope = (x, k) => { const d = store.byId.get(x.delivery_id); return !x.is_voided && inRange(x[k], F.from, F.to) && d && !d.is_cancelled && (!F.type || d.delivery_type === F.type) && (!F.factory || d.factory_id === F.factory); };
  const txCount = store.receiving.filter((x) => txScope(x, 'arrival_date')).length + store.wms.filter((x) => txScope(x, 'registration_date')).length;
  const expC = sum(act, 'expected_cartons'), rcvC = sum(act, 'received_cartons'), regC = sum(act, 'registered_cartons'), penC = sum(act, 'pending_wms_cartons');
  const pctOf = (a, b) => (b ? Math.round((a * 1000) / b) / 10 : 0);
  const big = (lab, val, { tone = '', sub = '', href = '' } = {}) => `<${href ? 'a' : 'div'} class="stat stat-${tone || 'plain'}" ${href ? `href="${href}"` : ''}>
      <span class="stat-label">${esc(lab)}</span><span class="stat-value">${esc(val)}</span>${sub ? `<span class="stat-sub">${esc(sub)}</span>` : ''}</${href ? 'a' : 'div'}>`;
  const bar = (lab, a, b, tone) => `<div class="meter"><div class="meter-top"><span>${esc(lab)}</span><b>${num(a)} / ${num(b)} · ${pctOf(a, b)}%</b></div>
      <div class="meter-track" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pctOf(a, b)}"><i class="meter-${tone}" style="width:${Math.min(100, pctOf(a, b))}%"></i></div></div>`;
  const pendingUsers = store.pendingUsers;
  const sec = (id, title, sub, body, extra = '') => `<section class="dash-sec" id="${id}" aria-labelledby="${id}-h"><div class="sec-head"><div><h2 class="sec-title" id="${id}-h">${esc(title)}</h2>${sub ? `<p class="muted small">${esc(sub)}</p>` : ''}</div>${extra}</div>${body}</section>`;

  const ltr = (s) => `⁦${s}⁩`; // keeps "14-Dec-2026" readable inside Arabic text
  host.innerHTML = `${pageHeader('Dashboard', `${store.settings.warehouse_name || ''} · ${ltr(fmtDate(t))}`, exportButtons())}
    <div class="panel filter-bar no-print"><div class="filters">
      <div class="seg" role="group" aria-label="Period">
        <button class="btn btn-sm" data-preset="today">Today</button><button class="btn btn-sm" data-preset="week">7 days</button>
        <button class="btn btn-sm" data-preset="month">This month</button><button class="btn btn-sm" data-preset="year">This year</button></div>
      ${field('from', 'From (current expected date)', input('from', F.from, 'type="date"'))}
      ${field('to', 'To', input('to', F.to, 'type="date"'))}
      ${field('type', 'Delivery type', select('type', Object.entries(LABELS.delivery_type), F.type, '', 'All types'))}
      ${field('factory', 'Factory / Branch', select('factory', facOpts, F.factory, '', 'All factories / branches'))}
    </div></div>

    <nav class="quick no-print" aria-label="Quick entry">
      ${store.isAdmin ? '<a class="quick-btn q-accent" href="#/new"><b>＋</b><span>Add New Delivery</span></a>' : ''}
      <a class="quick-btn q-good" href="#/receiving"><b>⇩</b><span>Record Physical Receiving</span></a>
      <a class="quick-btn q-info" href="#/wms"><b>⌨</b><span>Register in WMS</span></a>
      <a class="quick-btn q-bad" href="#/discrepancies"><b>⚠</b><span>Record Discrepancy</span></a>
      <a class="quick-btn" href="#/deliveries"><b>☰</b><span>All Deliveries</span></a>
    </nav>

    ${sec('overview', 'Overview', ltr(`${fmtDate(F.from)} – ${fmtDate(F.to)}`), `
      <div class="stats stats-cartons">
        ${big('Total Expected Cartons', num(expC), { tone: 'accent', href: '#/deliveries' })}
        ${big('Physically Received Cartons', num(rcvC), { tone: 'good', sub: `${pctOf(rcvC, expC)}% of expected`, href: '#/receiving' })}
        ${big('WMS Registered Cartons', num(regC), { tone: 'info', sub: `${pctOf(regC, rcvC)}% of received`, href: '#/wms' })}
        ${big('Pending WMS Registration Cartons', num(penC), { tone: penC ? 'warn' : 'plain', sub: 'Received, not yet in WMS', href: '#/wms' })}
      </div>
      <div class="stats">
        ${big('Total Planned Deliveries', num(act.length), { tone: 'accent', sub: `${num(today.length)} expected today`, href: '#/deliveries' })}
        ${big('Completed Operations', num(completed), { tone: 'good', sub: `${pctOf(completed, act.length)}% of planned` })}
        ${big('Pending Operations', num(open), { tone: open ? 'warn' : 'plain', sub: 'Not completed yet' })}
        ${big('Delayed Deliveries', num(delayed), { tone: delayed ? 'bad' : 'plain', sub: 'Past the expected date', href: '#/deliveries/overdue' })}
        ${big('Total Transactions', num(txCount), { tone: 'info', sub: 'Receiving + WMS in this period' })}
        ${store.isAdmin ? big('Pending Approvals', num(pendingUsers.length), { tone: pendingUsers.length ? 'warn' : 'plain', sub: 'Account requests', href: '#/users' })
          : big('Pending WMS Registration Cartons', num(penC), { tone: penC ? 'warn' : 'plain', href: '#/wms' })}
      </div>
      <div class="panel meters">
        ${bar('Physically Received Cartons', rcvC, expC, 'good')}
        ${bar('WMS Registered Cartons', regC, rcvC, 'info')}
        <div class="meter-facts small">
          <span><b>${num(act.filter((d) => d.physical_status === 'partially_received').length)}</b> Partially Received</span>
          <span><b>${num(act.filter((d) => d.notification_status === 'not_notified').length)}</b> Not Notified</span>
          <span><b>${num(penC)}</b> Pending WMS Registration Cartons</span>
          <span><b>${num(act.filter((d) => d.wms_status === 'partially_registered').length)}</b> Partially Registered in WMS</span>
        </div>
      </div>
      <details class="panel all-kpis" open><summary><b>All indicators</b> <span class="muted small">(${kpis.length})</span></summary>
        <div class="kpis" style="margin:12px 0 0">${kpis.map(([l, v, tone, href]) => kpiCard(l, num(v), { tone, href })).join('')}</div></details>`)}

    ${sec('pending-actions', 'Pending Actions', 'What needs attention now', `
      ${store.isAdmin && pendingUsers.length ? `<div class="panel callout warn"><div class="panel-head"><h2>Pending User Approvals (${pendingUsers.length})</h2><a class="btn btn-sm btn-primary" href="#/users">Review requests</a></div>
        <ul class="plain-list">${pendingUsers.slice(0, 5).map((u) => `<li><b dir="auto">${esc(u.full_name || u.email)}</b> <span class="muted small" dir="ltr">${esc(u.email)}</span> <span class="small muted">· ${esc(fmtDateTime(u.created_at))}</span></li>`).join('')}</ul></div>` : ''}
      <div class="grid g2">
        <div class="panel"><div class="panel-head"><h2>Action Required</h2><a href="#/alerts" class="small">Open Notification Center →</a></div><div id="actions"></div></div>
        <div class="panel"><div class="panel-head"><h2>Today's Receiving Schedule · ${fmtDate(t)}</h2></div><div id="today-tbl"></div></div>
      </div>`)}

    ${sec('analytics', 'Performance & Analytics', 'Charts use the same filters as above', `
      <div class="grid g2">
        <div class="panel"><h2>Expected vs. Actual Deliveries</h2><div class="chart-box"><canvas id="c-exp-act" role="img" aria-label="Expected vs actual deliveries"></canvas></div></div>
        <div class="panel"><h2>Physical Receiving vs. WMS Registration (cartons)</h2><div class="chart-box"><canvas id="c-phys-wms" role="img" aria-label="Physical receiving vs WMS registration"></canvas></div></div>
        <div class="panel"><h2>Deliveries by Status</h2><div class="chart-box"><canvas id="c-status" role="img" aria-label="Deliveries by overall status"></canvas></div></div>
        <div class="panel"><h2>Deliveries by Type</h2><div class="chart-box"><canvas id="c-type" role="img" aria-label="Deliveries by type"></canvas></div></div>
        <div class="panel"><h2>Expected vs. Physically Received Cartons</h2><div class="chart-box"><canvas id="c-cartons" role="img" aria-label="Expected vs received cartons"></canvas></div></div>
        <div class="panel"><h2>Monthly Receiving Performance (last 12 months)</h2><div class="chart-box"><canvas id="c-monthly" role="img" aria-label="Monthly receiving performance"></canvas></div></div>
        <div class="panel"><h2>Supplier On-Time Performance (% on original date)</h2><div class="chart-box"><canvas id="c-supplier" role="img" aria-label="Supplier on-time performance"></canvas></div></div>
        <div class="panel"><h2>Employee Receiving Performance (cartons)</h2><div class="chart-box"><canvas id="c-emp" role="img" aria-label="Employee receiving performance"></canvas></div></div>
      </div>`)}

    <div class="grid ${store.isAdmin ? 'g2' : ''}">
      ${sec('recent', 'Recent Activities', store.isAdmin ? 'Latest changes by all users' : 'Your latest actions', `<div class="panel">${store.recentActivity.length
        ? `<ul class="activity">${store.recentActivity.map((r) => `<li><span class="act-dot act-${actTone(r.action)}"></span><div><div class="small muted">${esc(fmtDateTime(r.occurred_at))} · <span dir="auto">${esc(r.user_name || 'System')}</span></div>
          <div dir="auto">${esc(r.details || r.action.replace(/_/g, ' '))}${r.delivery_id ? ` <a href="#/delivery/${r.delivery_id}" class="small">${esc(r.delivery_no || '')}</a>` : ''}</div></div></li>`).join('')}</ul>
          <p class="small" style="margin:8px 0 0"><a href="#/activity">Open Activity Log →</a></p>`
        : '<p class="muted">No activity recorded yet.</p>'}</div>`)}
      ${store.isAdmin ? sec('user-mgmt', 'User Management', 'Accounts that can sign in to the system', `<div class="panel">
        <div class="stats stats-sm">
          ${big('Total Users', num(store.users.length), { tone: 'accent', href: '#/users' })}
          ${big('Active Users', num(store.users.filter((u) => u.status === 'active').length), { tone: 'good', href: '#/users' })}
          ${big('Pending Approvals', num(pendingUsers.length), { tone: pendingUsers.length ? 'warn' : 'plain', href: '#/users' })}
          ${big('Rejected / Disabled', num(store.users.filter((u) => u.status === 'rejected' || u.status === 'disabled').length), { tone: 'plain', href: '#/users' })}
        </div><a class="btn btn-sm" href="#/users">Open User Management →</a></div>`) : ''}
    </div>`;

  // filters
  const apply = () => { F.from = $('[name=from]', host).value; F.to = $('[name=to]', host).value; F.type = $('[name=type]', host).value; F.factory = $('[name=factory]', host).value; if (F.from > F.to) [F.from, F.to] = [F.to, F.from]; render(host); };
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', apply));
  $$('[data-preset]', host).forEach((b) => (b.onclick = () => {
    const p = b.dataset.preset;
    if (p === 'today') { F.from = t; F.to = t; } else if (p === 'week') { F.from = addDays(t, -6); F.to = t; }
    else if (p === 'month') { F.from = monthStart(t); F.to = monthEnd(t); } else { F.from = t.slice(0, 4) + '-01-01'; F.to = t.slice(0, 4) + '-12-31'; }
    render(host);
  }));

  // today's schedule
  const todays = store.overview.filter((d) => !d.is_cancelled && d.current_expected_date === t && (!F.type || d.delivery_type === F.type) && (!F.factory || d.factory_id === F.factory));
  const todayCols = [
    { key: 'delivery_no', label: 'Delivery ID', render: (r) => `<a href="#/delivery/${r.id}"><b>${esc(r.delivery_no)}</b></a>` },
    { key: 'factory_name', label: 'Factory / Branch' },
    { key: 'delivery_type', label: 'Type', value: (r) => label('delivery_type', r.delivery_type) },
    { key: 'expected_time', label: 'Exp. Time', type: 'time' },
    { key: 'expected_cartons', label: 'Exp. Cartons', type: 'num', total: true },
    { key: 'notification_status', label: 'Notification', render: (r) => badge('notification_status', r.notification_status), exportValue: (r) => label('notification_status', r.notification_status) },
    { key: 'physical_status', label: 'Physical', render: (r) => badge('physical_status', r.physical_status), exportValue: (r) => label('physical_status', r.physical_status) },
    { key: 'wms_status', label: 'WMS', render: (r) => badge('wms_status', r.wms_status), exportValue: (r) => label('wms_status', r.wms_status) },
  ];
  const todayTbl = dataTable($('#today-tbl', host), { columns: todayCols, rows: todays, search: false, pageSize: 15, sort: { key: 'expected_time', dir: 'asc' }, onRowClick: (r) => (location.hash = `#/delivery/${r.id}`), empty: 'No deliveries expected today.' });

  // action required
  const alerts = computeAlerts().filter((a) => a.severity >= 1 && (!F.type || a.delivery.delivery_type === F.type) && (!F.factory || a.delivery.factory_id === F.factory));
  const counts = groupBy(alerts, (a) => a.kind);
  $('#actions', host).innerHTML = alerts.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px">${[...counts.entries()].map(([k, v]) => `<a class="badge tone-gray" href="#/alerts/${k}">${esc(ALERT_KINDS[k])}: ${v.length}</a>`).join('')}</div>
    <ul class="alert-list">${alerts.slice(0, 12).map((a) => `<li data-id="${a.delivery.id}"><span class="sev sev-${a.severity}"></span><div><b>${esc(a.delivery.delivery_no)}</b> · <span dir="auto">${esc(a.delivery.factory_name)}</span><br><span class="small">${esc(a.text)}</span></div></li>`).join('')}</ul>
    ${alerts.length > 12 ? `<p class="small"><a href="#/alerts">+ ${alerts.length - 12} more…</a></p>` : ''}` : '<p class="muted">Nothing requires action. 👍</p>';
  $$('#actions li', host).forEach((li) => (li.onclick = () => (location.hash = `#/delivery/${li.dataset.id}`)));

  // ---- charts
  const typeKeys = Object.keys(LABELS.delivery_type);
  doughnutChart($('#c-type', host), typeKeys.map((k) => LABELS.delivery_type[k]), typeKeys.map((k) => act.filter((d) => d.delivery_type === k).length));
  const stKeys = Object.keys(LABELS.overall_status);
  // each status keeps its own colour (same meaning as the status badges): done = green, waiting = amber, problem = red/orange, inactive = grey
  const stTone = { completed: STATUS.good, delayed: STATUS.critical, under_review: STATUS.serious, cancelled: STATUS.neutral, due_today: SERIES[0], planned: '#cbd5e1',
    arrived_pending: STATUS.warning, partially_received: STATUS.warning, received_wms_pending: STATUS.warning, partially_registered: STATUS.warning };
  barChart($('#c-status', host), stKeys.map((k) => LABELS.overall_status[k]), [{ label: 'Deliveries', data: stKeys.map((k) => rows.filter((d) => d.overall_status === k).length), color: stKeys.map((k) => stTone[k] || STATUS.neutral) }], { horizontal: true });
  const p = periods(F.from, F.to);
  const keys = periodKeys(F.from, F.to, p);
  const byExp = groupBy(act, (d) => p.key(d.current_expected_date));
  const arrived = store.overview.filter((d) => !d.is_cancelled && d.actual_arrival_date && inRange(d.actual_arrival_date, F.from, F.to) && (!F.type || d.delivery_type === F.type) && (!F.factory || d.factory_id === F.factory));
  const byArr = groupBy(arrived, (d) => p.key(d.actual_arrival_date));
  barChart($('#c-exp-act', host), keys.map(p.fmt), [
    { label: 'Expected deliveries', data: keys.map((k) => (byExp.get(k) || []).length) },
    { label: 'Actually arrived', data: keys.map((k) => (byArr.get(k) || []).length) }]);
  const inScope = (tx) => { const d = store.byId.get(tx.delivery_id); return d && !d.is_cancelled && (!F.type || d.delivery_type === F.type) && (!F.factory || d.factory_id === F.factory); };
  const rcvTx = store.receiving.filter((x) => !x.is_voided && inRange(x.arrival_date, F.from, F.to) && inScope(x));
  const wmsTx = store.wms.filter((x) => !x.is_voided && inRange(x.registration_date, F.from, F.to) && inScope(x));
  const rcvBy = groupBy(rcvTx, (x) => p.key(x.arrival_date)), wmsBy = groupBy(wmsTx, (x) => p.key(x.registration_date));
  barChart($('#c-cartons', host), keys.map(p.fmt), [
    { label: 'Expected cartons', data: keys.map((k) => sum(byExp.get(k) || [], 'expected_cartons')) },
    { label: 'Physically received cartons', data: keys.map((k) => sum(rcvBy.get(k) || [], 'cartons_received')) }]);
  barChart($('#c-phys-wms', host), keys.map(p.fmt), [
    { label: 'Physically received', data: keys.map((k) => sum(rcvBy.get(k) || [], 'cartons_received')) },
    { label: 'Registered in WMS', data: keys.map((k) => sum(wmsBy.get(k) || [], 'cartons_registered')) }]);
  // last 12 months receiving
  const months = []; let m = monthStart(t);
  for (let i = 0; i < 12; i++) { months.unshift(m.slice(0, 7)); m = monthStart(addDays(m, -1)); }
  const allRcv = groupBy(store.receiving.filter((x) => !x.is_voided && inScope(x)), (x) => x.arrival_date.slice(0, 7));
  const allWms = groupBy(store.wms.filter((x) => !x.is_voided && inScope(x)), (x) => x.registration_date.slice(0, 7));
  lineChart($('#c-monthly', host), months.map(monthLabel), [
    { label: 'Cartons physically received', data: months.map((k) => sum(allRcv.get(k) || [], 'cartons_received')) },
    { label: 'Cartons registered in WMS', data: months.map((k) => sum(allWms.get(k) || [], 'cartons_registered')) }]);
  // supplier on-time
  const arrivedInRange = act.filter((d) => d.actual_arrival_date);
  const bySup = [...groupBy(arrivedInRange, (d) => d.factory_id).entries()].map(([id, ds]) => [facName(id), Math.round(ds.filter((d) => d.on_time_vs_original).length * 1000 / ds.length) / 10])
    .sort((a, b) => b[1] - a[1]).slice(0, 10);
  barChart($('#c-supplier', host), bySup.map((x) => x[0]), [{ label: 'On-time %', data: bySup.map((x) => x[1]) }], { horizontal: true });
  const byEmp = [...groupBy(rcvTx, (x) => x.received_by).entries()].map(([id, xs]) => [empName(id), sum(xs, 'cartons_received')]).sort((a, b) => b[1] - a[1]).slice(0, 10);
  const byEmpW = new Map([...groupBy(wmsTx, (x) => x.registered_by).entries()].map(([id, xs]) => [empName(id), sum(xs, 'cartons_registered')]));
  const empNames = [...new Set([...byEmp.map((x) => x[0]), ...[...byEmpW.keys()]])].slice(0, 10);
  barChart($('#c-emp', host), empNames, [
    { label: 'Cartons received', data: empNames.map((n) => (byEmp.find((x) => x[0] === n) || [0, 0])[1]) },
    { label: 'Cartons registered in WMS', data: empNames.map((n) => byEmpW.get(n) || 0) }], { horizontal: true });

  // ---- export (KPIs + charts + tables, respects the filters)
  bindExport(host.querySelector('.page-actions'), () => ({
    title: 'Dashboard Report', fileName: 'dashboard', orientation: 'landscape',
    dateRange: `${fmtDate(F.from)} – ${fmtDate(F.to)} (current expected date)`,
    filters: [['Delivery type', F.type ? label('delivery_type', F.type) : 'All'], ['Factory / Branch', F.factory ? facName(F.factory) : 'All']],
    kpis: kpis.map(([l, v]) => [l, num(v)]),
    images: $$('canvas', host).map((c) => ({ title: c.closest('.panel').querySelector('h2').textContent, dataUrl: chartImage(c) })).filter((i) => i.dataUrl),
    sections: [
      todayTbl.toSection(`Today's Receiving Schedule (${fmtDate(t)})`),
      { title: 'Action Required', columns: [{ label: 'Delivery ID' }, { label: 'Factory / Branch' }, { label: 'Category' }, { label: 'Details' }, { label: 'Current Expected', type: 'date' }],
        rows: alerts.map((a) => [a.delivery.delivery_no, a.delivery.factory_name, ALERT_KINDS[a.kind], a.text, a.delivery.current_expected_date]) },
      { title: 'Deliveries by Status', columns: [{ label: 'Overall Status' }, { label: 'Deliveries', type: 'num' }, { label: 'Expected Cartons', type: 'num' }, { label: 'Received Cartons', type: 'num' }, { label: 'Registered Cartons', type: 'num' }],
        rows: stKeys.map((k) => { const r = rows.filter((d) => d.overall_status === k); return [LABELS.overall_status[k], r.length, sum(r, 'expected_cartons'), sum(r, 'received_cartons'), sum(r, 'registered_cartons')]; }) },
    ],
  }));
}
