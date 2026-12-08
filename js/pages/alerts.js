// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Notification Center - internal alerts calculated live from the database records.
import { computeAlerts, ALERT_KINDS } from '../store.js';
import { esc, num, label, groupBy } from '../util.js';
import { $, pageHeader, dataTable, kpiCard } from '../ui.js';

export async function render(host, { params }) {
  const kind = params[0] || '';
  const all = computeAlerts();
  const rows = all.filter((a) => !kind || a.kind === kind);
  const counts = groupBy(all, (a) => a.kind);
  host.innerHTML = `${pageHeader('Notification Center', 'Live alerts calculated from the current database records. Click any alert to open the delivery.')}
    <div class="kpis">${Object.entries(ALERT_KINDS).map(([k, l]) => kpiCard(l, num((counts.get(k) || []).length), { href: `#/alerts/${kind === k ? '' : k}`, tone: kind === k ? 'accent' : ['overdue', 'discrepancy', 'attention'].includes(k) ? 'bad' : 'warn' })).join('')}</div>
    <div class="panel">${kind ? `<p>Showing: <b>${esc(ALERT_KINDS[kind])}</b> · <a href="#/alerts">show all</a></p>` : ''}<div id="tbl"></div></div>`;
  dataTable($('#tbl', host), {
    columns: [
      { key: 'severity', label: 'Priority', value: (a) => a.severity, render: (a) => `<span class="badge tone-${a.severity >= 3 ? 'bad' : a.severity === 2 ? 'warn' : 'gray'}">${['Info', 'Low', 'Medium', 'High'][a.severity]}</span>`, exportValue: (a) => ['Info', 'Low', 'Medium', 'High'][a.severity] },
      { key: 'kind', label: 'Category', value: (a) => ALERT_KINDS[a.kind] },
      { key: 'no', label: 'Delivery ID', value: (a) => a.delivery.delivery_no, render: (a) => `<a href="#/delivery/${a.delivery.id}"><b>${esc(a.delivery.delivery_no)}</b></a>` },
      { key: 'fac', label: 'Factory / Branch', value: (a) => a.delivery.factory_name },
      { key: 'date', label: 'Current Expected', type: 'date', value: (a) => a.delivery.current_expected_date },
      { key: 'text', label: 'Details' },
      { key: 'st', label: 'Overall Status', value: (a) => label('overall_status', a.delivery.overall_status) },
    ],
    rows, sort: { key: 'severity', dir: 'desc' }, onRowClick: (a) => (location.hash = `#/delivery/${a.delivery.id}`),
    report: () => ({ title: 'Notification Center — Alerts', fileName: 'alerts', orientation: 'landscape', filters: [['Category', kind ? ALERT_KINDS[kind] : 'All']],
      kpis: Object.entries(ALERT_KINDS).map(([k, l]) => [l, num((counts.get(k) || []).length)]) }),
  });
}
