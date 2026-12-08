// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store, facName, empName } from '../store.js';
import { importButton } from '../importer.js';
import { LABELS, label, todayISO, inRange, fmtDate, sum, num } from '../util.js';
import { $, $$, field, select, input, pageHeader, dataTable } from '../ui.js';
import { deliveryColumns, deliveryRowClass } from '../columns.js';

const F = { from: '', to: '', type: '', factory: '', overall: '', physical: '', wms: '', notif: '', emp: '', preset: '' };
let tableState = null;

export function applyFilters(rows, f) {
  const t = todayISO();
  return rows.filter((d) => {
    if (f.preset === 'today' && d.current_expected_date !== t) return false;
    if (f.preset === 'overdue' && !d.is_overdue) return false;
    if (!inRange(d.current_expected_date, f.from, f.to) && (f.from || f.to)) return false;
    if (f.type && d.delivery_type !== f.type) return false;
    if (f.factory && d.factory_id !== f.factory) return false;
    if (f.overall && d.overall_status !== f.overall) return false;
    if (!f.overall && !f.includeCancelled && d.is_cancelled) return false;
    if (f.physical && d.physical_status !== f.physical) return false;
    if (f.wms && d.wms_status !== f.wms) return false;
    if (f.notif && d.notification_status !== f.notif) return false;
    if (f.emp) {
      const touched = store.receiving.some((x) => x.delivery_id === d.id && x.received_by === f.emp && !x.is_voided)
        || store.wms.some((x) => x.delivery_id === d.id && x.registered_by === f.emp && !x.is_voided) || d.notified_by === f.emp || d.created_by_employee === f.emp;
      if (!touched) return false;
    }
    return true;
  });
}

export function filterDescription(f) {
  return [
    ['Quick filter', f.preset === 'today' ? 'Expected today' : f.preset === 'overdue' ? 'Overdue only' : ''],
    ['Current expected date', f.from || f.to ? `${f.from ? fmtDate(f.from) : '…'} – ${f.to ? fmtDate(f.to) : '…'}` : ''],
    ['Delivery type', label('delivery_type', f.type)], ['Factory / Branch', facName(f.factory)],
    ['Overall status', label('overall_status', f.overall)], ['Physical receiving status', label('physical_status', f.physical)],
    ['WMS registration status', label('wms_status', f.wms)], ['Notification status', label('notification_status', f.notif)],
    ['Employee', empName(f.emp)], ['Cancelled deliveries', f.includeCancelled || f.overall === 'cancelled' ? 'Included' : 'Excluded'],
  ].filter((x) => x[1]);
}

export async function render(host, { params, refresh }) {
  if (!refresh) F.preset = params[0] === 'today' || params[0] === 'overdue' ? params[0] : '';
  const rows = applyFilters(store.overview, F);
  const opt = (g) => Object.entries(LABELS[g]);
  host.innerHTML = `${pageHeader('All Deliveries', 'Search, filter and open any delivery. Exports contain exactly the rows shown by the current filters.',
    store.isAdmin ? importButton('deliveries') + ' <a class="btn btn-primary" href="#/new">＋ Add New Delivery</a>' : '')}
    <div class="panel no-print"><div class="filters">
      ${field('preset', 'Quick filter', select('preset', [['today', 'Expected today'], ['overdue', 'Overdue']], F.preset, '', 'None'))}
      ${field('from', 'Current expected from', input('from', F.from, 'type="date"'))}
      ${field('to', 'to', input('to', F.to, 'type="date"'))}
      ${field('type', 'Delivery type', select('type', opt('delivery_type'), F.type, '', 'All'))}
      ${field('factory', 'Factory / Branch', select('factory', store.factories.map((f) => [f.id, f.name]), F.factory, '', 'All'))}
      ${field('overall', 'Overall status', select('overall', opt('overall_status'), F.overall, '', 'All (active)'))}
      ${field('physical', 'Physical receiving', select('physical', opt('physical_status'), F.physical, '', 'All'))}
      ${field('wms', 'WMS registration', select('wms', opt('wms_status'), F.wms, '', 'All'))}
      ${field('notif', 'Notification', select('notif', opt('notification_status'), F.notif, '', 'All'))}
      ${field('emp', 'Employee', select('emp', store.employees.map((e) => [e.id, e.name]), F.emp, '', 'All'))}
      <label class="check"><input type="checkbox" name="includeCancelled" ${F.includeCancelled ? 'checked' : ''}> Include cancelled</label>
      <button class="btn btn-sm" id="clear">Clear filters</button>
    </div></div>
    <div class="panel" id="tbl"></div>`;
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', () => {
    for (const k of Object.keys(F)) { const e = $(`[name=${k}]`, host); if (e) F[k] = e.type === 'checkbox' ? e.checked : e.value; }
    F.includeCancelled = $('[name=includeCancelled]', host).checked;
    render(host, { params: [], refresh: true });
  }));
  $('#clear', host).onclick = () => { Object.keys(F).forEach((k) => (F[k] = '')); F.includeCancelled = false; render(host, { params: [], refresh: true }); };
  const search = tableState;
  const tbl = dataTable($('#tbl', host), {
    columns: deliveryColumns(), rows, rowClass: deliveryRowClass, pageSize: 50,
    sort: { key: 'current_expected_date', dir: 'desc' },
    searchPlaceholder: 'Search Delivery ID, factory / branch, reference no.…',
    searchKeys: ['delivery_no', 'factory_name', 'supplier_ref', 'description'],
    onRowClick: (r) => (location.hash = `#/delivery/${r.id}`),
    report: () => ({
      title: 'All Deliveries', fileName: 'all-deliveries', orientation: 'landscape', filters: filterDescription(F),
      kpis: summaryKpis(tbl.visibleRows()),
    }),
  });
  if (search) { const s = $('.dt-search', host); s.value = search; s.dispatchEvent(new Event('input')); }
  $('.dt-search', host).addEventListener('input', (e) => { tableState = e.target.value; });
}

export function summaryKpis(rows) {
  const act = rows.filter((d) => !d.is_cancelled);
  return [['Deliveries', num(rows.length)], ['Expected cartons', num(sum(act, 'expected_cartons'))], ['Physically received', num(sum(act, 'received_cartons'))],
    ['Remaining physical', num(sum(act, 'remaining_cartons'))], ['WMS registered', num(sum(act, 'registered_cartons'))], ['Pending WMS', num(sum(act, 'pending_wms_cartons'))],
    ['Completed', num(act.filter((d) => d.overall_status === 'completed').length)], ['Overdue', num(act.filter((d) => d.is_overdue).length)]];
}
