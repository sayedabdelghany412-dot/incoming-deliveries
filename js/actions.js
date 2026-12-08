// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Operational dialogs shared by several pages. Every save goes to a database function which
// re-validates everything server-side (quantities, roles, versions) and writes the audit log.
import { getApi } from './api.js';
import { store, loadAll, activeEmployees, activeFactories } from './store.js';
import { LABELS, esc, num, pct, todayISO, nowTime, label, fmtDate } from './util.js';
import { $, modal, toast, field, input, textarea, select, formData, intVal, reasonDialog } from './ui.js';

const rpc = (fn, args) => getApi().rpc(fn, args);
async function done(msg) { toast(msg); await loadAll(); }

export const empOptions = (includeId) => store.employees.filter((e) => e.is_active || e.id === includeId).map((e) => [e.id, e.name + (e.is_active ? '' : ' (inactive)')]);
const myEmp = () => (store.profile && store.profile.employee_id && store.empById.get(store.profile.employee_id)?.is_active ? store.profile.employee_id : '');
const typeOptions = Object.entries(LABELS.delivery_type);

function deliveryOptions(rows) {
  return rows.map((d) => [d.id, `${d.delivery_no} · ${d.factory_name} · ${d.expected_cartons} ctn${d.supplier_ref ? ' · ' + d.supplier_ref : ''}`]);
}
function noEmployeesNotice() {
  return activeEmployees().length ? '' : `<div class="notice bad">No active employees exist yet. ${store.isAdmin ? 'Add employees on the Employees page first.' : 'Ask an administrator to add employees.'}</div>`;
}

// ---------------------------------------------------------------- Physical receiving
export function openReceiveDialog(delivery) {
  const open = store.overview.filter((d) => !d.is_cancelled && !d.closure_approved && d.received_cartons < d.expected_cartons)
    .sort((a, b) => a.current_expected_date.localeCompare(b.current_expected_date));
  const body = document.createElement('div');
  body.innerHTML = `${noEmployeesNotice()}
    <div class="form-grid">
      ${field('delivery_id', 'Delivery', delivery ? `<input value="${esc(delivery.delivery_no + ' · ' + delivery.factory_name)}" readonly><input type="hidden" name="delivery_id" value="${delivery.id}">`
        : select('delivery_id', deliveryOptions(open), '', 'required'), { req: true, cls: 'wide' })}
    </div>
    <div class="calc-strip" id="rc-calc"></div>
    <div class="form-grid">
      ${field('arrival_date', 'Actual arrival date', input('arrival_date', todayISO(), 'type="date" required'), { req: true })}
      ${field('arrival_time', 'Actual arrival time', input('arrival_time', nowTime(), 'type="time" required'), { req: true })}
      ${field('received_by', 'Received by', select('received_by', empOptions(), myEmp(), 'required'), { req: true })}
      ${field('cartons', 'Cartons received (this transaction)', input('cartons', '', 'type="number" min="0" step="1" inputmode="numeric" required'), { req: true, hint: 'Include damaged cartons in this number.' })}
      ${field('damaged', 'Damaged cartons', input('damaged', '0', 'type="number" min="0" step="1" inputmode="numeric"'))}
      ${field('missing', 'Missing cartons', input('missing', '0', 'type="number" min="0" step="1" inputmode="numeric"'), { hint: 'Listed on the document but not delivered.' })}
      ${field('extra', 'Extra cartons', input('extra', '0', 'type="number" min="0" step="1" inputmode="numeric"'), { hint: 'Delivered but not on the document.' })}
      ${field('notes', 'Receiving notes', textarea('notes'), { cls: 'wide' })}
    </div>
    <p class="small muted">Recording physical receiving does <b>not</b> register anything in WMS. WMS registration is a separate step.</p>`;
  const calc = () => {
    const id = $('[name=delivery_id]', body).value;
    const d = store.byId.get(id);
    const box = $('#rc-calc', body);
    if (!d) { box.innerHTML = ''; return; }
    const n = parseInt($('[name=cartons]', body).value || '0', 10) || 0;
    const after = d.received_cartons + n;
    box.innerHTML = `<div>Expected<b>${num(d.expected_cartons)}</b></div><div>Received so far<b>${num(d.received_cartons)}</b></div>
      <div>Remaining<b>${num(d.remaining_cartons)}</b></div><div>After this<b>${num(after)} (${pct(after * 100 / d.expected_cartons)})</b></div>
      ${after > d.expected_cartons ? `<div class="flag" style="background:var(--bad-bg)">Over-receiving<b>+${num(after - d.expected_cartons)}</b></div>` : ''}`;
  };
  body.addEventListener('input', calc); body.addEventListener('change', calc); setTimeout(calc);
  modal({
    title: 'Record Physical Receiving', body, wide: true,
    actions: [{ label: 'Cancel' }, {
      label: 'Save receiving', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (!f.delivery_id) throw new Error('Select a delivery.');
        if (!f.received_by) throw new Error('Select the employee who received the cartons.');
        if (!f.arrival_date || !f.arrival_time) throw new Error('Arrival date and time are required.');
        const cartons = intVal(f.cartons, 'Cartons received');
        const damaged = intVal(f.damaged, 'Damaged cartons', { required: false });
        const missing = intVal(f.missing, 'Missing cartons', { required: false });
        const extra = intVal(f.extra, 'Extra cartons', { required: false });
        if (damaged > cartons) throw new Error('Damaged cartons cannot be more than cartons received.');
        const d = store.byId.get(f.delivery_id);
        if (d && d.received_cartons + cartons > d.expected_cartons) {
          if (!confirm(`This makes ${d.received_cartons + cartons} cartons received against ${d.expected_cartons} expected.\nIt will be saved and flagged as an over-receiving discrepancy. Continue?`)) return false;
        }
        const r = await rpc('record_receiving', { p_delivery_id: f.delivery_id, p_arrival_date: f.arrival_date, p_arrival_time: f.arrival_time,
          p_received_by: f.received_by, p_cartons: cartons, p_damaged: damaged, p_missing: missing, p_extra: extra, p_notes: f.notes || null });
        await done(`${r.txn_no} saved: ${cartons} cartons received (total ${r.total_received} of ${r.expected_cartons}).`);
      },
    }],
  });
}

// ---------------------------------------------------------------- Mark arrival
export function openArrivalDialog(d) {
  modal({
    title: `Record arrival · ${d.delivery_no}`,
    body: `${noEmployeesNotice()}<p class="muted small">Use this when the delivery is at the dock but counting/receiving has not started yet.</p><div class="form-grid">
      ${field('date', 'Arrival date', input('date', todayISO(), 'type="date"'), { req: true })}
      ${field('time', 'Arrival time', input('time', nowTime(), 'type="time"'), { req: true })}
      ${field('emp', 'Recorded by', select('emp', empOptions(), myEmp()), { req: true })}
      ${field('notes', 'Notes', textarea('notes'), { cls: 'wide' })}</div>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save arrival', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (!f.emp) throw new Error('Select an employee.');
        await rpc('mark_arrived', { p_id: d.id, p_date: f.date, p_time: f.time, p_employee: f.emp, p_notes: f.notes || null });
        await done(`Arrival recorded for ${d.delivery_no}.`);
      },
    }],
  });
}

// ---------------------------------------------------------------- WMS registration
export function openWmsDialog(delivery) {
  const open = store.overview.filter((d) => !d.is_cancelled && d.pending_wms_cartons > 0)
    .sort((a, b) => String(a.first_receipt_date).localeCompare(String(b.first_receipt_date)));
  const body = document.createElement('div');
  body.innerHTML = `${noEmployeesNotice()}<div class="form-grid">
      ${field('delivery_id', 'Delivery', delivery ? `<input value="${esc(delivery.delivery_no + ' · ' + delivery.factory_name)}" readonly><input type="hidden" name="delivery_id" value="${delivery.id}">`
        : select('delivery_id', deliveryOptions(open), '', 'required'), { req: true, cls: 'wide' })}</div>
    <div class="calc-strip" id="wm-calc"></div>
    <div class="form-grid">
      ${field('date', 'Registration date', input('date', todayISO(), 'type="date" required'), { req: true })}
      ${field('time', 'Registration time', input('time', nowTime(), 'type="time" required'), { req: true })}
      ${field('registered_by', 'Registered by', select('registered_by', empOptions(), myEmp(), 'required'), { req: true })}
      ${field('cartons', 'Cartons registered in WMS', input('cartons', '', 'type="number" min="1" step="1" inputmode="numeric" required'), { req: true })}
      ${field('reference', 'WMS / ERP reference number', input('reference', '', 'maxlength="50" pattern="[A-Za-z0-9][A-Za-z0-9 ._/#-]*"'), { hint: 'Letters, numbers, space . _ / # -' })}
      ${field('rcv', 'Link to receiving transaction (optional)', '<select name="rcv"></select>')}
      ${field('notes', 'Registration notes', textarea('notes'), { cls: 'wide' })}
    </div>`;
  const calc = (e) => {
    const d = store.byId.get($('[name=delivery_id]', body).value);
    const box = $('#wm-calc', body);
    if (!d) { box.innerHTML = ''; return; }
    box.innerHTML = `<div>Expected<b>${num(d.expected_cartons)}</b></div><div>Physically received<b>${num(d.received_cartons)}</b></div>
      <div>Already registered<b>${num(d.registered_cartons)}</b></div><div style="background:var(--warn-bg)">Available to register<b>${num(d.pending_wms_cartons)}</b></div>`;
    $('[name=cartons]', body).max = d.pending_wms_cartons;
    if (!e || e.target.name === 'delivery_id') {
      const txs = store.receiving.filter((t) => t.delivery_id === d.id && !t.is_voided);
      $('[name=rcv]', body).innerHTML = '<option value="">— Any unregistered quantity —</option>' + txs.map((t) => {
        const used = store.wms.filter((w) => w.receiving_txn_id === t.id && !w.is_voided).reduce((a, w) => a + w.cartons_registered, 0);
        return `<option value="${t.id}" ${used >= t.cartons_received ? 'disabled' : ''}>${esc(t.txn_no)} · ${fmtDate(t.arrival_date)} · ${t.cartons_received} ctn (${t.cartons_received - used} free)</option>`;
      }).join('');
    }
  };
  body.addEventListener('change', calc); setTimeout(calc);
  modal({
    title: 'Record WMS Registration', body, wide: true,
    actions: [{ label: 'Cancel' }, {
      label: 'Save registration', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (!f.delivery_id) throw new Error('Select a delivery.');
        if (!f.registered_by) throw new Error('Select the employee who registered the cartons.');
        const cartons = intVal(f.cartons, 'Cartons registered', { min: 1 });
        const d = store.byId.get(f.delivery_id);
        if (d && cartons > d.pending_wms_cartons) throw new Error(`Only ${d.pending_wms_cartons} physically received cartons are waiting for WMS registration.`);
        if (f.reference && !/^[A-Za-z0-9][A-Za-z0-9 ._/#-]{0,49}$/.test(f.reference)) throw new Error('WMS reference may contain only letters, numbers, space . _ / # - (max 50).');
        const r = await rpc('record_wms_registration', { p_delivery_id: f.delivery_id, p_date: f.date, p_time: f.time, p_registered_by: f.registered_by,
          p_cartons: cartons, p_reference: f.reference || null, p_notes: f.notes || null, p_receiving_txn_id: f.rcv || null });
        await done(`${r.txn_no} saved: ${cartons} cartons registered in WMS (total ${r.total_registered} of ${r.total_received} received).`);
      },
    }],
  });
}

// ---------------------------------------------------------------- Notification
export function openNotificationDialog(d) {
  modal({
    title: `Notification · ${d.delivery_no}`,
    body: `${noEmployeesNotice()}<div class="form-grid">
      ${field('status', 'Notification status', select('status', Object.entries(LABELS.notification_status), d.notification_status, '', null), { req: true })}
      ${field('date', 'Notification date', input('date', d.notification_date || todayISO(), 'type="date"'))}
      ${field('by', 'Notified by', select('by', empOptions(d.notified_by), d.notified_by || myEmp()))}
      ${field('notes', 'Notification notes', textarea('notes', d.notification_notes), { cls: 'wide' })}</div>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (f.status === 'notified' && !f.by) throw new Error('Select who notified / was notified.');
        await rpc('update_notification', { p_id: d.id, p_version: d.version, p_status: f.status, p_date: f.date || null, p_notified_by: f.by || null, p_notes: f.notes || null });
        await done('Notification updated.');
      },
    }],
  });
}

// ---------------------------------------------------------------- Reschedule
export function openRescheduleDialog(d) {
  modal({
    title: `Reschedule · ${d.delivery_no}`,
    body: `<dl class="kv"><dt>Original expected date</dt><dd>${fmtDate(d.original_expected_date)} (never changes)</dd><dt>Current expected date</dt><dd>${fmtDate(d.current_expected_date)}</dd></dl><br>
      <div class="form-grid">${field('date', 'New expected date', input('date', '', 'type="date"'), { req: true })}
      ${field('emp', 'Changed by (employee)', select('emp', empOptions(), myEmp()))}
      ${field('reason', 'Rescheduling reason', textarea('reason'), { req: true, cls: 'wide' })}</div>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save new date', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (!f.date) throw new Error('Choose the new expected date.');
        if (f.reason.length < 3) throw new Error('Enter the rescheduling reason.');
        await rpc('reschedule_delivery', { p_id: d.id, p_version: d.version, p_new_date: f.date, p_reason: f.reason, p_changed_by_employee: f.emp || null });
        await done(`${d.delivery_no} rescheduled to ${fmtDate(f.date)}.`);
      },
    }],
  });
}

// ---------------------------------------------------------------- Discrepancy
export function openDiscrepancyDialog({ delivery = null, existing = null } = {}) {
  const x = existing;
  const isNew = !x;
  const deliveries = store.overview.filter((d) => !d.is_cancelled || (x && d.id === x.delivery_id));
  const canResolve = store.isAdmin;
  const statusOpts = Object.entries(LABELS.resolution_status).filter(([k]) => canResolve || ['open', 'under_review'].includes(k) || (x && x.resolution_status === k));
  const body = document.createElement('div');
  const photoField = getApi().photosEnabled ? field('photos', 'Supporting photos (optional)', '<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple>', { cls: 'wide', hint: 'JPG/PNG/WebP, max 5 MB each.' }) : '';
  body.innerHTML = `<div class="form-grid">
    ${isNew ? field('delivery_id', 'Delivery', delivery ? `<input value="${esc(delivery.delivery_no)}" readonly><input type="hidden" name="delivery_id" value="${delivery.id}">` : select('delivery_id', deliveryOptions(deliveries)), { req: true, cls: 'wide' })
      : `<div class="wide"><dl class="kv"><dt>Discrepancy</dt><dd>${esc(x.disc_no)} · ${esc(label('disc_type', x.disc_type))} · ${num(x.quantity)} cartons</dd>
         <dt>Delivery</dt><dd><a href="#/delivery/${x.delivery_id}">${esc(store.byId.get(x.delivery_id)?.delivery_no || '')}</a></dd><dt>Source</dt><dd>${x.source === 'auto' ? 'Flagged automatically' : 'Recorded manually'}</dd></dl></div>`}
    ${isNew ? field('disc_type', 'Type', select('disc_type', Object.entries(LABELS.disc_type).filter(([k]) => k !== 'short_shipment')), { req: true }) : ''}
    ${isNew ? field('quantity', 'Quantity (cartons)', input('quantity', '0', 'type="number" min="0" step="1"'), { req: true }) : ''}
    ${field('responsible_employee', 'Responsible employee', select('responsible_employee', empOptions(x && x.responsible_employee), x ? x.responsible_employee : myEmp()))}
    ${!isNew ? field('resolution_status', 'Resolution status', select('resolution_status', statusOpts, x.resolution_status, '', null), { hint: canResolve ? '' : 'Only administrators can resolve or approve.' }) : ''}
    ${field('description', 'Notes / description', textarea('description', x ? x.description : ''), { cls: 'wide' })}
    ${!isNew ? field('resolution_notes', 'Resolution notes', textarea('resolution_notes', x.resolution_notes), { cls: 'wide', hint: 'Required to resolve or approve.' }) : ''}
    ${photoField}
    ${x && x.photo_paths && x.photo_paths.length ? `<div class="wide small" id="ph-list">Photos: ${x.photo_paths.map((p, i) => `<a href="#" data-ph="${esc(p)}">Photo ${i + 1}</a>`).join(' · ')}</div>` : ''}
  </div>`;
  body.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-ph]'); if (!a) return; e.preventDefault();
    try { window.open(await getApi().photoUrl(a.dataset.ph), '_blank', 'noopener'); } catch (err) { toast(err.message, 'error'); }
  });
  modal({
    title: isNew ? 'Record Discrepancy' : `Discrepancy ${x.disc_no}`, body, wide: true,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        const files = $('[name=photos]', b)?.files || [];
        const paths = x ? [...(x.photo_paths || [])] : [];
        for (const file of files) {
          if (file.size > 5 * 1024 * 1024) throw new Error(`${file.name} is larger than 5 MB.`);
          const did = x ? x.delivery_id : f.delivery_id;
          paths.push(await getApi().uploadPhoto(`${did}/${Date.now()}-${file.name.replace(/[^A-Za-z0-9._-]/g, '_')}`, file));
        }
        if (isNew) {
          if (!f.delivery_id) throw new Error('Every discrepancy must be linked to a delivery.');
          if (!f.disc_type) throw new Error('Select the discrepancy type.');
          const r = await rpc('create_discrepancy', { p: { delivery_id: f.delivery_id, disc_type: f.disc_type, quantity: intVal(f.quantity, 'Quantity'),
            description: f.description, responsible_employee: f.responsible_employee || null, photo_paths: paths } });
          await done(`${r.disc_no} recorded.`);
        } else {
          await rpc('update_discrepancy', { p_id: x.id, p_version: x.version, p: { resolution_status: f.resolution_status, resolution_notes: f.resolution_notes,
            description: f.description, responsible_employee: f.responsible_employee || null, ...(files.length ? { photo_paths: paths } : {}) } });
          await done(`${x.disc_no} updated.`);
        }
      },
    }],
  });
}

// ---------------------------------------------------------------- Factories
export function openFactoryDialog(fac = null, onSaved) {
  const f0 = fac || {};
  modal({
    title: fac ? `Edit · ${fac.name}` : 'Add Factory / Branch', wide: true,
    body: `<div class="form-grid">
      ${field('name', 'Factory / Branch name', input('name', f0.name, 'maxlength="150" required'), { req: true, cls: 'wide' })}
      ${field('location', 'Location', input('location', f0.location))}
      ${field('contact_person', 'Contact person', input('contact_person', f0.contact_person))}
      ${field('contact_number', 'Contact number', input('contact_number', f0.contact_number, 'type="tel" maxlength="30"'))}
      ${field('default_delivery_type', 'Default delivery type', select('default_delivery_type', typeOptions, f0.default_delivery_type))}
      ${field('is_active', 'Status', select('is_active', [['true', 'Active'], ['false', 'Inactive']], String(f0.is_active ?? true), '', null))}
      ${field('notes', 'Notes', textarea('notes', f0.notes), { cls: 'wide' })}</div>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (f.name.length < 2) throw new Error('Enter the factory / branch name.');
        if (f.contact_number && !/^[0-9+()\-. /]{3,30}$/.test(f.contact_number)) throw new Error('Contact number may contain only digits, spaces and + ( ) - . /');
        const r = await rpc('save_factory', { p: { ...f, id: fac ? fac.id : null, is_active: f.is_active === 'true' } });
        await done(`Saved: ${r.name}`);
        onSaved && onSaved(r);
      },
    }],
  });
}

// ---------------------------------------------------------------- Employees
export function openEmployeeDialog(emp = null) {
  const e0 = emp || {};
  const deps = Array.isArray(store.settings.departments) ? store.settings.departments : [];
  modal({
    title: emp ? `Edit · ${emp.name}` : 'Add Employee',
    body: `<div class="form-grid">
      ${field('name', 'Employee name', input('name', e0.name, 'maxlength="120"'), { req: true, cls: 'wide' })}
      ${field('employee_code', 'Employee ID (optional)', input('employee_code', e0.employee_code, 'maxlength="30"'), { hint: 'Letters, numbers . _ / -' })}
      ${field('department', 'Department', `<input name="department" list="dep-list" value="${esc(e0.department || '')}"><datalist id="dep-list">${deps.map((d) => `<option value="${esc(d)}">`).join('')}</datalist>`)}
      ${field('is_active', 'Status', select('is_active', [['true', 'Active'], ['false', 'Inactive']], String(e0.is_active ?? true), '', null))}
      ${field('notes', 'Notes', textarea('notes', e0.notes), { cls: 'wide' })}</div>`,
    actions: [{ label: 'Cancel' }, {
      label: 'Save', kind: 'btn-primary',
      onClick: async (b) => {
        const f = formData(b);
        if (f.name.length < 2) throw new Error('Enter the employee name.');
        if (f.employee_code && !/^[A-Za-z0-9._/-]{1,30}$/.test(f.employee_code)) throw new Error('Employee ID may contain only letters, numbers . _ / -');
        const r = await rpc('save_employee', { p: { ...f, id: emp ? emp.id : null, is_active: f.is_active === 'true' } });
        await done(`Saved: ${r.name}`);
      },
    }],
  });
}

// ---------------------------------------------------------------- admin actions with a documented reason
export async function reasonAction(d, { title, message, fn, okLabel, danger, success, extraArgs = {} }) {
  const r = await reasonDialog(title, message, { okLabel, danger });
  if (!r) return;
  try {
    await rpc(fn, { p_id: d.id, p_version: d.version, p_reason: r.reason, ...extraArgs });
    await done(success);
  } catch (e) { toast(e.message, 'error'); }
}
export { typeOptions, deliveryOptions };
