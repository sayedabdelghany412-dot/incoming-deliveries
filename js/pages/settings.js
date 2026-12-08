// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { getApi } from '../api.js';
import { store, loadAll } from '../store.js';
import { esc, label, badge, deviceTimezone, fmtDateTime } from '../util.js';
import { $, field, input, select, pageHeader, dataTable, toast, modal, formData } from '../ui.js';

export async function render(host) {
  const api = getApi();
  const me = store.profile;
  const s = store.settings;
  host.innerHTML = `${pageHeader('Settings', store.isAdmin ? 'System settings and user management.' : 'Your account.')}
    <div class="grid g2">
      <div class="panel"><h2>My account</h2><dl class="kv"><dt>E-mail</dt><dd>${esc(me.email)}</dd><dt>Role</dt><dd>${esc(label('role', me.role))}</dd>
        <dt>Linked employee</dt><dd>${esc(store.empById.get(me.employee_id)?.name || '—')}</dd></dl><br>
        <form id="me" class="form-grid">${field('full_name', 'Full name', input('full_name', me.full_name))}<div class="field"><span>&nbsp;</span><button class="btn">Save name</button></div></form>
        ${api.mode === 'supabase' ? '<p class="small"><a href="#" id="pw">Change password…</a></p>' : ''}</div>
      ${store.isAdmin ? `<div class="panel"><h2>System settings</h2><form id="sys" class="form-grid">
        ${field('warehouse_name', 'Warehouse name', input('warehouse_name', s.warehouse_name))}
        ${field('timezone', 'Warehouse time zone', input('timezone', s.timezone, 'placeholder="e.g. Africa/Cairo"'), { hint: `Controls “today”, due/overdue status and report dates. This device: ${deviceTimezone()}` })}
        ${field('backup_retention', 'Automatic backups to keep', input('backup_retention', s.backup_retention, 'type="number" min="1" max="365"'))}
        ${field('departments', 'Departments (comma separated)', input('departments', (s.departments || []).join(', ')), { cls: 'wide' })}
        <div class="wide" style="display:flex;gap:8px"><button class="btn btn-primary">Save settings</button><button type="button" class="btn" id="tz-dev">Use this device's time zone</button></div>
      </form><p class="small muted">System ownership information (name, owner, copyright) is locked and cannot be edited.</p></div>` : ''}
    </div>
    ${store.isAdmin ? `<div class="panel"><div class="panel-head"><h2>User management</h2></div>
      <p class="small muted">New users sign up from the login page (“Request an account”) and appear here as <b>Pending approval</b>. Activate them and choose their role. Link each user to their employee record so forms pre-select them.</p>
      <div id="users"></div></div>` : ''}`;

  $('#me', host).onsubmit = async (e) => {
    e.preventDefault();
    try { await api.rpc('update_my_name', { p_full_name: e.target.full_name.value }); toast('Name saved.'); await loadAll(); } catch (err) { toast(err.message, 'error'); }
  };
  const pw = $('#pw', host);
  if (pw) pw.onclick = (e) => {
    e.preventDefault();
    modal({ title: 'Change password', body: field('pw', 'New password', '<input name="pw" type="password" minlength="8" autocomplete="new-password">', { req: true }),
      actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async (b) => { const v = $('[name=pw]', b).value; if (v.length < 8) throw new Error('Use at least 8 characters.'); await api.updatePassword(v); toast('Password changed.'); } }] });
  };
  if (!store.isAdmin) return;

  $('#tz-dev', host).onclick = () => { $('[name=timezone]', host).value = deviceTimezone(); };
  $('#sys', host).onsubmit = async (e) => {
    e.preventDefault();
    const f = formData(e.target);
    try {
      const deps = f.departments.split(',').map((x) => x.trim()).filter(Boolean);
      const n = parseInt(f.backup_retention, 10);
      if (!(n >= 1 && n <= 365)) throw new Error('Backups to keep must be between 1 and 365.');
      const changes = [['warehouse_name', f.warehouse_name], ['timezone', f.timezone], ['backup_retention', n], ['departments', deps]]
        .filter(([k, v]) => JSON.stringify(v) !== JSON.stringify(s[k]));
      for (const [k, v] of changes) await api.rpc('update_setting', { p_key: k, p_value: v });
      toast(changes.length ? 'Settings saved.' : 'No changes.');
      await loadAll();
    } catch (err) { toast(err.message, 'error'); }
  };

  const empOpts = store.employees.map((e) => [e.id, e.name]);
  dataTable($('#users', host), {
    columns: [
      { key: 'full_name', label: 'Name' }, { key: 'email', label: 'E-mail' },
      { key: 'role', label: 'Role', value: (r) => label('role', r.role) },
      { key: 'status', label: 'Status', render: (r) => badge('user_status', r.status), exportValue: (r) => label('user_status', r.status) },
      { key: 'employee_id', label: 'Linked Employee', value: (r) => store.empById.get(r.employee_id)?.name || '' },
      { key: 'created_at', label: 'Signed Up', type: 'datetime' },
      { key: '_e', label: '', nosort: true, noExport: true, render: (r) => `<button class="btn btn-sm ${r.status === 'pending' ? 'btn-primary' : ''}" data-u="${r.id}">${r.status === 'pending' ? 'Approve…' : 'Edit'}</button>` },
    ],
    rows: store.profiles, sort: { key: 'created_at', dir: 'desc' },
    report: () => ({ title: 'User Accounts', fileName: 'users' }),
  });
  $('#users', host).addEventListener('click', (e) => {
    const b = e.target.closest('[data-u]'); if (!b) return;
    const u = store.profById.get(b.dataset.u);
    modal({
      title: `User · ${u.email}`,
      body: `<div class="form-grid">${field('full_name', 'Full name', input('full_name', u.full_name))}
        ${field('role', 'Role', select('role', [['employee', 'Warehouse Employee'], ['admin', 'Administrator']], u.role, '', null))}
        ${field('status', 'Status', select('status', [['active', 'Active'], ['pending', 'Pending approval'], ['disabled', 'Disabled']], u.status === 'pending' ? 'active' : u.status, '', null))}
        ${field('employee_id', 'Linked employee', select('employee_id', empOpts, u.employee_id, '', '— None —'))}</div>
        <p class="small muted">Administrators have full access including backup/restore and user management. Warehouse employees can view deliveries, update notifications, record receiving and WMS registration, and see their own activity.</p>`,
      actions: [{ label: 'Cancel' }, { label: 'Save', kind: 'btn-primary', onClick: async (body) => {
        const f = formData(body);
        await api.rpc('set_user_profile', { p_user_id: u.id, p_role: f.role, p_status: f.status, p_employee_id: f.employee_id || null, p_full_name: f.full_name || null });
        toast('User updated.'); await loadAll(); render(host);
      } }],
    });
  });
}
