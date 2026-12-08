// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store } from '../store.js';
import { importButton } from '../importer.js';
import { LABELS, label, esc, num, pct, sum, todayISO, fmtDate } from '../util.js';
import { $, $$, field, select, pageHeader, dataTable, kpiCard } from '../ui.js';
import { deliveryColumns, deliveryRowClass } from '../columns.js';
import { openFactoryDialog } from '../actions.js';
import { supplierPerformance } from '../metrics.js';

const F = { active: 'true', type: '' };

export async function render(host, { name, params }) {
  if (name === 'factory') return detail(host, params[0]);
  const counts = new Map();
  for (const d of store.overview) if (!d.is_cancelled) counts.set(d.factory_id, (counts.get(d.factory_id) || 0) + 1);
  const rows = store.factories.filter((f) => (F.active === '' || String(f.is_active) === F.active) && (!F.type || f.default_delivery_type === F.type))
    .map((f) => ({ ...f, deliveries: counts.get(f.id) || 0 }));
  host.innerHTML = `${pageHeader('Factories & Branches', 'Factories, suppliers and branches that send deliveries to the warehouse.', importButton('factories') + ' <button class="btn btn-primary" id="add">＋ Add factory / branch</button>')}
    <div class="panel no-print"><div class="filters">
      ${field('active', 'Status', select('active', [['true', 'Active'], ['false', 'Inactive']], F.active, '', 'All'))}
      ${field('type', 'Default delivery type', select('type', Object.entries(LABELS.delivery_type), F.type, '', 'All'))}
    </div></div><div class="panel" id="tbl"></div>`;
  $('#add', host).onclick = () => openFactoryDialog();
  dataTable($('#tbl', host), {
    columns: [
      { key: 'name', label: 'Factory / Branch Name', render: (r) => `<a href="#/factory/${r.id}" dir="auto"><b>${esc(r.name)}</b></a>` },
      { key: 'location', label: 'Location', render: (r) => `<span dir="auto">${esc(r.location || '')}</span>` },
      { key: 'contact_person', label: 'Contact Person' },
      { key: 'contact_number', label: 'Contact Number' },
      { key: 'default_delivery_type', label: 'Default Type', value: (r) => label('delivery_type', r.default_delivery_type) },
      { key: 'deliveries', label: 'Deliveries', type: 'num', total: true },
      { key: 'is_active', label: 'Status', render: (r) => `<span class="badge tone-${r.is_active ? 'good' : 'mute'}" style="text-decoration:none">${r.is_active ? 'Active' : 'Inactive'}</span>`, exportValue: (r) => (r.is_active ? 'Active' : 'Inactive') },
      { key: 'notes', label: 'Notes', hideSm: true },
      { key: '_e', label: '', nosort: true, noExport: true, render: (r) => `<button class="btn btn-sm" data-edit="${r.id}">Edit</button>` },
    ],
    rows, sort: { key: 'name', dir: 'asc' }, onRowClick: (r) => (location.hash = `#/factory/${r.id}`),
    report: () => ({ title: 'Factories & Branches', fileName: 'factories-branches', filters: [['Status', F.active === '' ? 'All' : F.active === 'true' ? 'Active' : 'Inactive'], ['Default type', label('delivery_type', F.type) || 'All']] }),
  });
  $('#tbl', host).addEventListener('click', (e) => { const b = e.target.closest('[data-edit]'); if (b) openFactoryDialog(store.facById.get(b.dataset.edit)); });
  $$('.filters select', host).forEach((el) => el.addEventListener('change', () => { F.active = $('[name=active]', host).value; F.type = $('[name=type]', host).value; render(host, { name: 'factories', params: [] }); }));
}

function detail(host, id) {
  const f = store.facById.get(id);
  if (!f) { host.innerHTML = '<div class="panel">Factory / branch not found.</div>'; return; }
  const ds = store.overview.filter((d) => d.factory_id === id);
  const perf = supplierPerformance({ from: '', to: todayISO(), factory: id })[0] || {};
  const act = ds.filter((d) => !d.is_cancelled);
  host.innerHTML = `${pageHeader(f.name, `${f.location || ''} ${f.is_active ? '' : '· INACTIVE'}`, '<a class="btn" href="#/factories">← All factories</a> <button class="btn" id="edit">Edit</button>')}
    <div class="grid g2"><div class="panel"><h2>Details</h2><dl class="kv">
      <dt>Location</dt><dd dir="auto">${esc(f.location || '—')}</dd><dt>Contact person</dt><dd dir="auto">${esc(f.contact_person || '—')}</dd>
      <dt>Contact number</dt><dd>${esc(f.contact_number || '—')}</dd><dt>Default delivery type</dt><dd>${esc(label('delivery_type', f.default_delivery_type) || '—')}</dd>
      <dt>Status</dt><dd>${f.is_active ? 'Active' : 'Inactive'}</dd><dt>Notes</dt><dd dir="auto">${esc(f.notes || '—')}</dd></dl></div>
    <div class="panel"><h2>Performance (all time, up to today)</h2><div class="kpis" style="margin:0">
      ${kpiCard('Deliveries', num(act.length))}${kpiCard('On-time', num(perf.on_time || 0), { tone: 'good' })}${kpiCard('Late', num(perf.late || 0), { tone: 'bad' })}
      ${kpiCard('Reliability', perf.reliability == null ? '—' : pct(perf.reliability), { tone: 'info' })}${kpiCard('Avg delay (days)', perf.avg_delay == null ? '—' : String(perf.avg_delay))}
      ${kpiCard('Discrepancies', num(perf.discrepancies || 0), { tone: 'warn' })}</div>
      <p class="small"><a href="#/supplier-performance">Open Supplier Performance →</a></p></div></div>
    <div class="panel"><h2>Delivery history</h2><div id="tbl"></div></div>`;
  $('#edit', host).onclick = () => openFactoryDialog(f);
  dataTable($('#tbl', host), {
    columns: deliveryColumns().filter((c) => c.key !== 'factory_name'), rows: ds, rowClass: deliveryRowClass, sort: { key: 'current_expected_date', dir: 'desc' },
    onRowClick: (r) => (location.hash = `#/delivery/${r.id}`),
    report: () => ({ title: `Delivery History — ${f.name}`, fileName: 'factory-history', orientation: 'landscape', filters: [['Factory / Branch', f.name]],
      kpis: [['Deliveries', num(act.length)], ['Expected cartons', num(sum(act, 'expected_cartons'))], ['Received cartons', num(sum(act, 'received_cartons'))],
        ['On-time', num(perf.on_time || 0)], ['Late', num(perf.late || 0)], ['Reliability', perf.reliability == null ? '—' : pct(perf.reliability)]] }),
  });
}
