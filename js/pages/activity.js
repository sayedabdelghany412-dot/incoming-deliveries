// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Permanent audit trail (read-only; protected in the database). Employees see their own activity only.
import { getApi } from '../api.js';
import { store } from '../store.js';
import { todayISO, addDays, fmtDate, num, uniq } from '../util.js';
import { $, $$, field, input, select, pageHeader, dataTable, loading } from '../ui.js';
import { activityColumns } from '../columns.js';

const F = { from: '', to: '', user: '', action: '', delivery: '' };

export async function render(host, { refresh }) {
  const t = todayISO();
  if (!F.from) { F.from = addDays(t, -30); F.to = t; }
  if (!refresh) loading(host, 'Loading activity log…');
  // date bounds are applied in the database query; the timestamps are compared in the warehouse time zone window (±1 day margin)
  const rows = (await getApi().select('activity_log', { gte: { occurred_at: addDays(F.from, -1) }, lte: { occurred_at: addDays(F.to, 2) }, order: 'occurred_at', ascending: false, limit: 20000 }))
    .filter((r) => { const d = new Intl.DateTimeFormat('en-CA', { timeZone: store.settings.timezone || 'UTC' }).format(new Date(r.occurred_at)); return d >= F.from && d <= F.to; });
  const users = uniq(rows.map((r) => r.user_name).filter(Boolean)).sort();
  const actions = uniq(rows.map((r) => r.action)).sort();
  const shown = rows.filter((r) => (!F.user || r.user_name === F.user) && (!F.action || r.action === F.action)
    && (!F.delivery || (r.delivery_no || '').toLowerCase().includes(F.delivery.toLowerCase())));
  host.innerHTML = `${pageHeader('Activity Log', store.isAdmin ? 'Permanent audit trail of every important action. It cannot be edited or deleted.' : 'Your own activity in the system.')}
    <div class="panel no-print"><div class="filters">
      ${field('from', 'From', input('from', F.from, 'type="date"'))}${field('to', 'To', input('to', F.to, 'type="date"'))}
      ${store.isAdmin ? field('user', 'User', select('user', users, F.user, '', 'All users')) : ''}
      ${field('action', 'Action', select('action', actions.map((a) => [a, a.replace(/_/g, ' ')]), F.action, '', 'All actions'))}
      ${field('delivery', 'Delivery ID contains', input('delivery', F.delivery, 'placeholder="DLV-…"'))}
    </div></div><div class="panel" id="tbl"></div>`;
  dataTable($('#tbl', host), {
    columns: activityColumns(), rows: shown, sort: { key: 'occurred_at', dir: 'desc' }, pageSize: 100,
    report: () => ({ title: 'Activity Log', fileName: 'activity-log', orientation: 'landscape', dateRange: `${fmtDate(F.from)} – ${fmtDate(F.to)}`,
      filters: [['User', store.isAdmin ? F.user || 'All' : 'Own activity'], ['Action', F.action ? F.action.replace(/_/g, ' ') : 'All'], ['Delivery', F.delivery]],
      kpis: [['Entries', num(shown.length)]] }),
  });
  $$('.filters input, .filters select', host).forEach((el) => el.addEventListener('change', () => { for (const k of Object.keys(F)) { const e = $(`[name=${k}]`, host); if (e) F[k] = e.value; } render(host, { refresh: true }); }));
}
