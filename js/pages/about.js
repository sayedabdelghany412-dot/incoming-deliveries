// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
import { store } from '../store.js';
import { APP, esc, fmtDateTime } from '../util.js';
import { getApi } from '../api.js';
import { pageHeader, exportButtons, bindExport } from '../ui.js';

export async function render(host) {
  const info = { ...APP, ...(store.settings.app_info || {}) };
  const purpose = info.purpose || '';
  const rows = [['Application Name', info.name], ['System Owner', info.owner], ['Developed & Owned By', info.owner], ['Application Purpose', purpose],
    ['Version Number', info.version], ['Development Year', String(info.year)], ['Copyright', info.copyright],
    ['Database', getApi().mode === 'test' ? 'Local TEST database' : 'Supabase PostgreSQL (cloud) with Row Level Security'],
    ['Warehouse', store.settings.warehouse_name || ''], ['Time zone', store.settings.timezone || 'UTC'], ['Data loaded', fmtDateTime(store.loadedAt?.toISOString())]];
  host.innerHTML = `${pageHeader('About the System', 'System information', exportButtons())}
    <div class="panel about-card"><h2 style="font-size:20px;letter-spacing:.03em">${esc(info.name)}</h2>
      <dl class="kv">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl>
      <hr style="border:0;border-top:1px solid var(--line);margin:16px 0">
      <p class="small muted">This software, its design, database structure and documentation are the property of ${esc(info.owner)}. ${esc(info.copyright)}
      Ownership information is locked in the database and cannot be changed by users.</p></div>`;
  bindExport(host.querySelector('.page-actions'), () => ({ title: 'About the System', fileName: 'about', sections: [{ title: 'System Information', columns: [{ label: 'Item' }, { label: 'Value' }], rows }] }));
}
