// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store, empName } from '../store.js';
import { importButton } from '../importer.js';
import { LABELS, label, num, sum, inRange, fmtDate, tsDateISO } from '../util.js';
import { $, $$, field, select, input, pageHeader, dataTable, kpiCard } from '../ui.js';
import { discrepancyColumns } from '../columns.js';
import { openDiscrepancyDialog } from '../actions.js';

const F = { type: '', status: 'unresolved', from: '', to: '', emp: '' };

export async function render(host) {
  const all = store.discrepancies;
  const rows = all.filter((x) => (!F.type || x.disc_type === F.type)
    && (!F.status || (F.status === 'unresolved' ? ['open', 'under_review'].includes(x.resolution_status) : x.resolution_status === F.status))
    && (!(F.from || F.to) || inRange(tsDateISO(x.created_at), F.from, F.to)) && (!F.emp || x.responsible_employee === F.emp));
  const open = all.filter((x) => ['open', 'under_review'].includes(x.resolution_status));
  const byT = (t) => sum(open.filter((x) => x.disc_type === t), 'quantity');
  host.innerHTML = `${pageHeader('Discrepancies & Quality Control', 'Missing, extra, damaged and over-received cartons. Flagged automatically from receiving transactions or recorded manually. Every discrepancy is linked to its delivery.',
    importButton('discrepancies') + ' <button class="btn btn-primary" id="add">＋ Record discrepancy</button>')}
    <div class="kpis">
      ${kpiCard('Unresolved discrepancies', num(open.length), { tone: 'bad' })}
      ${kpiCard('Missing cartons (open)', num(byT('missing')), { tone: 'warn' })}
      ${kpiCard('Extra cartons (open)', num(byT('extra')), { tone: 'warn' })}
      ${kpiCard('Damaged cartons (open)', num(byT('damaged')), { tone: 'warn' })}
      ${kpiCard('Over-received cartons (open)', num(byT('over_receipt')), { tone: 'warn' })}
      ${kpiCard('Resolved / approved', num(all.length - open.length), { tone: 'good' })}
    </div>
    <div class="panel no-print"><div class="filters">
      ${field('type', 'Discrepancy type', select('type', Object.entries(LABELS.disc_type), F.type, '', 'All types'))}
      ${field('status', 'Resolution status', select('status', [['unresolved', 'Unresolved (open + under review)'], ...Object.entries(LABELS.resolution_status)], F.status, '', 'All'))}
      ${field('from', 'Recorded from', input('from', F.from, 'type="date"'))}${field('to', 'to', input('to', F.to, 'type="date"'))}
      ${field('emp', 'Responsible employee', select('emp', store.employees.map((e) => [e.id, e.name]), F.emp, '', 'All'))}
    </div></div>
    <div class="panel" id="tbl"></div>`;
  $('#add', host).onclick = () => openDiscrepancyDialog();
  dataTable($('#tbl', host), {
    columns: discrepancyColumns(), rows, sort: { key: 'created_at', dir: 'desc' }, onRowClick: (r) => openDiscrepancyDialog({ existing: r }),
    rowClass: (r) => (['open', 'under_review'].includes(r.resolution_status) ? 'row-bad' : ''),
    report: () => ({
      title: 'Discrepancies', fileName: 'discrepancies', orientation: 'landscape',
      dateRange: F.from || F.to ? `${fmtDate(F.from) || '…'} – ${fmtDate(F.to) || '…'} (recorded date)` : '',
      filters: [['Type', label('disc_type', F.type) || 'All'], ['Resolution status', F.status === 'unresolved' ? 'Unresolved' : label('resolution_status', F.status) || 'All'], ['Responsible employee', empName(F.emp) || 'All']],
      kpis: [['Records', num(rows.length)], ['Cartons', num(sum(rows, 'quantity'))], ['Unresolved', num(rows.filter((x) => ['open', 'under_review'].includes(x.resolution_status)).length)]],
    }),
  });
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', () => { for (const k of Object.keys(F)) F[k] = $(`[name=${k}]`, host).value; render(host); }));
}
