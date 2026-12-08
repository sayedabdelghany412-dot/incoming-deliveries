// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Backup & Restore (administrators only - also enforced in the database).
import { getApi } from '../api.js';
import { store, loadAll } from '../store.js';
import { esc, num, fmtDateTime, stamp } from '../util.js';
import { $, pageHeader, dataTable, toast, modal, confirmDialog, loading } from '../ui.js';
import { downloadBlob } from '../export.js';

const COLS = 'id,created_at,created_by_name,kind,status,row_counts,checksum,size_bytes,notes,verified_at';
const TABLES = ['deliveries', 'receiving_transactions', 'wms_registrations', 'discrepancies', 'notification_records', 'reschedule_history', 'employees', 'factories', 'activity_log', 'system_settings'];
const countsText = (c) => (c ? TABLES.filter((k) => k in c).map((k) => `${k.replace(/_/g, ' ')}: ${c[k]}`).join(' · ') : '');

export async function render(host, { refresh }) {
  if (!refresh) loading(host, 'Loading backups…');
  const api = getApi();
  const list = await api.select('backups', { columns: COLS, order: 'created_at', ascending: false });
  const last = list.find((b) => b.status === 'verified');
  host.innerHTML = `${pageHeader('Backup & Restore', 'Complete database backups of all operational records. Administrators only.')}
    <div class="grid g2">
      <div class="panel"><h2>Create backup</h2>
        <p>A backup copies <b>deliveries, employees, factories, receiving and WMS transactions, notification records, discrepancies, rescheduling history, activity logs and settings</b>. It is stored in the cloud database and then <b>verified</b> (checksum + record counts compared with the live tables). You can download every backup as a file.</p>
        <p class="small muted">Last verified backup: ${last ? `${fmtDateTime(last.created_at)} (${last.kind})` : '<b class="flag">none yet</b>'}</p>
        <button class="btn btn-primary" id="mk">⛁ Create backup now</button> <label class="check" style="margin-left:8px"><input type="checkbox" id="dl" checked> Download the file too</label>
        <div class="notice info" style="margin-top:12px">Automatic daily backups: run <code>sql/02_optional_auto_backup.sql</code> once in Supabase (see the Backup &amp; Restore Guide). Keep downloaded copies outside Supabase (PC / company drive) — a backup stored only inside the same project does not protect against losing the project.</div>
      </div>
      <div class="panel"><h2>Restore from a backup file</h2>
        <div class="notice bad"><b>Warning:</b> restoring <b>replaces all current operational data</b> with the data in the backup. A safety backup of the current state is created automatically first, and the restore is recorded in the activity log.</div>
        <input type="file" id="file" accept=".json,application/json"> <button class="btn btn-danger" id="rs">Validate &amp; restore…</button>
      </div>
    </div>
    <div class="panel"><h2>Backup history</h2><div id="tbl"></div></div>`;

  $('#mk', host).onclick = async (e) => {
    const b = e.target; b.disabled = true; b.textContent = 'Creating and verifying…';
    try {
      const r = await api.rpc('create_backup', { p_kind: 'manual', p_notes: 'Manual backup' });
      if (r.status !== 'verified') toast('Backup was saved but FAILED verification. Do not rely on it; try again.', 'error');
      else {
        toast(`Backup created and verified (${countsText(r.row_counts)}).`);
        if ($('#dl', host).checked) await download(r.id);
      }
    } catch (err) { toast(err.message, 'error'); }
    render(host, { refresh: true });
  };

  $('#rs', host).onclick = async () => {
    const f = $('#file', host).files[0];
    if (!f) return toast('Choose a backup file (.json) first.', 'error');
    let data;
    try { data = JSON.parse(await f.text()); } catch { return toast('This file is not valid JSON.', 'error'); }
    await restoreFlow(data, f.name);
  };

  dataTable($('#tbl', host), {
    columns: [
      { key: 'created_at', label: 'Backup Date & Time', type: 'datetime' },
      { key: 'kind', label: 'Type', value: (r) => ({ manual: 'Manual', auto: 'Automatic (scheduled)', pre_restore: 'Safety copy before restore' }[r.kind]) },
      { key: 'status', label: 'Status', render: (r) => `<span class="badge tone-${r.status === 'verified' ? 'good' : 'bad'}">${r.status === 'verified' ? 'Verified' : 'FAILED'}</span>`, exportValue: (r) => r.status },
      { key: 'created_by_name', label: 'Created By' },
      { key: 'records', label: 'Records', type: 'num', value: (r) => Object.values(r.row_counts || {}).reduce((a, b) => a + Number(b), 0) },
      { key: 'size_bytes', label: 'Size (KB)', type: 'num', value: (r) => Math.round((r.size_bytes || 0) / 1024) },
      { key: 'detail', label: 'Contents', value: (r) => countsText(r.row_counts), hideSm: true },
      { key: 'checksum', label: 'Checksum (MD5)', hideSm: true },
      { key: '_a', label: '', nosort: true, noExport: true, render: (r) => `<button class="btn btn-sm" data-dl="${r.id}">Download</button> <button class="btn btn-sm" data-rs="${r.id}">Restore</button> <button class="btn btn-sm btn-ghost" data-del="${r.id}" title="Delete backup">✕</button>` },
    ],
    rows: list, sort: { key: 'created_at', dir: 'desc' },
    report: () => ({ title: 'Backup History', fileName: 'backup-history', kpis: [['Backups', num(list.length)], ['Verified', num(list.filter((b) => b.status === 'verified').length)]] }),
  });
  $('#tbl', host).addEventListener('click', async (e) => {
    const dl = e.target.closest('[data-dl]'), rs = e.target.closest('[data-rs]'), del = e.target.closest('[data-del]');
    try {
      if (dl) await download(dl.dataset.dl);
      if (rs) { const data = await fetchData(rs.dataset.rs); await restoreFlow(data, `stored backup ${fmtDateTime(data.created_at)}`); }
      if (del && await confirmDialog('Delete backup', 'Delete this stored backup permanently? This cannot be undone. Make sure you have a downloaded copy if you need it.', { okLabel: 'Delete', danger: true })) {
        await api.rpc('delete_backup', { p_id: del.dataset.del }); toast('Backup deleted.'); render(host, { refresh: true });
      }
    } catch (err) { toast(err.message, 'error'); }
  });

  async function fetchData(id) {
    const rows = await api.select('backups', { columns: 'id,data,row_counts,checksum', eq: { id } });
    if (!rows[0] || !rows[0].data) throw new Error('Backup data not found.');
    return rows[0].data;
  }
  async function download(id) {
    const rows = await api.select('backups', { columns: 'id,data,row_counts,created_at', eq: { id } });
    const b = rows[0]; if (!b || !b.data) throw new Error('Backup data not found.');
    // verify the downloaded copy against the recorded counts before saving it
    const mismatch = Object.entries(b.row_counts || {}).filter(([k, n]) => !Array.isArray(b.data.tables?.[k]) || b.data.tables[k].length !== Number(n));
    if (mismatch.length) throw new Error('Downloaded backup does not match its recorded record counts — file not saved.');
    const text = JSON.stringify(b.data);
    downloadBlob(new Blob([text], { type: 'application/json' }), `IDCS-backup_${stamp()}.json`);
    toast(`Backup file downloaded and checked (${num(Object.values(b.row_counts).reduce((a, x) => a + Number(x), 0))} records).`);
  }
  async function restoreFlow(data, source) {
    const v = await api.rpc('validate_backup', { p_data: data });
    if (!v.valid) return toast('Invalid backup: ' + (v.errors || []).join('; '), 'error');
    modal({
      title: 'Restore database from backup',
      body: `<div class="notice bad"><b>All current deliveries, transactions, discrepancies, employees, factories and the activity log will be replaced</b> by the contents of this backup. User accounts are not changed.</div>
        <dl class="kv"><dt>Source</dt><dd>${esc(source)}</dd><dt>Backup created</dt><dd>${fmtDateTime(v.created_at)}</dd><dt>Contents</dt><dd>${esc(countsText(v.row_counts))}</dd></dl><br>
        <p>A verified safety backup of the current data is created automatically before restoring. To continue, type <b>RESTORE</b>:</p>
        <input name="confirm" autocomplete="off" style="width:100%;padding:7px;border:1px solid var(--line-2);border-radius:6px">`,
      actions: [{ label: 'Cancel' }, {
        label: 'Restore now', kind: 'btn-danger',
        onClick: async (b) => {
          const c = $('[name=confirm]', b).value.trim();
          if (c !== 'RESTORE') throw new Error('Type RESTORE (capital letters) to confirm.');
          const r = await api.rpc('restore_backup', { p_data: data, p_confirm: c });
          toast(`Restore completed (${countsText(r.row_counts)}). Safety backup kept.`);
          await loadAll();
          render(host, { refresh: true });
        },
      }],
    });
  }
}
