// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// WMS / ERP Registration - only physically received cartons can be registered; never automatic.
import { store, empName } from '../store.js';
import { importButton } from '../importer.js';
import { label, badge, esc, num, todayISO, addDays, inRange, fmtDate, sum } from '../util.js';
import { $, $$, field, input, select, pageHeader, dataTable, kpiCard } from '../ui.js';
import { wmsColumns } from '../columns.js';
import { openWmsDialog } from '../actions.js';

const F = { from: '', to: '', emp: '' };

export async function render(host) {
  const t = todayISO();
  if (!F.from) { F.from = addDays(t, -30); F.to = t; }
  const pending = store.overview.filter((d) => !d.is_cancelled && d.pending_wms_cartons > 0);
  const tx = store.wms.filter((x) => inRange(x.registration_date, F.from, F.to) && (!F.emp || x.registered_by === F.emp));
  const valid = tx.filter((x) => !x.is_voided);
  host.innerHTML = `${pageHeader('WMS Registration', 'Register physically received cartons in the company WMS / ERP. Registered cartons can never exceed physically received cartons.',
    importButton('wms') + ' <button class="btn btn-primary" id="wms-new">⌨ Record WMS registration</button>')}
    <div class="kpis">
      ${kpiCard('Deliveries with pending WMS', num(pending.length), { tone: 'warn' })}
      ${kpiCard('Pending WMS cartons', num(sum(pending, 'pending_wms_cartons')), { tone: 'warn' })}
      ${kpiCard('Fully received, not registered', num(pending.filter((d) => d.physical_complete && d.registered_cartons === 0).length), { tone: 'bad' })}
      ${kpiCard('Partially registered', num(store.overview.filter((d) => !d.is_cancelled && d.wms_status === 'partially_registered').length), { tone: 'warn' })}
      ${kpiCard('Cartons registered today', num(sum(store.wms.filter((x) => !x.is_voided && x.registration_date === t), 'cartons_registered')), { tone: 'good' })}
    </div>
    <div class="panel"><div class="panel-head"><h2>Physically received — waiting for WMS registration</h2></div><div id="pend-tbl"></div></div>
    <div class="panel"><div class="panel-head"><h2>WMS registration transactions</h2></div>
      <div class="filters no-print" style="margin-bottom:10px">
        ${field('from', 'Registration date from', input('from', F.from, 'type="date"'))}${field('to', 'to', input('to', F.to, 'type="date"'))}
        ${field('emp', 'Registered by', select('emp', store.employees.map((e) => [e.id, e.name]), F.emp, '', 'All employees'))}
      </div><div id="tx-tbl"></div></div>`;
  $('#wms-new', host).onclick = () => openWmsDialog();
  const cols = [
    { key: 'delivery_no', label: 'Delivery ID', render: (r) => `<a href="#/delivery/${r.id}"><b>${esc(r.delivery_no)}</b></a>` },
    { key: 'factory_name', label: 'Factory / Branch' },
    { key: 'first_receipt_date', label: 'First Received', type: 'date' },
    { key: 'expected_cartons', label: 'Expected', type: 'num', total: true, hideSm: true },
    { key: 'received_cartons', label: 'Phys. Received', type: 'num', total: true },
    { key: 'registered_cartons', label: 'Registered', type: 'num', total: true },
    { key: 'pending_wms_cartons', label: 'Pending WMS', type: 'num', total: true },
    { key: 'physical_status', label: 'Physical', render: (r) => badge('physical_status', r.physical_status), exportValue: (r) => label('physical_status', r.physical_status) },
    { key: 'wms_status', label: 'WMS', render: (r) => badge('wms_status', r.wms_status), exportValue: (r) => label('wms_status', r.wms_status) },
    { key: '_a', label: '', nosort: true, noExport: true, render: (r) => `<button class="btn btn-sm btn-primary" data-wms="${r.id}">Register</button>` },
  ];
  dataTable($('#pend-tbl', host), {
    columns: cols, rows: pending, sort: { key: 'first_receipt_date', dir: 'asc' }, pageSize: 25, searchKeys: ['delivery_no', 'factory_name', 'supplier_ref'],
    rowClass: (r) => (r.physical_complete && r.registered_cartons === 0 ? 'row-bad' : 'row-warn'),
    report: () => ({ title: 'Pending WMS Registration', fileName: 'pending-wms', filters: [['Scope', 'Physically received cartons not yet registered in WMS']],
      kpis: [['Deliveries', num(pending.length)], ['Pending cartons', num(sum(pending, 'pending_wms_cartons'))]] }),
  });
  $('#pend-tbl', host).addEventListener('click', (e) => { const b = e.target.closest('[data-wms]'); if (b) openWmsDialog(store.byId.get(b.dataset.wms)); });
  dataTable($('#tx-tbl', host), {
    columns: wmsColumns(), rows: tx, sort: { key: 'created_at', dir: 'desc' }, rowClass: (r) => (r.is_voided ? 'voided' : ''),
    report: () => ({
      title: 'WMS Registration Transactions', fileName: 'wms-transactions', orientation: 'landscape',
      dateRange: `${fmtDate(F.from)} – ${fmtDate(F.to)} (registration date)`, filters: [['Registered by', F.emp ? empName(F.emp) : 'All']],
      kpis: [['Transactions', num(valid.length)], ['Cartons registered', num(sum(valid, 'cartons_registered'))], ['Voided transactions', num(tx.length - valid.length)]],
    }),
  });
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', () => { F.from = $('[name=from]', host).value; F.to = $('[name=to]', host).value; F.emp = $('[name=emp]', host).value; render(host); }));
}
