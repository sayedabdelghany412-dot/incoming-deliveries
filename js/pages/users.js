// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// User Management (administrators): Pending User Approvals (Approve / Reject) + all user accounts.
// Every decision is made by the database function review_user / set_user_profile, which checks the
// administrator permission again and writes the activity log - the screen cannot bypass it.
import { getApi } from '../api.js';
import { store, loadAll } from '../store.js';
import { esc, label, badge, fmtDateTime, num } from '../util.js';
import { $, field, input, select, textarea, pageHeader, dataTable, toast, modal, formData, kpiCard } from '../ui.js';

const confirmTxt = (u) => (u.email_confirmed === false ? '<span class="badge tone-warn">E-mail not confirmed yet</span>'
  : u.email_confirmed === true ? '<span class="badge tone-good">E-mail confirmed</span>' : '');

export async function render(host) {
  const api = getApi();
  const users = store.users;
  const pending = store.pendingUsers.slice().sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
  const cnt = (s) => users.filter((u) => u.status === s).length;
  const empOpts = store.employees.filter((e) => e.is_active).map((e) => [e.id, e.name]);

  host.innerHTML = `${pageHeader('User Management', 'Account requests from the login page (“Request an account”) wait here until an administrator approves or rejects them.')}
    <div class="kpis kpis-4">
      ${kpiCard('Total Users', num(users.length), { tone: 'accent' })}
      ${kpiCard('Active Users', num(cnt('active')), { tone: 'good' })}
      ${kpiCard('Pending Approvals', num(pending.length), { tone: pending.length ? 'warn' : '' })}
      ${kpiCard('Rejected / Disabled', num(cnt('rejected') + cnt('disabled')), { tone: '' })}
    </div>
    <section class="panel" id="pending-panel">
      <div class="panel-head"><h2>Pending User Approvals</h2>${pending.length ? `<span class="badge tone-warn">${pending.length}</span>` : ''}</div>
      ${pending.length ? `<div class="req-list">${pending.map((u) => `
        <article class="req-card" data-id="${u.id}">
          <div class="req-who"><span class="avatar" aria-hidden="true">${esc((u.full_name || u.email || '?').trim().charAt(0).toUpperCase())}</span>
            <div><b dir="auto">${esc(u.full_name || '—')}</b><div class="small muted" dir="ltr">${esc(u.email)}</div>
            <div class="small"><span>Requested</span> ${esc(fmtDateTime(u.created_at))} ${confirmTxt(u)}</div></div></div>
          <div class="req-actions"><button class="btn btn-primary btn-sm" data-approve="${u.id}">✓ Approve</button>
            <button class="btn btn-danger btn-sm" data-reject="${u.id}">✕ Reject</button></div>
        </article>`).join('')}</div>
        ${pending.some((u) => u.email_confirmed === false) ? '<p class="small muted">“E-mail not confirmed yet”: you can approve now, but the person can only sign in after clicking the link in the confirmation e-mail.</p>' : ''}`
    : '<p class="muted">No account requests are waiting.</p>'}
    </section>
    <section class="panel"><div class="panel-head"><h2>All user accounts</h2></div><div id="users"></div></section>`;

  // ---- approve
  $('#pending-panel', host).addEventListener('click', (e) => {
    const a = e.target.closest('[data-approve]'), r = e.target.closest('[data-reject]');
    if (a) approve(store.users.find((u) => u.id === a.dataset.approve));
    if (r) reject(store.users.find((u) => u.id === r.dataset.reject));
  });
  function approve(u) {
    if (!u) return;
    modal({
      title: `Approve · ${u.email}`,
      body: `<div class="form-grid">
        ${field('role', 'Role', select('role', [['employee', 'Warehouse Employee'], ['admin', 'Administrator']], 'employee', '', null))}
        ${field('employee_id', 'Linked employee', select('employee_id', empOpts, '', '', '— None —'), { hint: 'Forms will pre-select this employee for the user.' })}
        ${field('note', 'Note (optional)', input('note', ''), { cls: 'wide' })}</div>
        <p class="small muted">Administrators have full access including backup/restore and user management. Warehouse employees can view deliveries, update notifications, record receiving and WMS registration, and see their own activity.</p>`,
      actions: [{ label: 'Cancel' }, { label: 'Approve', kind: 'btn-primary', onClick: async (b) => {
        const f = formData(b);
        await api.rpc('review_user', { p_user_id: u.id, p_decision: 'approve', p_role: f.role, p_employee_id: f.employee_id || null, p_note: f.note || null });
        toast(`Account approved: ${u.email}`); await loadAll(); setTimeout(() => { if (location.hash.startsWith('#/users')) render(host); }, 0);
      } }],
    });
  }
  function reject(u) {
    if (!u) return;
    modal({
      title: `Reject · ${u.email}`,
      body: `${field('note', 'Reason (shown to the person)', textarea('note', ''), { req: true })}
        <p class="small muted">The account stays blocked and is kept in the list for the audit trail. You can re-activate it later from the table below.</p>`,
      actions: [{ label: 'Cancel' }, { label: 'Reject', kind: 'btn-danger', onClick: async (b) => {
        const f = formData(b);
        if (!f.note || f.note.trim().length < 3) throw new Error('Enter the reason for rejecting this request.');
        await api.rpc('review_user', { p_user_id: u.id, p_decision: 'reject', p_note: f.note });
        toast(`Account request rejected: ${u.email}`); await loadAll(); setTimeout(() => { if (location.hash.startsWith('#/users')) render(host); }, 0);
      } }],
    });
  }

  // ---- all users (edit role / status / linked employee)
  dataTable($('#users', host), {
    columns: [
      { key: 'full_name', label: 'Name', render: (r) => `<span dir="auto">${esc(r.full_name || '')}</span>` },
      { key: 'email', label: 'E-mail' },
      { key: 'role', label: 'Role', value: (r) => label('role', r.role) },
      { key: 'status', label: 'Status', render: (r) => badge('user_status', r.status), exportValue: (r) => label('user_status', r.status) },
      { key: 'email_confirmed', label: 'E-mail confirmed', value: (r) => (r.email_confirmed === null || r.email_confirmed === undefined ? '' : r.email_confirmed ? 'Yes' : 'No') },
      { key: 'employee_id', label: 'Linked Employee', value: (r) => store.empById.get(r.employee_id)?.name || '' },
      { key: 'created_at', label: 'Signed Up', type: 'datetime' },
      { key: 'last_sign_in_at', label: 'Last sign-in', type: 'datetime' },
      { key: 'review_note', label: 'Review note' },
      { key: '_e', label: '', nosort: true, noExport: true, render: (r) => (r.id === store.user?.id ? '<span class="small muted">You</span>' : `<button class="btn btn-sm" data-u="${r.id}">Edit</button>`) },
    ],
    rows: users, sort: { key: 'created_at', dir: 'desc' }, searchKeys: ['full_name', 'email'],
    report: () => ({ title: 'User Accounts', fileName: 'users' }),
  });
  $('#users', host).addEventListener('click', (e) => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    const u = store.users.find((x) => x.id === b.dataset.u);
    modal({
      title: `User · ${u.email}`,
      body: `<div class="form-grid">${field('full_name', 'Full name', input('full_name', u.full_name))}
        ${field('role', 'Role', select('role', [['employee', 'Warehouse Employee'], ['admin', 'Administrator']], u.role, '', null))}
        ${field('status', 'Status', select('status', [['active', 'Active'], ['pending', 'Pending approval'], ['disabled', 'Disabled'], ['rejected', 'Rejected']], u.status, '', null))}
        ${field('employee_id', 'Linked employee', select('employee_id', store.employees.map((x) => [x.id, x.name]), u.employee_id, '', '— None —'))}</div>`,
      actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async (body) => {
        const f = formData(body);
        await api.rpc('set_user_profile', { p_user_id: u.id, p_role: f.role, p_status: f.status, p_employee_id: f.employee_id || null, p_full_name: f.full_name || null });
        toast('User updated.'); await loadAll(); setTimeout(() => { if (location.hash.startsWith('#/users')) render(host); }, 0);
      } }],
    });
  });
}
