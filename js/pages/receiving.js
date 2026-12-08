// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Physical Receiving - separate from WMS registration.
import { store, empName } from '../store.js';
import { importButton } from '../importer.js';
import { label, badge, esc, num, todayISO, addDays, inRange, fmtDate, sum, pct } from '../util.js';
import { $, $$, field, input, select, pageHeader, dataTable, kpiCard } from '../ui.js';
import { receivingColumns } from '../columns.js';
import { openReceiveDialog, openArrivalDialog } from '../actions.js';

const F = { from: '', to: '', emp: '' };

export async function render(host) {
  const t = todayISO();
  if (!F.from) { F.from = addDays(t, -30); F.to = t; }
  const open = store.overview.filter((d) => !d.is_cancelled && !d.closure_approved && d.received_cartons < d.expected_cartons
    && (d.current_expected_date <= addDays(t, 7) || d.physical_status !== 'not_arrived'));
  const tx = store.receiving.filter((x) => inRange(x.arrival_date, F.from, F.to) && (!F.emp || x.received_by === F.emp));
  const valid = tx.filter((x) => !x.is_voided);
  host.innerHTML = `${pageHeader('Physical Receiving', 'Record cartons physically received at the dock. Partial receiving is supported — each transaction is kept separately. This does NOT register anything in WMS.',
    importButton('receiving') + ' <button class="btn btn-primary" id="rcv-new">⇩ Record receiving</button>')}
    <div class="kpis">
      ${kpiCard('Awaiting receiving', num(open.length), { tone: 'info' })}
      ${kpiCard('Arrived – not started', num(open.filter((d) => d.physical_status === 'arrived_not_started').length), { tone: 'warn' })}
      ${kpiCard('Partially received', num(open.filter((d) => d.physical_status === 'partially_received').length), { tone: 'warn' })}
      ${kpiCard('Overdue', num(open.filter((d) => d.is_overdue).length), { tone: 'bad' })}
      ${kpiCard('Cartons received today', num(sum(store.receiving.filter((x) => !x.is_voided && x.arrival_date === t), 'cartons_received')), { tone: 'good' })}
    </div>
    <div class="panel"><div class="panel-head"><h2>Open deliveries (due within 7 days, arrived or partially received)</h2></div><div id="open-tbl"></div></div>
    <div class="panel"><div class="panel-head"><h2>Receiving transactions</h2></div>
      <div class="filters no-print" style="margin-bottom:10px">
        ${field('from', 'Arrival date from', input('from', F.from, 'type="date"'))}${field('to', 'to', input('to', F.to, 'type="date"'))}
        ${field('emp', 'Received by', select('emp', store.employees.map((e) => [e.id, e.name]), F.emp, '', 'All employees'))}
      </div><div id="tx-tbl"></div></div>`;
  $('#rcv-new', host).onclick = () => openReceiveDialog();
  const openCols = [
    { key: 'delivery_no', label: 'Delivery ID', render: (r) => `<a href="#/delivery/${r.id}"><b>${esc(r.delivery_no)}</b></a>` },
    { key: 'factory_name', label: 'Factory / Branch' },
    { key: 'delivery_type', label: 'Type', value: (r) => label('delivery_type', r.delivery_type), hideSm: true },
    { key: 'current_expected_date', label: 'Expected date', type: 'date' },
    { key: 'expected_cartons', label: 'Expected cartons', type: 'num', total: true },
    { key: 'received_cartons', label: 'Received', type: 'num', total: true },
    { key: 'remaining_cartons', label: 'Remaining', type: 'num', total: true },
    { key: 'receiving_pct', label: '%', type: 'pct' },
    { key: 'physical_status', label: 'Physical Status', render: (r) => badge('physical_status', r.physical_status) + (r.is_overdue ? ' <span class="badge tone-bad">Overdue</span>' : ''), exportValue: (r) => label('physical_status', r.physical_status) + (r.is_overdue ? ' (overdue)' : '') },
    { key: 'notification_status', label: 'Notification', render: (r) => badge('notification_status', r.notification_status), exportValue: (r) => label('notification_status', r.notification_status), hideSm: true },
    { key: '_a', label: '', nosort: true, noExport: true, render: (r) => `<button class="btn btn-sm btn-primary" data-rcv="${r.id}">Receive</button>${r.physical_status === 'not_arrived' ? ` <button class="btn btn-sm" data-arr="${r.id}">Arrived</button>` : ''}` },
  ];
  dataTable($('#open-tbl', host), {
    columns: openCols, rows: open, sort: { key: 'current_expected_date', dir: 'asc' }, pageSize: 25,
    rowClass: (r) => (r.is_overdue ? 'row-bad' : ''), searchPlaceholder: 'Search Delivery ID / factory / ref…', searchKeys: ['delivery_no', 'factory_name', 'supplier_ref'],
    report: () => ({ title: 'Open Deliveries Awaiting Physical Receiving', fileName: 'open-receiving', filters: [['Scope', 'Not fully received, due within 7 days or already arrived']] }),
  });
  $('#open-tbl', host).addEventListener('click', (e) => {
    const r = e.target.closest('[data-rcv]'); if (r) openReceiveDialog(store.byId.get(r.dataset.rcv));
    const a = e.target.closest('[data-arr]'); if (a) openArrivalDialog(store.byId.get(a.dataset.arr));
  });
  dataTable($('#tx-tbl', host), {
    columns: receivingColumns(), rows: tx, sort: { key: 'created_at', dir: 'desc' }, rowClass: (r) => (r.is_voided ? 'voided' : ''),
    searchPlaceholder: 'Search txn / delivery / notes…',
    report: () => ({
      title: 'Physical Receiving Transactions', fileName: 'receiving-transactions', orientation: 'landscape',
      dateRange: `${fmtDate(F.from)} – ${fmtDate(F.to)} (arrival date)`, filters: [['Received by', F.emp ? empName(F.emp) : 'All']],
      kpis: [['Transactions', num(valid.length)], ['Cartons received', num(sum(valid, 'cartons_received'))], ['Damaged', num(sum(valid, 'damaged_cartons'))],
        ['Missing', num(sum(valid, 'missing_cartons'))], ['Extra', num(sum(valid, 'extra_cartons'))], ['Voided transactions', num(tx.length - valid.length)]],
    }),
  });
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', () => { F.from = $('[name=from]', host).value; F.to = $('[name=to]', host).value; F.emp = $('[name=emp]', host).value; render(host); }));
}
