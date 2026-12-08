// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store, computeAlerts, ALERT_KINDS, facName } from '../store.js';
import { APP, LABELS, esc, num, pct, label, badge, todayISO, monthStart, monthEnd, addDays, inRange, sum, groupBy, fmtDate, fmtTime, monthLabel, daysBetween } from '../util.js';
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

  host.innerHTML = `${pageHeader('Dashboard', `${store.settings.warehouse_name || ''} · Real-time operational overview · Developed & Owned By ${APP.owner}`, exportButtons())}
    <div class="panel no-print"><div class="filters">
      ${field('from', 'From (current expected date)', input('from', F.from, 'type="date"'))}
      ${field('to', 'To', input('to', F.to, 'type="date"'))}
      ${field('type', 'Delivery type', select('type', Object.entries(LABELS.delivery_type), F.type, '', 'All types'))}
      ${field('factory', 'Factory / Branch', select('factory', facOpts, F.factory, '', 'All factories / branches'))}
      <div class="field"><span>&nbsp;</span><div style="display:flex;gap:6px">
        <button class="btn btn-sm" data-preset="today">Today</button><button class="btn btn-sm" data-preset="week">7 days</button>
        <button class="btn btn-sm" data-preset="month">This month</button><button class="btn btn-sm" data-preset="year">This year</button></div></div>
    </div></div>
    <div class="kpis">${kpis.map(([l, v, tone, href]) => kpiCard(l, num(v), { tone, href })).join('')}</div>
    <div class="grid g2">
      <div class="panel"><div class="panel-head"><h2>Today's Receiving Schedule · ${fmtDate(t)}</h2></div><div id="today-tbl"></div></div>
      <div class="panel"><div class="panel-head"><h2>Action Required</h2><a href="#/alerts" class="small">Open Notification Center →</a></div><div id="actions"></div></div>
    </div>
    <div class="grid g2">
      <div class="panel"><h2>Deliveries by Type</h2><div class="chart-box"><canvas id="c-type" role="img" aria-label="Deliveries by type"></canvas></div></div>
      <div class="panel"><h2>Deliveries by Status</h2><div class="chart-box"><canvas id="c-status" role="img" aria-label="Deliveries by overall status"></canvas></div></div>
      <div class="panel"><h2>Expected vs. Actual Deliveries</h2><div class="chart-box"><canvas id="c-exp-act" role="img" aria-label="Expected vs actual deliveries"></canvas></div></div>
      <div class="panel"><h2>Expected vs. Physically Received Cartons</h2><div class="chart-box"><canvas id="c-cartons" role="img" aria-label="Expected vs received cartons"></canvas></div></div>
      <div class="panel"><h2>Physical Receiving vs. WMS Registration (cartons)</h2><div class="chart-box"><canvas id="c-phys-wms" role="img" aria-label="Physical receiving vs WMS registration"></canvas></div></div>
      <div class="panel"><h2>Monthly Receiving Performance (last 12 months)</h2><div class="chart-box"><canvas id="c-monthly" role="img" aria-label="Monthly receiving performance"></canvas></div></div>
      <div class="panel"><h2>Supplier On-Time Performance (% on original date)</h2><div class="chart-box"><canvas id="c-supplier" role="img" aria-label="Supplier on-time performance"></canvas></div></div>
      <div class="panel"><h2>Employee Receiving Performance (cartons)</h2><div class="chart-box"><canvas id="c-emp" role="img" aria-label="Employee receiving performance"></canvas></div></div>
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
  const stTone = { completed: STATUS.good, delayed: STATUS.critical, under_review: STATUS.serious, cancelled: STATUS.neutral, due_today: SERIES[0], planned: '#94a3b8' };
  barChart($('#c-status', host), stKeys.map((k) => LABELS.overall_status[k]), [{ label: 'Deliveries', data: stKeys.map((k) => rows.filter((d) => d.overall_status === k).length) }], { horizontal: true });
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
