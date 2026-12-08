// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store } from '../store.js';
import { importButton } from '../importer.js';
import { esc, num, sum } from '../util.js';
import { $, $$, field, select, pageHeader, dataTable, kpiCard } from '../ui.js';
import { receivingColumns, wmsColumns } from '../columns.js';
import { openEmployeeDialog } from '../actions.js';

const F = { active: 'true', dep: '' };

export async function render(host, { name, params }) {
  if (name === 'employee') return detail(host, params[0]);
  const deps = [...new Set(store.employees.map((e) => e.department).filter(Boolean))].sort();
  const rows = store.employees.filter((e) => (F.active === '' || String(e.is_active) === F.active) && (!F.dep || e.department === F.dep)).map((e) => ({
    ...e,
    rcv: store.receiving.filter((x) => x.received_by === e.id && !x.is_voided).length,
    reg: store.wms.filter((x) => x.registered_by === e.id && !x.is_voided).length,
    user: store.profiles.find((p) => p.employee_id === e.id)?.email || '',
  }));
  host.innerHTML = `${pageHeader('Employees', 'Employees appear in the dropdown lists for notification, receiving, WMS registration and delivery creation.', importButton('employees') + ' <button class="btn btn-primary" id="add">＋ Add employee</button>')}
    <div class="panel no-print"><div class="filters">
      ${field('active', 'Status', select('active', [['true', 'Active'], ['false', 'Inactive']], F.active, '', 'All'))}
      ${field('dep', 'Department', select('dep', deps, F.dep, '', 'All'))}
    </div></div><div class="panel" id="tbl"></div>`;
  $('#add', host).onclick = () => openEmployeeDialog();
  dataTable($('#tbl', host), {
    columns: [
      { key: 'name', label: 'Employee Name', render: (r) => `<a href="#/employee/${r.id}" dir="auto"><b>${esc(r.name)}</b></a>` },
      { key: 'employee_code', label: 'Employee ID' },
      { key: 'department', label: 'Department' },
      { key: 'rcv', label: 'Receiving Txns', type: 'num', total: true },
      { key: 'reg', label: 'WMS Txns', type: 'num', total: true },
      { key: 'user', label: 'Linked user account', hideSm: true },
      { key: 'is_active', label: 'Status', render: (r) => `<span class="badge tone-${r.is_active ? 'good' : 'mute'}" style="text-decoration:none">${r.is_active ? 'Active' : 'Inactive'}</span>`, exportValue: (r) => (r.is_active ? 'Active' : 'Inactive') },
      { key: 'notes', label: 'Notes', hideSm: true },
      { key: '_e', label: '', nosort: true, noExport: true, render: (r) => `<button class="btn btn-sm" data-edit="${r.id}">Edit</button>` },
    ],
    rows, sort: { key: 'name', dir: 'asc' }, onRowClick: (r) => (location.hash = `#/employee/${r.id}`),
    report: () => ({ title: 'Employees', fileName: 'employees', filters: [['Status', F.active === '' ? 'All' : F.active === 'true' ? 'Active' : 'Inactive'], ['Department', F.dep || 'All']] }),
  });
  $('#tbl', host).addEventListener('click', (e) => { const b = e.target.closest('[data-edit]'); if (b) openEmployeeDialog(store.empById.get(b.dataset.edit)); });
  $$('.filters select', host).forEach((el) => el.addEventListener('change', () => { F.active = $('[name=active]', host).value; F.dep = $('[name=dep]', host).value; render(host, { name: 'employees', params: [] }); }));
}

function detail(host, id) {
  const e = store.empById.get(id);
  if (!e) { host.innerHTML = '<div class="panel">Employee not found.</div>'; return; }
  const rcv = store.receiving.filter((x) => x.received_by === id);
  const wms = store.wms.filter((x) => x.registered_by === id);
  const vr = rcv.filter((x) => !x.is_voided), vw = wms.filter((x) => !x.is_voided);
  host.innerHTML = `${pageHeader(e.name, `${e.department || ''}${e.employee_code ? ' · ID ' + e.employee_code : ''}${e.is_active ? '' : ' · INACTIVE'}`, '<a class="btn" href="#/employees">← All employees</a> <button class="btn" id="edit">Edit</button>')}
    <div class="kpis">${kpiCard('Deliveries handled', num(new Set([...vr, ...vw].map((x) => x.delivery_id)).size))}${kpiCard('Receiving transactions', num(vr.length))}
      ${kpiCard('Cartons received', num(sum(vr, 'cartons_received')), { tone: 'good' })}${kpiCard('WMS transactions', num(vw.length))}${kpiCard('Cartons registered', num(sum(vw, 'cartons_registered')), { tone: 'good' })}</div>
    ${e.notes ? `<div class="panel"><b>Notes:</b> <span dir="auto">${esc(e.notes)}</span></div>` : ''}
    <div class="panel"><h2>Receiving history</h2><div id="t1"></div></div>
    <div class="panel"><h2>WMS registration history</h2><div id="t2"></div></div>`;
  $('#edit', host).onclick = () => openEmployeeDialog(e);
  dataTable($('#t1', host), { columns: receivingColumns(), rows: rcv, sort: { key: 'created_at', dir: 'desc' }, rowClass: (r) => (r.is_voided ? 'voided' : ''),
    report: () => ({ title: `Receiving History — ${e.name}`, fileName: 'employee-receiving', orientation: 'landscape', filters: [['Employee', e.name]] }) });
  dataTable($('#t2', host), { columns: wmsColumns(), rows: wms, sort: { key: 'created_at', dir: 'desc' }, rowClass: (r) => (r.is_voided ? 'voided' : ''),
    report: () => ({ title: `WMS Registration History — ${e.name}`, fileName: 'employee-wms', orientation: 'landscape', filters: [['Employee', e.name]] }) });
}
