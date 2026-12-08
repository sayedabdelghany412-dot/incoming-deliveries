// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Reports & Analytics - Daily / Monthly / Custom. Every figure comes from saved database records.
import { store, facName, empName } from '../store.js';
import { LABELS, label, num, pct, sum, todayISO, monthStart, monthEnd, inRange, fmtDate, monthLabel } from '../util.js';
import { $, $$, field, input, select, pageHeader, dataTable, kpiCard, exportButtons, bindExport } from '../ui.js';
import { deliveryColumns, deliveryRowClass, receivingColumns, wmsColumns, discrepancyColumns } from '../columns.js';
import { supplierPerformance, supplierColumns, employeePerformance, employeeColumns } from '../metrics.js';

let tab = 'daily';
const D = { day: '' }, M = { month: '' }, C = { from: '', to: '', factory: '', type: '', status: '', emp: '' };

export async function render(host) {
  const t = todayISO();
  if (!D.day) D.day = t;
  if (!M.month) M.month = t.slice(0, 7);
  if (!C.from) { C.from = monthStart(t); C.to = t; }
  host.innerHTML = `${pageHeader('Reports & Analytics', 'Daily, monthly and custom reports. Use the export bar of the report for one combined PDF / Excel / Print, or the bar above any single table.', exportButtons())}
    <div class="tabs no-print" role="tablist">${[['daily', 'Daily Report'], ['monthly', 'Monthly Report'], ['custom', 'Custom Report']].map(([k, l]) => `<button data-tab="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}</div>
    <div id="rep"></div>`;
  $$('[data-tab]', host).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; render(host); }));
  const rep = $('#rep', host);
  const build = tab === 'daily' ? daily(rep) : tab === 'monthly' ? monthly(rep) : custom(rep);
  bindExport(host.querySelector('.page-actions'), build);
  $$('.filters input, .filters select', rep).forEach((el) => el.addEventListener('change', () => {
    const S = tab === 'daily' ? D : tab === 'monthly' ? M : C;
    for (const k of Object.keys(S)) { const e = $(`[name=${k}]`, rep); if (e) S[k] = e.value; }
    render(host);
  }));
}

const live = (x) => !x.is_voided && store.byId.get(x.delivery_id) && !store.byId.get(x.delivery_id).is_cancelled;
const kpiHtml = (k) => `<div class="kpis">${k.map(([l, v]) => kpiCard(l, v)).join('')}</div>`;
function tables(host, specs) {
  host.insertAdjacentHTML('beforeend', specs.map((s, i) => `<div class="panel"><h2>${s.title}</h2><div id="rt-${i}"></div></div>`).join(''));
  return specs.map((s, i) => ({ title: s.title, t: dataTable($(`#rt-${i}`, host), { pageSize: 25, search: true, onRowClick: s.click, report: () => ({ title: s.title, orientation: 'landscape' }), ...s }) }));
}
const toDelivery = (r) => (location.hash = `#/delivery/${r.id}`);

function daily(host) {
  const d = D.day;
  const expected = store.overview.filter((x) => !x.is_cancelled && x.current_expected_date === d);
  const arrived = store.overview.filter((x) => !x.is_cancelled && x.actual_arrival_date === d);
  const rcv = store.receiving.filter((x) => live(x) && x.arrival_date === d);
  const wms = store.wms.filter((x) => live(x) && x.registration_date === d);
  const pending = store.overview.filter((x) => !x.is_cancelled && x.pending_wms_cartons > 0);
  const delayed = store.overview.filter((x) => x.is_overdue);
  const disc = store.discrepancies.filter((x) => ['open', 'under_review'].includes(x.resolution_status));
  const kpis = [['Expected deliveries', num(expected.length)], ['Actual deliveries (arrived)', num(arrived.length)], ['Cartons physically received', num(sum(rcv, 'cartons_received'))],
    ['Cartons registered in WMS', num(sum(wms, 'cartons_registered'))], ['Pending WMS cartons (now)', num(sum(pending, 'pending_wms_cartons'))],
    ['Delayed deliveries (now)', num(delayed.length)], ['Outstanding discrepancies (now)', num(disc.length)]];
  host.innerHTML = `<div class="panel no-print"><div class="filters">${field('day', 'Report date', input('day', d, 'type="date"'))}</div></div>${kpiHtml(kpis)}`;
  const t = tables(host, [
    { title: `Expected Deliveries — ${fmtDate(d)}`, columns: deliveryColumns(), rows: expected, rowClass: deliveryRowClass, click: toDelivery },
    { title: `Actual Deliveries (arrived) — ${fmtDate(d)}`, columns: deliveryColumns(), rows: arrived, click: toDelivery },
    { title: `Physical Receiving — ${fmtDate(d)}`, columns: receivingColumns(), rows: rcv },
    { title: `WMS Registration — ${fmtDate(d)}`, columns: wmsColumns(), rows: wms },
    { title: 'Pending WMS Registration (current)', columns: deliveryColumns(), rows: pending, click: toDelivery },
    { title: 'Delayed Deliveries (current)', columns: deliveryColumns(), rows: delayed, click: toDelivery },
    { title: 'Outstanding Discrepancies (current)', columns: discrepancyColumns(), rows: disc },
  ]);
  return () => ({ title: `Daily Report — ${fmtDate(d)}`, fileName: `daily-report-${d}`, orientation: 'landscape', dateRange: fmtDate(d), kpis, sections: t.map((x) => x.t.toSection(x.title)) });
}

function monthly(host) {
  const m = M.month, from = `${m}-01`, to = monthEnd(from);
  const ds = store.overview.filter((x) => !x.is_cancelled && inRange(x.current_expected_date, from, to));
  const rcv = store.receiving.filter((x) => live(x) && inRange(x.arrival_date, from, to));
  const wms = store.wms.filter((x) => live(x) && inRange(x.registration_date, from, to));
  const kpis = [['Total deliveries', num(ds.length)], ['Total expected cartons', num(sum(ds, 'expected_cartons'))],
    ['Physically received cartons (in month)', num(sum(rcv, 'cartons_received'))], ['WMS registered cartons (in month)', num(sum(wms, 'cartons_registered'))],
    ['Fully received', num(ds.filter((x) => x.physical_status === 'fully_received').length)], ['Partially received', num(ds.filter((x) => x.physical_status === 'partially_received').length)],
    ['Fully registered', num(ds.filter((x) => x.wms_status === 'fully_registered').length)], ['Partially registered', num(ds.filter((x) => x.wms_status === 'partially_registered').length)],
    ['Completed', num(ds.filter((x) => x.overall_status === 'completed').length)], ['Delayed (now)', num(ds.filter((x) => x.is_overdue).length)],
    ['Cancelled (excluded)', num(store.overview.filter((x) => x.is_cancelled && inRange(x.current_expected_date, from, to)).length)]];
  host.innerHTML = `<div class="panel no-print"><div class="filters">${field('month', 'Month', input('month', m, 'type="month"'))}</div></div>${kpiHtml(kpis)}`;
  const t = tables(host, [
    { title: `Deliveries — ${monthLabel(m)}`, columns: deliveryColumns(), rows: ds, rowClass: deliveryRowClass, click: toDelivery },
    { title: `Supplier Performance — ${monthLabel(m)}`, columns: supplierColumns(), rows: supplierPerformance({ from, to }) },
    { title: `Employee Activity — ${monthLabel(m)}`, columns: employeeColumns(), rows: employeePerformance({ from, to }) },
  ]);
  return () => ({ title: `Monthly Report — ${monthLabel(m)}`, fileName: `monthly-report-${m}`, orientation: 'landscape', dateRange: `${fmtDate(from)} – ${fmtDate(to)}`, kpis, sections: t.map((x) => x.t.toSection(x.title)) });
}

function custom(host) {
  const { from, to, factory, type, status, emp } = C;
  const scope = (x) => { const d = store.byId.get(x.delivery_id); return d && (!factory || d.factory_id === factory) && (!type || d.delivery_type === type); };
  const ds = store.overview.filter((x) => inRange(x.current_expected_date, from, to) && (!factory || x.factory_id === factory) && (!type || x.delivery_type === type)
    && (status ? x.overall_status === status : !x.is_cancelled)
    && (!emp || store.receiving.some((r) => r.delivery_id === x.id && r.received_by === emp) || store.wms.some((w) => w.delivery_id === x.id && w.registered_by === emp)));
  const rcv = store.receiving.filter((x) => live(x) && scope(x) && inRange(x.arrival_date, from, to) && (!emp || x.received_by === emp));
  const wms = store.wms.filter((x) => live(x) && scope(x) && inRange(x.registration_date, from, to) && (!emp || x.registered_by === emp));
  const kpis = [['Deliveries', num(ds.length)], ['Expected cartons', num(sum(ds, 'expected_cartons'))], ['Received cartons (these deliveries)', num(sum(ds, 'received_cartons'))],
    ['Registered cartons (these deliveries)', num(sum(ds, 'registered_cartons'))], ['Pending WMS', num(sum(ds, 'pending_wms_cartons'))],
    ['Receiving transactions in period', num(rcv.length)], ['WMS transactions in period', num(wms.length)], ['Completed', num(ds.filter((x) => x.overall_status === 'completed').length)]];
  host.innerHTML = `<div class="panel no-print"><div class="filters">
    ${field('from', 'Start date', input('from', from, 'type="date"'))}${field('to', 'End date', input('to', to, 'type="date"'))}
    ${field('factory', 'Factory / Branch', select('factory', store.factories.map((f) => [f.id, f.name]), factory, '', 'All'))}
    ${field('type', 'Delivery type', select('type', Object.entries(LABELS.delivery_type), type, '', 'All'))}
    ${field('status', 'Overall status', select('status', Object.entries(LABELS.overall_status), status, '', 'All (excl. cancelled)'))}
    ${field('emp', 'Employee', select('emp', store.employees.map((e) => [e.id, e.name]), emp, '', 'All'))}</div></div>${kpiHtml(kpis)}`;
  const t = tables(host, [
    { title: 'Deliveries', columns: deliveryColumns(), rows: ds, rowClass: deliveryRowClass, click: toDelivery },
    { title: 'Physical Receiving Transactions', columns: receivingColumns(), rows: rcv },
    { title: 'WMS Registration Transactions', columns: wmsColumns(), rows: wms },
    { title: 'Supplier Performance (original date in period)', columns: supplierColumns(), rows: supplierPerformance({ from, to, type, factory }) },
    { title: 'Employee Activity', columns: employeeColumns(), rows: employeePerformance({ from, to, emp }) },
  ]);
  return () => ({
    title: 'Custom Report', fileName: 'custom-report', orientation: 'landscape', dateRange: `${fmtDate(from)} – ${fmtDate(to)}`,
    filters: [['Factory / Branch', factory ? facName(factory) : 'All'], ['Delivery type', type ? label('delivery_type', type) : 'All'],
      ['Overall status', status ? label('overall_status', status) : 'All (excluding cancelled)'], ['Employee', emp ? empName(emp) : 'All']],
    kpis, sections: t.map((x) => x.t.toSection(x.title)),
  });
}
