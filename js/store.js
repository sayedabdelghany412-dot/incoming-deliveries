// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// In-memory view of the cloud database for the current page session (re-loaded from the
// database on every change, on every device). Nothing here is persisted in the browser.
import { getApi } from './api.js';
import { setTimezone, todayISO, debounce, addDays, fmtDate } from './util.js';

const api = () => getApi();

export const store = {
  profile: null,
  user: null,
  loadedAt: null,
  overview: [], receiving: [], wms: [], discrepancies: [], reschedules: [], notifications: [],
  employees: [], factories: [], profiles: [], users: [], recentActivity: [], settings: {},
  byId: new Map(), empById: new Map(), facById: new Map(), profById: new Map(),
  listeners: new Set(),
  get isAdmin() { return this.profile && this.profile.role === 'admin' && this.profile.status === 'active'; },
  // account requests waiting for an administrator (empty for employees: they cannot see other users' requests)
  get pendingUsers() { return this.isAdmin ? this.users.filter((u) => u.status === 'pending') : []; },
  on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
  emit() { this.listeners.forEach((fn) => { try { fn(); } catch (e) { console.error(e); } }); },
};

export async function loadProfile(user) {
  store.user = user;
  const rows = await api().select('profiles', { eq: { id: user.id } });
  store.profile = rows[0] || null;
  return store.profile;
}

export async function loadAll() {
  const a = api();
  const [overview, receiving, wms, discrepancies, reschedules, notifications, employees, factories, profiles, settings] = await Promise.all([
    a.select('delivery_overview', { order: 'current_expected_date', ascending: false }),
    a.select('receiving_transactions', { order: 'created_at', ascending: false }),
    a.select('wms_registrations', { order: 'created_at', ascending: false }),
    a.select('discrepancies', { order: 'created_at', ascending: false }),
    a.select('reschedule_history', { order: 'changed_at', ascending: false }),
    a.select('notification_records', { order: 'created_at', ascending: false }),
    a.select('employees', { order: 'name' }),
    a.select('factories', { order: 'name' }),
    a.select('profiles', { order: 'created_at' }),
    a.select('system_settings', { order: 'key', pk: 'key' }),
  ]);
  Object.assign(store, { overview, receiving, wms, discrepancies, reschedules, notifications, employees, factories, profiles });
  store.settings = Object.fromEntries(settings.map((s) => [s.key, s.value]));
  setTimezone(store.settings.timezone || 'UTC');
  store.byId = new Map(overview.map((d) => [d.id, d]));
  store.empById = new Map(employees.map((e) => [e.id, e]));
  store.facById = new Map(factories.map((f) => [f.id, f]));
  store.profById = new Map(profiles.map((p) => [p.id, p]));
  const me = profiles.find((p) => store.user && p.id === store.user.id);
  if (me) store.profile = me;
  // administrators: full user list incl. e-mail confirmation (needs sql/04_user_approval.sql; falls back to profiles)
  store.users = profiles.map((p) => ({ ...p, email_confirmed: null, last_sign_in_at: null }));
  if (store.isAdmin) {
    try { store.users = await a.rpc('admin_user_list'); } catch (e) { console.warn('admin_user_list unavailable:', e.message); }
  }
  // newest activity for the dashboard (admins: everyone's, employees: their own - enforced by the database)
  try { store.recentActivity = await a.select('activity_log', { order: 'occurred_at', ascending: false, limit: 8 }); } catch { store.recentActivity = []; }
  store.loadedAt = new Date();
  store.emit();
}

let unsub = null;
export function startLiveUpdates(onStatus) {
  stopLiveUpdates();
  const refresh = debounce(async () => {
    try { await loadAll(); onStatus && onStatus('ok'); } catch (e) { onStatus && onStatus('error', e); }
  }, 700);
  unsub = api().subscribe(refresh);
  // safety net: also refresh every 2 minutes and when the tab becomes visible again
  const t = setInterval(refresh, 120000);
  const vis = () => { if (document.visibilityState === 'visible') refresh(); };
  document.addEventListener('visibilitychange', vis);
  const prev = unsub;
  unsub = () => { prev && prev(); clearInterval(t); document.removeEventListener('visibilitychange', vis); };
}
export function stopLiveUpdates() { if (unsub) unsub(); unsub = null; }

// ---------------------------------------------------------------- lookups
export const empName = (id) => (id && store.empById.get(id) ? store.empById.get(id).name : '');
export const facName = (id) => (id && store.facById.get(id) ? store.facById.get(id).name : '');
export const userName = (id) => {
  if (!id) return '';
  const p = store.profById.get(id);
  return p ? (p.full_name || p.email) : '';
};
export const activeEmployees = () => store.employees.filter((e) => e.is_active);
export const activeFactories = () => store.factories.filter((f) => f.is_active);

// ---------------------------------------------------------------- alerts / action required
export function computeAlerts() {
  const today = todayISO();
  const out = [];
  const add = (d, kind, severity, text) => out.push({ delivery: d, kind, severity, text });
  for (const d of store.overview) {
    if (d.is_cancelled) continue;
    if (d.needs_attention) add(d, 'attention', 3, `Management attention: ${d.attention_note || ''}`);
    if (d.is_overdue) add(d, 'overdue', 3, d.received_cartons > 0
      ? `Overdue: only ${d.received_cartons} of ${d.expected_cartons} cartons received (expected ${fmtDate(d.current_expected_date)})`
      : `Overdue: expected ${fmtDate(d.current_expected_date)}, not arrived`);
    if (d.current_expected_date === today && d.physical_status === 'not_arrived') add(d, 'today', 1, 'Expected today');
    if (d.notification_status === 'not_notified' && d.current_expected_date <= addDays(today, 1) && d.physical_status === 'not_arrived')
      add(d, 'not_notified', 2, d.current_expected_date === today ? 'Expected today but not notified' : 'Not notified (due soon or overdue)');
    if (d.pending_wms_cartons > 0 && d.physical_complete) add(d, 'wms_pending', 2, `Physically received but ${d.pending_wms_cartons} cartons not registered in WMS`);
    else if (d.pending_wms_cartons > 0) add(d, 'wms_pending', 1, `${d.pending_wms_cartons} received cartons not yet registered in WMS`);
    if (d.physical_status === 'partially_received' && !d.closure_approved) add(d, 'partial', 1, `Partially received: ${d.received_cartons}/${d.expected_cartons} (${d.remaining_cartons} remaining)`);
    if (d.wms_status === 'partially_registered') add(d, 'partial_wms', 1, `Partially registered in WMS: ${d.registered_cartons}/${d.received_cartons}`);
    if (d.open_discrepancies > 0) add(d, 'discrepancy', 2, `${d.open_discrepancies} open quantity discrepanc${d.open_discrepancies > 1 ? 'ies' : 'y'}`);
    if (d.physical_status === 'arrived_not_started' && d.actual_arrival_date && d.actual_arrival_date < today)
      add(d, 'missing_info', 2, 'Arrived but no receiving transaction recorded');
    if (d.physical_status !== 'not_arrived' && d.notification_status === 'not_notified') add(d, 'missing_info', 1, 'Arrived without notification record');
    if (d.reschedule_count > 0 && d.physical_status === 'not_arrived') add(d, 'rescheduled', 0, `Rescheduled ${d.reschedule_count}× (original ${fmtDate(d.original_expected_date)})`);
    if (d.calculated_status === 'under_review' || (d.physical_status === 'partially_received' && d.is_overdue && !d.closure_approved && d.received_cartons > 0))
      add(d, 'approval', 2, 'Pending management approval / review');
  }
  return out.sort((a, b) => b.severity - a.severity || String(a.delivery.current_expected_date).localeCompare(String(b.delivery.current_expected_date)));
}

export const ALERT_KINDS = {
  overdue: 'Overdue deliveries', today: 'Expected today', not_notified: 'Not notified', wms_pending: 'Received but not registered in WMS',
  partial: 'Partially received', partial_wms: 'Partially registered in WMS', discrepancy: 'Quantity discrepancies',
  missing_info: 'Missing information', rescheduled: 'Rescheduled deliveries', approval: 'Pending management approval',
  attention: 'Requires management attention',
};
