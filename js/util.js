// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Shared helpers: labels, formatting, dates, escaping.

export const APP = {
  name: 'INCOMING DELIVERIES CONTROL SYSTEM',
  owner: 'Sayed Abdelghany',
  copyright: 'Copyright © 2026 Sayed Abdelghany. All Rights Reserved.',
  version: '1.2.0',
  year: 2026,
};

export const LABELS = {
  delivery_type: { main_warehouse: 'Main Warehouse', ecommerce: 'Internet / E-commerce', material: 'Material' },
  physical_status: {
    not_arrived: 'Not Arrived', arrived_not_started: 'Arrived - Receiving Not Started',
    partially_received: 'Partially Received', fully_received: 'Fully Received',
  },
  wms_status: { not_registered: 'Not Registered', partially_registered: 'Partially Registered', fully_registered: 'Fully Registered' },
  overall_status: {
    planned: 'Planned', due_today: 'Due Today', delayed: 'Delayed', arrived_pending: 'Arrived - Receiving Pending',
    partially_received: 'Partially Received', received_wms_pending: 'Fully Received - WMS Pending',
    partially_registered: 'Partially Registered in WMS', under_review: 'Under Review', completed: 'Completed', cancelled: 'Cancelled',
  },
  notification_status: { not_notified: 'Not Notified', notified: 'Notified' },
  disc_type: {
    missing: 'Missing Cartons', extra: 'Extra Cartons', damaged: 'Damaged Cartons', over_receipt: 'Over-Receiving',
    short_shipment: 'Short Shipment (Expected vs Received)', other: 'Other Difference',
  },
  resolution_status: { open: 'Open', under_review: 'Under Review', resolved: 'Resolved', approved: 'Approved' },
  role: { admin: 'Administrator', employee: 'Warehouse Employee' },
  user_status: { pending: 'Pending approval', active: 'Active', disabled: 'Disabled', rejected: 'Rejected' },
};

const TONES = {
  // overall
  planned: 'gray', due_today: 'info', delayed: 'bad', arrived_pending: 'warn', partially_received: 'warn',
  received_wms_pending: 'warn', partially_registered: 'warn', under_review: 'bad', completed: 'good', cancelled: 'mute',
  // physical
  not_arrived: 'gray', arrived_not_started: 'warn', fully_received: 'good',
  // wms
  not_registered: 'gray', fully_registered: 'good',
  // notification
  not_notified: 'bad', notified: 'good',
  // discrepancies
  open: 'bad', resolved: 'good', approved: 'good',
  // users
  pending: 'warn', active: 'good', disabled: 'mute', rejected: 'bad',
};

export function label(group, code) {
  if (code === null || code === undefined || code === '') return '';
  return (LABELS[group] && LABELS[group][code]) || code;
}

export function badge(group, code) {
  if (!code) return '';
  return `<span class="badge tone-${TONES[code] || 'gray'}">${esc(label(group, code))}</span>`;
}

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const num = (v) => (v === null || v === undefined || v === '' ? '' : Number(v).toLocaleString('en-US'));
export const pct = (v) => (v === null || v === undefined ? '' : `${Number(v).toLocaleString('en-US', { maximumFractionDigits: 1 })}%`);

// ---- dates (all "today" logic uses the warehouse time zone from Settings) ----
let TZ = 'UTC';
export function setTimezone(tz) { TZ = tz || 'UTC'; }
export function getTimezone() { return TZ; }
export function deviceTimezone() { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } }

export function todayISO() {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
}
export function nowTime() {
  try { return new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()); }
  catch { return new Date().toTimeString().slice(0, 5); }
}
export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export function monthStart(iso) { return iso.slice(0, 8) + '01'; }
export function monthEnd(iso) {
  const d = new Date(iso.slice(0, 8) + '01T00:00:00Z'); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10);
}
export function daysBetween(a, b) { return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000); }

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(iso) {
  if (!iso) return '';
  const s = String(iso).slice(0, 10);
  const [y, m, d] = s.split('-');
  return `${d}-${MONTHS[Number(m) - 1]}-${y}`;
}
export function fmtTime(t) { return t ? String(t).slice(0, 5) : ''; }
export function fmtDateTime(ts) {
  if (!ts) return '';
  try {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
      .formatToParts(new Date(ts)).reduce((a, x) => ((a[x.type] = x.value), a), {});
    return `${fmtDate(`${p.year}-${p.month}-${p.day}`)} ${p.hour}:${p.minute}`;
  } catch { return String(ts); }
}
export function monthLabel(ym) { const [y, m] = ym.split('-'); return `${MONTHS[Number(m) - 1]} ${y}`; }
export function tsDateISO(ts) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ts)); }
  catch { return String(ts).slice(0, 10); }
}

export function inRange(iso, from, to) {
  if (!iso) return false;
  const d = String(iso).slice(0, 10);
  return (!from || d >= from) && (!to || d <= to);
}

export function sum(rows, key) { return rows.reduce((a, r) => a + (Number(typeof key === 'function' ? key(r) : r[key]) || 0), 0); }
export function groupBy(rows, keyFn) {
  const m = new Map();
  for (const r of rows) { const k = keyFn(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
  return m;
}
export function uniq(a) { return [...new Set(a)]; }
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
export const hasArabic = (s) => /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/.test(String(s ?? ''));
export function slug(s) { return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').slice(0, 60); }
export function stamp() { const d = todayISO(); return `${d}_${nowTime().replace(':', '')}`; }
