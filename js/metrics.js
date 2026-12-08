// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Performance calculations (always from database records; cancelled deliveries excluded).
import { store, facName, empName } from './store.js';
import { inRange, todayISO, sum, groupBy } from './util.js';

// definitions are shown in the UI and the documentation
export const SUPPLIER_DEFS = [
  'Period = deliveries whose ORIGINAL expected date falls in the selected range (original supplier commitment). Cancelled deliveries are excluded.',
  'On-time = first physical arrival on or before the original expected date.',
  'Late = arrived after the original date, or not arrived and the original date has passed.',
  'Average delay = average days late across arrived deliveries (on-time counts as 0).',
  'Reliability % = on-time ÷ (on-time + late) × 100.',
];

export function supplierPerformance({ from, to, type = '', factory = '' } = {}) {
  const today = todayISO();
  const rows = store.overview.filter((d) => !d.is_cancelled && inRange(d.original_expected_date, from, to)
    && (!type || d.delivery_type === type) && (!factory || d.factory_id === factory));
  const discBy = groupBy(store.discrepancies, (x) => x.delivery_id);
  return [...groupBy(rows, (d) => d.factory_id).entries()].map(([id, ds]) => {
    const arrived = ds.filter((d) => d.actual_arrival_date);
    const onTime = arrived.filter((d) => d.actual_arrival_date <= d.original_expected_date).length;
    const lateArrived = arrived.length - onTime;
    const lateOpen = ds.filter((d) => !d.actual_arrival_date && d.original_expected_date < today).length;
    const late = lateArrived + lateOpen;
    const delays = arrived.map((d) => Math.max(0, d.delay_days_vs_original || 0));
    const discs = ds.flatMap((d) => discBy.get(d.id) || []);
    return {
      factory_id: id, factory: facName(id), planned: ds.length, received: ds.filter((d) => d.received_cartons > 0).length,
      fully_received: ds.filter((d) => d.physical_complete).length, on_time: onTime, late,
      avg_delay: delays.length ? Math.round((delays.reduce((a, b) => a + b, 0) / delays.length) * 10) / 10 : null,
      reliability: onTime + late ? Math.round((onTime * 1000) / (onTime + late)) / 10 : null,
      expected_cartons: sum(ds, 'expected_cartons'), received_cartons: sum(ds, 'received_cartons'),
      discrepancies: discs.length, discrepancy_cartons: sum(discs, 'quantity'), rescheduled: ds.filter((d) => d.reschedule_count > 0).length,
    };
  }).sort((a, b) => b.planned - a.planned);
}

export const supplierColumns = () => [
  { key: 'factory', label: 'Factory / Branch', render: (r) => `<a href="#/factory/${r.factory_id}" dir="auto">${r.factory.replace(/</g, '&lt;')}</a>` },
  { key: 'planned', label: 'Planned', type: 'num', total: true },
  { key: 'received', label: 'Received', type: 'num', total: true },
  { key: 'on_time', label: 'On-Time', type: 'num', total: true },
  { key: 'late', label: 'Late', type: 'num', total: true },
  { key: 'avg_delay', label: 'Avg Delay (days)', type: 'num' },
  { key: 'reliability', label: 'Reliability %', type: 'pct' },
  { key: 'expected_cartons', label: 'Expected Cartons', type: 'num', total: true },
  { key: 'received_cartons', label: 'Received Cartons', type: 'num', total: true },
  { key: 'discrepancies', label: 'Discrepancies', type: 'num', total: true },
  { key: 'discrepancy_cartons', label: 'Discrepancy Cartons', type: 'num', total: true },
  { key: 'rescheduled', label: 'Rescheduled', type: 'num', total: true, hideSm: true },
];

export function employeePerformance({ from, to, emp = '' } = {}) {
  const live = (x) => { const d = store.byId.get(x.delivery_id); return !x.is_voided && d && !d.is_cancelled; };
  const rcv = store.receiving.filter((x) => live(x) && inRange(x.arrival_date, from, to) && (!emp || x.received_by === emp));
  const wms = store.wms.filter((x) => live(x) && inRange(x.registration_date, from, to) && (!emp || x.registered_by === emp));
  const ids = new Set([...rcv.map((x) => x.received_by), ...wms.map((x) => x.registered_by)]);
  return [...ids].map((id) => {
    const r = rcv.filter((x) => x.received_by === id), w = wms.filter((x) => x.registered_by === id);
    const days = new Set([...r.map((x) => x.arrival_date), ...w.map((x) => x.registration_date)]);
    return {
      employee_id: id, employee: empName(id), department: store.empById.get(id)?.department || '',
      receiving_txns: r.length, cartons_received: sum(r, 'cartons_received'), damaged_reported: sum(r, 'damaged_cartons'),
      wms_txns: w.length, cartons_registered: sum(w, 'cartons_registered'),
      deliveries: new Set([...r.map((x) => x.delivery_id), ...w.map((x) => x.delivery_id)]).size, active_days: days.size,
    };
  }).sort((a, b) => b.cartons_received + b.cartons_registered - (a.cartons_received + a.cartons_registered));
}

export const employeeColumns = () => [
  { key: 'employee', label: 'Employee', render: (r) => `<a href="#/employee/${r.employee_id}" dir="auto">${r.employee.replace(/</g, '&lt;')}</a>` },
  { key: 'department', label: 'Department', hideSm: true },
  { key: 'deliveries', label: 'Deliveries Handled', type: 'num', total: true },
  { key: 'receiving_txns', label: 'Receiving Txns', type: 'num', total: true },
  { key: 'cartons_received', label: 'Cartons Received', type: 'num', total: true },
  { key: 'damaged_reported', label: 'Damaged Reported', type: 'num', total: true, hideSm: true },
  { key: 'wms_txns', label: 'WMS Txns', type: 'num', total: true },
  { key: 'cartons_registered', label: 'Cartons Registered', type: 'num', total: true },
  { key: 'active_days', label: 'Active Days', type: 'num' },
];

export function employeeDaily({ from, to, emp = '' } = {}) {
  const map = new Map();
  const add = (date, k, v) => { if (!map.has(date)) map.set(date, { date, receiving_txns: 0, cartons_received: 0, wms_txns: 0, cartons_registered: 0 }); const o = map.get(date); o[k] += v; };
  for (const x of store.receiving) if (!x.is_voided && inRange(x.arrival_date, from, to) && (!emp || x.received_by === emp)) { add(x.arrival_date, 'receiving_txns', 1); add(x.arrival_date, 'cartons_received', x.cartons_received); }
  for (const x of store.wms) if (!x.is_voided && inRange(x.registration_date, from, to) && (!emp || x.registered_by === emp)) { add(x.registration_date, 'wms_txns', 1); add(x.registration_date, 'cartons_registered', x.cartons_registered); }
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}
