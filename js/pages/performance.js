// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Supplier & Branch Performance  /  Employee Performance
import { store, facName, empName } from '../store.js';
import { LABELS, label, num, pct, todayISO, monthStart, monthEnd, addDays, fmtDate, sum, esc, monthLabel, groupBy } from '../util.js';
import { $, $$, field, input, select, pageHeader, dataTable, kpiCard } from '../ui.js';
import { barChart, lineChart, destroyCharts, chartImage } from '../charts.js';
import { supplierPerformance, supplierColumns, SUPPLIER_DEFS, employeePerformance, employeeColumns, employeeDaily } from '../metrics.js';

const S = { from: '', to: '', type: '', factory: '' };
const E = { from: '', to: '', emp: '' };

function presets(t) {
  return `<div class="field"><span>&nbsp;</span><div style="display:flex;gap:6px;flex-wrap:wrap">
    <button class="btn btn-sm" data-preset="today">Today</button><button class="btn btn-sm" data-preset="month">This month</button>
    <button class="btn btn-sm" data-preset="last">Last month</button><button class="btn btn-sm" data-preset="year">This year</button></div></div>`;
}
function applyPreset(F, p) {
  const t = todayISO();
  if (p === 'today') { F.from = t; F.to = t; } else if (p === 'month') { F.from = monthStart(t); F.to = monthEnd(t); }
  else if (p === 'last') { const l = addDays(monthStart(t), -1); F.from = monthStart(l); F.to = l; } else { F.from = t.slice(0, 4) + '-01-01'; F.to = t.slice(0, 4) + '-12-31'; }
}

export async function render(host, { name }) {
  destroyCharts();
  return name === 'supplier-performance' ? supplier(host) : employee(host);
}

function supplier(host) {
  const t = todayISO();
  if (!S.from) { S.from = t.slice(0, 4) + '-01-01'; S.to = t; }
  const rows = supplierPerformance(S);
  const tot = { on: sum(rows, 'on_time'), late: sum(rows, 'late') };
  host.innerHTML = `${pageHeader('Supplier & Branch Performance', 'Delivery reliability measured against the ORIGINAL expected date (the supplier’s original commitment).')}
    <div class="panel no-print"><div class="filters">
      ${field('from', 'Original expected from', input('from', S.from, 'type="date"'))}${field('to', 'to', input('to', S.to, 'type="date"'))}
      ${field('type', 'Delivery type', select('type', Object.entries(LABELS.delivery_type), S.type, '', 'All'))}
      ${field('factory', 'Factory / Branch', select('factory', store.factories.map((f) => [f.id, f.name]), S.factory, '', 'All'))}
      ${presets(t)}</div></div>
    <div class="kpis">
      ${kpiCard('Planned deliveries', num(sum(rows, 'planned')), { tone: 'accent' })}${kpiCard('Received deliveries', num(sum(rows, 'received')), { tone: 'good' })}
      ${kpiCard('On-time', num(tot.on), { tone: 'good' })}${kpiCard('Late', num(tot.late), { tone: 'bad' })}
      ${kpiCard('Overall reliability', tot.on + tot.late ? pct((tot.on * 100) / (tot.on + tot.late)) : '—', { tone: 'info' })}
      ${kpiCard('Expected cartons', num(sum(rows, 'expected_cartons')))}${kpiCard('Received cartons', num(sum(rows, 'received_cartons')))}
      ${kpiCard('Discrepancies', num(sum(rows, 'discrepancies')), { tone: 'warn' })}
    </div>
    <div class="panel"><div id="tbl"></div><details class="small muted" style="margin-top:8px"><summary>How these figures are calculated</summary><ul>${SUPPLIER_DEFS.map((d) => `<li>${esc(d)}</li>`).join('')}</ul></details></div>
    <div class="grid g2">
      <div class="panel"><h2>Reliability % by factory / branch</h2><div class="chart-box"><canvas id="c1"></canvas></div></div>
      <div class="panel"><h2>On-time vs late deliveries</h2><div class="chart-box"><canvas id="c2"></canvas></div></div>
    </div>`;
  const top = rows.slice(0, 12);
  barChart($('#c1', host), top.map((r) => r.factory), [{ label: 'Reliability %', data: top.map((r) => r.reliability ?? 0) }], { horizontal: true });
  barChart($('#c2', host), top.map((r) => r.factory), [{ label: 'On-time', data: top.map((r) => r.on_time) }, { label: 'Late', data: top.map((r) => r.late) }], { stacked: true, horizontal: true });
  const tbl = dataTable($('#tbl', host), {
    columns: supplierColumns(), rows, sort: { key: 'planned', dir: 'desc' }, onRowClick: (r) => (location.hash = `#/factory/${r.factory_id}`),
    report: () => ({
      title: 'Supplier & Branch Performance', fileName: 'supplier-performance', orientation: 'landscape',
      dateRange: `${fmtDate(S.from)} – ${fmtDate(S.to)} (original expected date)`,
      filters: [['Delivery type', S.type ? label('delivery_type', S.type) : 'All'], ['Factory / Branch', S.factory ? facName(S.factory) : 'All'], ['Excluded', 'Cancelled deliveries']],
      kpis: [['Planned', num(sum(rows, 'planned'))], ['On-time', num(tot.on)], ['Late', num(tot.late)], ['Reliability', tot.on + tot.late ? pct((tot.on * 100) / (tot.on + tot.late)) : '—']],
      images: $$('canvas', host).map((c) => ({ title: c.closest('.panel').querySelector('h2').textContent, dataUrl: chartImage(c) })),
      after: [{ title: 'Definitions', columns: [{ label: 'Definition' }], rows: SUPPLIER_DEFS.map((d) => [d]) }],
    }),
  });
  bindFilters(host, S, () => supplier(host));
}

function employee(host) {
  const t = todayISO();
  if (!E.from) { E.from = monthStart(t); E.to = monthEnd(t); }
  const rows = employeePerformance(E);
  const daily = employeeDaily(E);
  const monthly = [...groupBy(daily, (r) => r.date.slice(0, 7)).entries()].map(([m, ds]) => ({ month: m, receiving_txns: sum(ds, 'receiving_txns'), cartons_received: sum(ds, 'cartons_received'), wms_txns: sum(ds, 'wms_txns'), cartons_registered: sum(ds, 'cartons_registered') }));
  host.innerHTML = `${pageHeader('Employee Performance', 'Receiving and WMS registration activity per employee. Carton volume alone is not a complete performance assessment — consider delivery size, complexity, accuracy and assigned duties.')}
    <div class="panel no-print"><div class="filters">
      ${field('from', 'Transaction date from', input('from', E.from, 'type="date"'))}${field('to', 'to', input('to', E.to, 'type="date"'))}
      ${field('emp', 'Employee', select('emp', store.employees.map((e) => [e.id, e.name]), E.emp, '', 'All employees'))}
      ${presets(t)}</div></div>
    <div class="kpis">
      ${kpiCard('Receiving transactions', num(sum(rows, 'receiving_txns')), { tone: 'accent' })}${kpiCard('Cartons received', num(sum(rows, 'cartons_received')), { tone: 'good' })}
      ${kpiCard('WMS transactions', num(sum(rows, 'wms_txns')), { tone: 'accent' })}${kpiCard('Cartons registered', num(sum(rows, 'cartons_registered')), { tone: 'good' })}
      ${kpiCard('Employees active', num(rows.length))}
    </div>
    <div class="panel"><h2>By employee</h2><div id="tbl"></div></div>
    <div class="grid g2">
      <div class="panel"><h2>Daily activity (cartons)</h2><div class="chart-box"><canvas id="c1"></canvas></div></div>
      <div class="panel"><h2>Cartons by employee</h2><div class="chart-box"><canvas id="c2"></canvas></div></div>
    </div>
    <div class="grid g2"><div class="panel"><h2>Daily activity</h2><div id="daily"></div></div><div class="panel"><h2>Monthly activity</h2><div id="monthly"></div></div></div>`;
  lineChart($('#c1', host), daily.map((d) => fmtDate(d.date).slice(0, 6)), [{ label: 'Cartons received', data: daily.map((d) => d.cartons_received) }, { label: 'Cartons registered in WMS', data: daily.map((d) => d.cartons_registered) }]);
  const top = rows.slice(0, 12);
  barChart($('#c2', host), top.map((r) => r.employee), [{ label: 'Cartons received', data: top.map((r) => r.cartons_received) }, { label: 'Cartons registered', data: top.map((r) => r.cartons_registered) }], { horizontal: true });
  const actCols = (k, l, type) => [{ key: k, label: l, type }, { key: 'receiving_txns', label: 'Receiving Txns', type: 'num', total: true }, { key: 'cartons_received', label: 'Cartons Received', type: 'num', total: true },
    { key: 'wms_txns', label: 'WMS Txns', type: 'num', total: true }, { key: 'cartons_registered', label: 'Cartons Registered', type: 'num', total: true }];
  const meta = (title) => ({ title, fileName: 'employee-performance', dateRange: `${fmtDate(E.from)} – ${fmtDate(E.to)}`, filters: [['Employee', E.emp ? empName(E.emp) : 'All']],
    kpis: [['Receiving txns', num(sum(rows, 'receiving_txns'))], ['Cartons received', num(sum(rows, 'cartons_received'))], ['WMS txns', num(sum(rows, 'wms_txns'))], ['Cartons registered', num(sum(rows, 'cartons_registered'))]] });
  const daysTbl = dataTable($('#daily', host), { columns: actCols('date', 'Date', 'date'), rows: daily, search: false, pageSize: 31, sort: { key: 'date', dir: 'desc' } });
  const monTbl = dataTable($('#monthly', host), { columns: actCols('month', 'Month').map((c, i) => (i === 0 ? { ...c, value: (r) => monthLabel(r.month), sortValue: (r) => r.month } : c)), rows: monthly, search: false });
  dataTable($('#tbl', host), {
    columns: employeeColumns(), rows, sort: { key: 'cartons_received', dir: 'desc' }, onRowClick: (r) => (location.hash = `#/employee/${r.employee_id}`),
    report: () => ({ ...meta('Employee Performance'), images: $$('canvas', host).map((c) => ({ title: c.closest('.panel').querySelector('h2').textContent, dataUrl: chartImage(c) })),
      after: [daysTbl.toSection('Daily Activity'), monTbl.toSection('Monthly Activity'), { title: 'Note', columns: [{ label: 'Note' }], rows: [['Carton volume alone is not a complete performance assessment.']] }] }),
  });
  bindFilters(host, E, () => employee(host));
}

function bindFilters(host, F, rerender) {
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', () => {
    for (const k of Object.keys(F)) { const e = $(`[name=${k}]`, host); if (e) F[k] = e.value; }
    destroyCharts(); rerender();
  }));
  $$('[data-preset]', host).forEach((b) => (b.onclick = () => { applyPreset(F, b.dataset.preset); destroyCharts(); rerender(); }));
}
