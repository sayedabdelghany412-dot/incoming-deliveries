// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Delivery details: three separate statuses, all transactions and the complete history.
import { getApi } from '../api.js';
import { store, empName, userName, loadAll } from '../store.js';
import { LABELS, esc, num, pct, label, badge, fmtDate, fmtTime, fmtDateTime } from '../util.js';
import { $, $$, pageHeader, dataTable, exportButtons, bindExport, toast, reasonDialog, modal, field, select } from '../ui.js';
import { receivingColumns, wmsColumns, discrepancyColumns, rescheduleColumns, activityColumns } from '../columns.js';
import { openReceiveDialog, openWmsDialog, openNotificationDialog, openArrivalDialog, openRescheduleDialog, openDiscrepancyDialog, reasonAction } from '../actions.js';

let tab = 'receiving';

export async function render(host, { params }) {
  const d = store.byId.get(params[0]);
  if (!d) { host.innerHTML = '<div class="panel"><h2>Delivery not found</h2><a href="#/deliveries">Back to All Deliveries</a></div>'; return; }
  const admin = store.isAdmin;
  const rcv = store.receiving.filter((x) => x.delivery_id === d.id);
  const wms = store.wms.filter((x) => x.delivery_id === d.id);
  const disc = store.discrepancies.filter((x) => x.delivery_id === d.id);
  const resch = store.reschedules.filter((x) => x.delivery_id === d.id);
  const notif = store.notifications.filter((x) => x.delivery_id === d.id);
  let activity = [];
  try { activity = await getApi().select('activity_log', { eq: { delivery_id: d.id }, order: 'occurred_at', ascending: false }); } catch (e) { console.warn(e); }

  const live = !d.is_cancelled;
  const btn = (id, text, cls = '', show = true) => (show ? `<button class="btn btn-sm ${cls}" data-act="${id}">${text}</button>` : '');
  const progress = (v, max) => `<div class="progress"><i class="${v > max ? 'over' : ''}" style="width:${Math.min(100, max ? (v * 100) / max : 0)}%"></i></div>`;

  host.innerHTML = `${pageHeader(`Delivery ${d.delivery_no}`, `${d.factory_name} · ${label('delivery_type', d.delivery_type)}${d.supplier_ref ? ' · Ref ' + d.supplier_ref : ''}`, exportButtons())}
    ${d.is_cancelled ? `<div class="notice bad"><b>Cancelled</b> on ${fmtDateTime(d.cancelled_at)} by ${esc(userName(d.cancelled_by))}: ${esc(d.cancel_reason)}</div>` : ''}
    ${d.needs_attention ? `<div class="notice bad"><b>Requires management attention:</b> ${esc(d.attention_note)}</div>` : ''}
    ${d.status_override ? `<div class="notice">Overall status manually set to <b>${esc(label('overall_status', d.status_override))}</b> (calculated: ${esc(label('overall_status', d.calculated_status))}). Reason: ${esc(d.status_override_reason)}</div>` : ''}
    ${d.closure_approved ? `<div class="notice info">Closure approved by management on ${fmtDateTime(d.closure_approved_at)} (${esc(userName(d.closure_approved_by))}): ${esc(d.closure_reason)}</div>` : ''}
    ${d.over_received_cartons > 0 ? `<div class="notice bad">Over-receiving: ${num(d.over_received_cartons)} cartons more than expected.</div>` : ''}
    <div class="status-trio">
      <div><span>Overall Delivery Status</span>${badge('overall_status', d.overall_status)}${d.is_overdue ? ' <span class="badge tone-bad">Overdue</span>' : ''}</div>
      <div><span>Physical Receiving Status</span>${badge('physical_status', d.physical_status)}<div class="small" style="margin-top:4px">${num(d.received_cartons)} of ${num(d.expected_cartons)} cartons · ${pct(d.receiving_pct)}</div>${progress(d.received_cartons, d.expected_cartons)}</div>
      <div><span>WMS Registration Status</span>${badge('wms_status', d.wms_status)}<div class="small" style="margin-top:4px">${num(d.registered_cartons)} of ${num(d.received_cartons)} received cartons registered · ${num(d.pending_wms_cartons)} pending</div>${progress(d.registered_cartons, d.received_cartons || 1)}</div>
    </div>
    <div class="panel no-print"><div style="display:flex;gap:6px;flex-wrap:wrap">
      ${btn('receive', '⇩ Record receiving', 'btn-primary', live && !d.closure_approved)}
      ${btn('wms', '⌨ Register in WMS', 'btn-primary', live && d.pending_wms_cartons > 0)}
      ${btn('arrive', 'Record arrival', '', live && !d.arrival_date && d.received_cartons === 0)}
      ${btn('notify', 'Update notification', '', live)}
      ${btn('disc', 'Record discrepancy', '', live)}
      ${btn('attention', d.needs_attention ? 'Clear attention flag' : 'Flag for management', '', live)}
      ${btn('edit', 'Edit details', '', admin && live)}
      ${btn('resched', 'Reschedule', '', admin && live)}
      ${btn('closure', 'Approve closure', '', admin && live && !d.closure_approved && d.received_cartons > 0 && d.received_cartons < d.expected_cartons)}
      ${btn('unclosure', 'Revoke closure', '', admin && d.closure_approved)}
      ${btn('override', 'Status override', '', admin && live)}
      ${btn('cleararrival', 'Clear arrival', '', admin && live && d.arrival_date && d.receiving_count === 0)}
      ${btn('cancel', 'Cancel delivery', 'btn-danger', admin && live && d.received_cartons === 0)}
      ${btn('restore', 'Reactivate delivery', '', admin && d.is_cancelled)}
    </div></div>
    <div class="grid g2">
      <div class="panel"><h2>Delivery Information</h2><dl class="kv">
        <dt>Delivery ID</dt><dd>${esc(d.delivery_no)}</dd>
        <dt>Factory / Branch</dt><dd><a href="#/factory/${d.factory_id}" dir="auto">${esc(d.factory_name)}</a></dd>
        <dt>Supplier reference</dt><dd>${esc(d.supplier_ref || '—')}</dd>
        <dt>Delivery type</dt><dd>${esc(label('delivery_type', d.delivery_type))}</dd>
        <dt>Description</dt><dd dir="auto">${esc(d.description || '—')}</dd>
        <dt>Notes</dt><dd dir="auto">${esc(d.notes || '—')}</dd>
        <dt>Created</dt><dd>${fmtDateTime(d.created_at)} by ${esc(userName(d.created_by))}${d.created_by_employee ? ' / ' + esc(empName(d.created_by_employee)) : ''}</dd>
        <dt>Last updated</dt><dd>${fmtDateTime(d.updated_at)} by ${esc(userName(d.updated_by))} (version ${d.version})</dd>
      </dl></div>
      <div class="panel"><h2>Schedule, Arrival &amp; Notification</h2><dl class="kv">
        <dt>Original expected date</dt><dd>${fmtDate(d.original_expected_date)}</dd>
        <dt>Current expected date</dt><dd>${fmtDate(d.current_expected_date)} ${d.expected_time ? fmtTime(d.expected_time) : ''}${d.reschedule_count ? ` <span class="badge tone-warn">Rescheduled ${d.reschedule_count}×</span>` : ''}</dd>
        <dt>Actual arrival</dt><dd>${d.actual_arrival_date ? `${fmtDate(d.actual_arrival_date)} ${fmtTime(d.arrival_time)}${d.arrival_recorded_by ? ' · ' + esc(empName(d.arrival_recorded_by)) : ''}` : '—'}</dd>
        <dt>Delay vs original</dt><dd>${d.delay_days_vs_original === null ? '—' : d.delay_days_vs_original > 0 ? `<span class="flag">${d.delay_days_vs_original} day(s) late</span>` : 'On time'}</dd>
        <dt>Notification</dt><dd>${badge('notification_status', d.notification_status)} ${d.notification_date ? fmtDate(d.notification_date) : ''} ${d.notified_by_name ? '· ' + esc(d.notified_by_name) : ''}</dd>
        <dt>Notification notes</dt><dd>${esc(d.notification_notes || '—')}</dd>
      </dl>
      <div class="calc-strip"><div>Expected<b>${num(d.expected_cartons)}</b></div><div>Received<b>${num(d.received_cartons)}</b></div><div>Remaining<b>${num(d.remaining_cartons)}</b></div>
        <div>Registered<b>${num(d.registered_cartons)}</b></div><div>Pending WMS<b>${num(d.pending_wms_cartons)}</b></div><div>Damaged<b>${num(d.damaged_cartons)}</b></div><div>Open discrepancies<b>${num(d.open_discrepancies)}</b></div></div></div>
    </div>
    <div class="panel">
      <div class="tabs no-print" role="tablist">
        ${[['receiving', `Physical Receiving (${rcv.length})`], ['wms', `WMS Registration (${wms.length})`], ['disc', `Discrepancies (${disc.length})`],
          ['resched', `Rescheduling (${resch.length})`], ['notif', `Notifications (${notif.length})`], ['activity', `Activity History (${activity.length})`]]
          .map(([k, l]) => `<button role="tab" data-tab="${k}" class="${tab === k ? 'active' : ''}">${l}</button>`).join('')}
      </div><div id="tab-body"></div></div>`;

  const voidBtn = (kind) => ({ key: '_v', label: '', nosort: true, noExport: true, render: (r) => (admin && !r.is_voided ? `<button class="btn btn-sm" data-void="${kind}" data-id="${r.id}">Void</button>` : '') });
  const notifCols = [
    { key: 'created_at', label: 'Recorded At', type: 'datetime' }, { key: 'status', label: 'Status', value: (r) => label('notification_status', r.status) },
    { key: 'notification_date', label: 'Notification Date', type: 'date' }, { key: 'notified_by', label: 'Notified By', value: (r) => empName(r.notified_by) },
    { key: 'notes', label: 'Notes' }, { key: 'created_by', label: 'User', value: (r) => userName(r.created_by) }];
  const tabs = {
    receiving: () => ({ columns: receivingColumns({ withDelivery: false, extra: [voidBtn('rcv')] }), rows: rcv, rowClass: (r) => (r.is_voided ? 'voided' : ''), sort: { key: 'created_at', dir: 'asc' } }),
    wms: () => ({ columns: wmsColumns({ withDelivery: false, extra: [voidBtn('wms')] }), rows: wms, rowClass: (r) => (r.is_voided ? 'voided' : ''), sort: { key: 'created_at', dir: 'asc' } }),
    disc: () => ({ columns: discrepancyColumns({ withDelivery: false }), rows: disc, onRowClick: (r) => openDiscrepancyDialog({ existing: r }), sort: { key: 'created_at', dir: 'desc' } }),
    resched: () => ({ columns: rescheduleColumns({ withDelivery: false }), rows: resch, sort: { key: 'changed_at', dir: 'asc' } }),
    notif: () => ({ columns: notifCols, rows: notif, sort: { key: 'created_at', dir: 'asc' } }),
    activity: () => ({ columns: activityColumns({ withDelivery: false }), rows: activity, sort: { key: 'occurred_at', dir: 'desc' } }),
  };
  const showTab = () => {
    $$('[data-tab]', host).forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    dataTable($('#tab-body', host), { ...tabs[tab](), pageSize: 25, search: false, empty: 'No records yet.' });
  };
  $$('[data-tab]', host).forEach((b) => (b.onclick = () => { tab = b.dataset.tab; showTab(); }));
  showTab();

  $('#tab-body', host).addEventListener('click', async (e) => {
    const b = e.target.closest('[data-void]'); if (!b) return;
    const isR = b.dataset.void === 'rcv';
    const r = await reasonDialog(`Void ${isR ? 'receiving' : 'WMS registration'} transaction`, 'The transaction stays in the history marked as VOIDED and no longer counts in the totals. Record a correct transaction afterwards if needed.', { okLabel: 'Void transaction', danger: true });
    if (!r) return;
    try { await getApi().rpc(isR ? 'void_receiving' : 'void_wms_registration', { p_txn_id: b.dataset.id, p_reason: r.reason }); toast('Transaction voided.'); await loadAll(); }
    catch (err) { toast(err.message, 'error'); }
  });

  const actions = {
    receive: () => openReceiveDialog(d), wms: () => openWmsDialog(d), arrive: () => openArrivalDialog(d), notify: () => openNotificationDialog(d),
    disc: () => openDiscrepancyDialog({ delivery: d }), resched: () => openRescheduleDialog(d), edit: () => (location.hash = `#/edit/${d.id}`),
    attention: async () => {
      if (d.needs_attention) { try { await getApi().rpc('set_attention', { p_id: d.id, p_flag: false, p_note: null }); toast('Attention flag cleared.'); await loadAll(); } catch (e) { toast(e.message, 'error'); } return; }
      const r = await reasonDialog('Flag for management attention', 'Describe what management needs to look at.', { okLabel: 'Flag delivery' });
      if (r) try { await getApi().rpc('set_attention', { p_id: d.id, p_flag: true, p_note: r.reason }); toast('Flagged for management attention.'); await loadAll(); } catch (e) { toast(e.message, 'error'); }
    },
    closure: () => reasonAction(d, { fn: 'approve_closure', title: 'Approve closure (management approval)', okLabel: 'Approve closure',
      message: `Only ${d.received_cartons} of ${d.expected_cartons} cartons were received. Approving closure documents that the remaining ${d.remaining_cartons} cartons will not arrive. A short-shipment discrepancy is recorded as approved. The delivery completes once all received cartons are registered in WMS.`, success: 'Closure approved.' }),
    unclosure: () => reasonAction(d, { fn: 'revoke_closure', title: 'Revoke closure approval', okLabel: 'Revoke', message: 'The delivery will again wait for the remaining cartons.', success: 'Closure approval revoked.' }),
    cancel: () => reasonAction(d, { fn: 'cancel_delivery', title: `Cancel ${d.delivery_no}`, okLabel: 'Cancel delivery', danger: true, message: 'The delivery and its history are kept, marked as Cancelled, and excluded from performance calculations.', success: 'Delivery cancelled.' }),
    restore: () => reasonAction(d, { fn: 'restore_cancelled_delivery', title: `Reactivate ${d.delivery_no}`, okLabel: 'Reactivate', message: 'The delivery becomes active again.', success: 'Delivery reactivated.' }),
    cleararrival: () => reasonAction(d, { fn: 'clear_arrival', title: 'Clear arrival record', okLabel: 'Clear arrival', danger: true, message: 'Use this only if the arrival was recorded by mistake.', success: 'Arrival cleared.' }),
    override: () => {
      const body = `<p>The overall status is normally calculated automatically. A manual override requires a documented reason and is recorded in the audit log. Choose “Automatic” to remove an override.</p>
        ${field('st', 'Overall status', select('st', Object.entries(LABELS.overall_status).filter(([k]) => k !== 'cancelled'), d.status_override || '', '', 'Automatic (calculated)'))}
        <label class="field"><span>Reason <b class="req">*</b></span><textarea name="reason" rows="3"></textarea></label>`;
      modal({ title: 'Manual status override', body, actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async (b) => {
        const st = $('[name=st]', b).value, reason = $('[name=reason]', b).value.trim();
        if (st && reason.length < 3) throw new Error('A documented reason is required.');
        await getApi().rpc('set_status_override', { p_id: d.id, p_version: d.version, p_status: st || null, p_reason: reason || null });
        toast('Status updated.'); await loadAll();
      } }] });
    },
  };
  $$('[data-act]', host).forEach((b) => (b.onclick = () => actions[b.dataset.act]()));

  // ---- export: full delivery record (6 worksheets in Excel)
  bindExport(host.querySelector('.page-actions'), () => {
    const sec = (title, sheetName, cols, rows) => {
      const c = cols.filter((x) => !x.noExport);
      return { title, sheetName, columns: c.map((x) => ({ label: x.label, type: x.type || 'text' })), rows: rows.map((r) => c.map((x) => (x.exportValue ? x.exportValue(r) : x.value ? x.value(r) : r[x.key]))) };
    };
    const summary = [['Delivery ID', d.delivery_no], ['Factory / Branch', d.factory_name], ['Supplier Reference', d.supplier_ref || ''], ['Delivery Type', label('delivery_type', d.delivery_type)],
      ['Original Expected Date', fmtDate(d.original_expected_date)], ['Current Expected Date', fmtDate(d.current_expected_date)], ['Expected Time', fmtTime(d.expected_time)],
      ['Actual Arrival', d.actual_arrival_date ? `${fmtDate(d.actual_arrival_date)} ${fmtTime(d.arrival_time)}` : ''], ['Expected Cartons', d.expected_cartons],
      ['Physically Received Cartons', d.received_cartons], ['Remaining Physical Cartons', d.remaining_cartons], ['Receiving %', pct(d.receiving_pct)],
      ['WMS Registered Cartons', d.registered_cartons], ['Pending WMS Registration', d.pending_wms_cartons],
      ['Overall Status', label('overall_status', d.overall_status)], ['Physical Receiving Status', label('physical_status', d.physical_status)], ['WMS Registration Status', label('wms_status', d.wms_status)],
      ['Notification Status', label('notification_status', d.notification_status)], ['Notified By', d.notified_by_name || ''], ['Damaged Cartons', d.damaged_cartons],
      ['Open Discrepancies', d.open_discrepancies], ['Description', d.description || ''], ['Notes', d.notes || ''],
      ['Cancelled', d.is_cancelled ? `Yes — ${d.cancel_reason}` : 'No'], ['Closure Approved', d.closure_approved ? `Yes — ${d.closure_reason}` : 'No']];
    return {
      title: `Delivery ${d.delivery_no}`, subtitle: `${d.factory_name} · ${label('delivery_type', d.delivery_type)}`, fileName: `delivery-${d.delivery_no}`, orientation: 'landscape',
      filters: [['Delivery', d.delivery_no]],
      kpis: [['Expected', num(d.expected_cartons)], ['Physically received', num(d.received_cartons)], ['Remaining', num(d.remaining_cartons)], ['WMS registered', num(d.registered_cartons)],
        ['Pending WMS', num(d.pending_wms_cartons)], ['Overall', label('overall_status', d.overall_status)], ['Physical', label('physical_status', d.physical_status)], ['WMS', label('wms_status', d.wms_status)]],
      sections: [
        { title: 'Delivery Summary', sheetName: 'Delivery Summary', columns: [{ label: 'Field' }, { label: 'Value' }], rows: summary },
        sec('Physical Receiving Transactions', 'Physical Receiving Transactions', receivingColumns({ withDelivery: false }), rcv),
        sec('WMS Registration Transactions', 'WMS Registration Transactions', wmsColumns({ withDelivery: false }), wms),
        sec('Discrepancies', 'Discrepancies', discrepancyColumns({ withDelivery: false }), disc),
        sec('Rescheduling History', 'Rescheduling History', rescheduleColumns({ withDelivery: false }), resch),
        sec('Notification History', 'Notification History', notifCols, notif),
        sec('Activity History', 'Activity History', activityColumns({ withDelivery: false }), activity),
      ],
    };
  });
}
