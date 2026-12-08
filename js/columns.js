// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Shared table column definitions (screen + export use the same definitions, so exports match the screen).
import { label, badge, esc } from './util.js';
import { empName, userName, store } from './store.js';

const L = (group, key) => ({ render: (r) => badge(group, r[key]), exportValue: (r) => label(group, r[key]) });

export const deliveryColumns = () => [
  { key: 'delivery_no', label: 'Delivery ID', render: (r) => `<a href="#/delivery/${r.id}"><b>${esc(r.delivery_no)}</b></a>${r.needs_attention ? ' <span class="flag" title="Requires management attention">!</span>' : ''}` },
  { key: 'factory_name', label: 'Factory / Branch', render: (r) => `<span dir="auto">${esc(r.factory_name)}</span>` },
  { key: 'delivery_type', label: 'Delivery Type', value: (r) => label('delivery_type', r.delivery_type), hideSm: true },
  { key: 'original_expected_date', label: 'Original Expected', type: 'date', hideSm: true },
  { key: 'current_expected_date', label: 'Current Expected', type: 'date' },
  { key: 'actual_arrival_date', label: 'Actual Arrival', type: 'date', hideSm: true },
  { key: 'expected_cartons', label: 'Expected', type: 'num', total: true },
  { key: 'received_cartons', label: 'Phys. Received', type: 'num', total: true },
  { key: 'remaining_cartons', label: 'Remaining Phys.', type: 'num', total: true, hideSm: true },
  { key: 'physical_status', label: 'Physical Status', ...L('physical_status', 'physical_status') },
  { key: 'registered_cartons', label: 'WMS Registered', type: 'num', total: true },
  { key: 'pending_wms_cartons', label: 'Pending WMS', type: 'num', total: true },
  { key: 'wms_status', label: 'WMS Status', ...L('wms_status', 'wms_status') },
  { key: 'notification_status', label: 'Notification', ...L('notification_status', 'notification_status'), hideSm: true },
  { key: 'last_received_by', label: 'Received By', hideSm: true },
  { key: 'overall_status', label: 'Overall Status', ...L('overall_status', 'overall_status') },
];

export const deliveryRowClass = (r) => (r.is_overdue || r.open_discrepancies > 0 ? 'row-bad' : r.pending_wms_cartons > 0 ? 'row-warn' : '');

const dNo = (r) => store.byId.get(r.delivery_id)?.delivery_no || '';
const dLink = (r) => `<a href="#/delivery/${r.delivery_id}">${esc(dNo(r))}</a>`;
const voidCell = (r) => (r.is_voided ? `<span class="badge tone-mute" style="text-decoration:none" title="${esc(r.void_reason)}">Voided</span>` : '<span class="badge tone-good">Valid</span>');

export const receivingColumns = ({ withDelivery = true, extra = [] } = {}) => [
  { key: 'txn_no', label: 'Receiving Txn ID' },
  ...(withDelivery ? [{ key: 'delivery_id', label: 'Delivery ID', value: dNo, render: dLink },
    { key: 'factory', label: 'Factory / Branch', value: (r) => store.byId.get(r.delivery_id)?.factory_name || '', hideSm: true }] : []),
  { key: 'arrival_date', label: 'Arrival Date', type: 'date' },
  { key: 'arrival_time', label: 'Time', type: 'time' },
  { key: 'received_by', label: 'Received By', value: (r) => empName(r.received_by) },
  { key: 'cartons_received', label: 'Cartons Received', type: 'num', total: true, value: (r) => (r.is_voided ? 0 : r.cartons_received), render: (r) => String(r.cartons_received) },
  { key: 'damaged_cartons', label: 'Damaged', type: 'num', total: true, value: (r) => (r.is_voided ? 0 : r.damaged_cartons) },
  { key: 'missing_cartons', label: 'Missing', type: 'num', total: true, value: (r) => (r.is_voided ? 0 : r.missing_cartons) },
  { key: 'extra_cartons', label: 'Extra', type: 'num', total: true, value: (r) => (r.is_voided ? 0 : r.extra_cartons) },
  { key: 'notes', label: 'Notes', hideSm: true },
  { key: 'created_at', label: 'Created At', type: 'datetime', hideSm: true },
  { key: 'is_voided', label: 'Validity', render: voidCell, exportValue: (r) => (r.is_voided ? `VOIDED: ${r.void_reason}` : 'Valid') },
  ...extra,
];

export const wmsColumns = ({ withDelivery = true, extra = [] } = {}) => [
  { key: 'txn_no', label: 'Registration Txn ID' },
  ...(withDelivery ? [{ key: 'delivery_id', label: 'Delivery ID', value: dNo, render: dLink },
    { key: 'factory', label: 'Factory / Branch', value: (r) => store.byId.get(r.delivery_id)?.factory_name || '', hideSm: true }] : []),
  { key: 'registration_date', label: 'Registration Date', type: 'date' },
  { key: 'registration_time', label: 'Time', type: 'time' },
  { key: 'registered_by', label: 'Registered By', value: (r) => empName(r.registered_by) },
  { key: 'cartons_registered', label: 'Cartons Registered', type: 'num', total: true, value: (r) => (r.is_voided ? 0 : r.cartons_registered), render: (r) => String(r.cartons_registered) },
  { key: 'wms_reference', label: 'WMS / ERP Ref.' },
  { key: 'receiving_txn_id', label: 'Linked Receiving', value: (r) => store.receiving.find((t) => t.id === r.receiving_txn_id)?.txn_no || '', hideSm: true },
  { key: 'notes', label: 'Notes', hideSm: true },
  { key: 'created_at', label: 'Created At', type: 'datetime', hideSm: true },
  { key: 'is_voided', label: 'Validity', render: voidCell, exportValue: (r) => (r.is_voided ? `VOIDED: ${r.void_reason}` : 'Valid') },
  ...extra,
];

export const discrepancyColumns = ({ withDelivery = true } = {}) => [
  { key: 'disc_no', label: 'Discrepancy ID' },
  ...(withDelivery ? [{ key: 'delivery_id', label: 'Delivery ID', value: dNo, render: dLink },
    { key: 'factory', label: 'Factory / Branch', value: (r) => store.byId.get(r.delivery_id)?.factory_name || '', hideSm: true }] : []),
  { key: 'disc_type', label: 'Type', value: (r) => label('disc_type', r.disc_type) },
  { key: 'quantity', label: 'Cartons', type: 'num', total: true },
  { key: 'description', label: 'Notes', render: (r) => `<span dir="auto">${esc(r.description || '')}</span>` },
  { key: 'responsible_employee', label: 'Responsible', value: (r) => empName(r.responsible_employee), hideSm: true },
  { key: 'resolution_status', label: 'Resolution', render: (r) => badge('resolution_status', r.resolution_status), exportValue: (r) => label('resolution_status', r.resolution_status) },
  { key: 'resolution_date', label: 'Resolution Date', type: 'datetime', hideSm: true },
  { key: 'approved_by_name', label: 'Approved By', hideSm: true },
  { key: 'created_at', label: 'Recorded', type: 'datetime', hideSm: true },
  { key: 'photos', label: 'Photos', value: (r) => (r.photo_paths || []).length || '', hideSm: true },
];

export const rescheduleColumns = ({ withDelivery = true } = {}) => [
  ...(withDelivery ? [{ key: 'delivery_id', label: 'Delivery ID', value: dNo, render: dLink }] : []),
  { key: 'original_date', label: 'Original Date', type: 'date' },
  { key: 'previous_date', label: 'Previous Scheduled', type: 'date' },
  { key: 'new_date', label: 'New Scheduled', type: 'date' },
  { key: 'reason', label: 'Reason' },
  { key: 'changed_by', label: 'Changed By', value: (r) => [userName(r.changed_by), empName(r.changed_by_employee)].filter(Boolean).join(' / ') },
  { key: 'changed_at', label: 'Change Date & Time', type: 'datetime' },
];

export const activityColumns = ({ withDelivery = true } = {}) => [
  { key: 'occurred_at', label: 'Date & Time', type: 'datetime' },
  { key: 'user_name', label: 'User' },
  { key: 'action', label: 'Action', value: (r) => r.action.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) },
  ...(withDelivery ? [{ key: 'delivery_no', label: 'Delivery ID', render: (r) => (r.delivery_id ? `<a href="#/delivery/${r.delivery_id}">${esc(r.delivery_no || '')}</a>` : '') }] : []),
  { key: 'details', label: 'Details', render: (r) => `<span dir="auto">${esc(r.details || '')}</span>` },
  { key: 'previous_value', label: 'Previous Value', value: (r) => compact(r.previous_value), render: (r) => `<code class="small">${esc(compact(r.previous_value))}</code>`, hideSm: true },
  { key: 'new_value', label: 'New Value', value: (r) => compact(r.new_value), render: (r) => `<code class="small">${esc(compact(r.new_value))}</code>`, hideSm: true },
];
function compact(v) {
  if (!v) return '';
  const skip = new Set(['id', 'created_at', 'updated_at', 'created_by', 'updated_by', 'version', 'factory_id']);
  return Object.entries(v).filter(([k, x]) => !skip.has(k) && x !== null && x !== '').map(([k, x]) => `${k}: ${typeof x === 'object' ? JSON.stringify(x) : x}`).join('; ').slice(0, 220);
}
