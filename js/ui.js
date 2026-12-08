// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// UI building blocks: toasts, modals, forms, sortable/searchable tables with export toolbar.
import { esc, fmtDate, fmtTime, fmtDateTime, num, pct, debounce } from './util.js';
import { translateReport } from './i18n.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function h(html) { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; }

// ---------------------------------------------------------------- toasts
export function toast(msg, kind = 'ok', ms = 4200) {
  let box = $('#toasts');
  if (!box) { box = h('<div id="toasts" aria-live="polite"></div>'); document.body.appendChild(box); }
  const el = h(`<div class="toast toast-${kind}" role="${kind === 'error' ? 'alert' : 'status'}">${esc(msg)}</div>`);
  box.appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, kind === 'error' ? Math.max(ms, 7000) : ms);
}

// ---------------------------------------------------------------- modal
export function modal({ title, body, actions = [], wide = false, onClose }) {
  const back = h(`<div class="modal-back" role="presentation"><div class="modal ${wide ? 'modal-wide' : ''}" role="dialog" aria-modal="true" aria-label="${esc(title)}">
    <div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">✕</button></div>
    <div class="modal-body"></div><div class="modal-foot"></div></div></div>`);
  const bodyEl = $('.modal-body', back);
  if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
  const foot = $('.modal-foot', back);
  const close = () => { back.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', onKey);
  $('[data-close]', back).onclick = close;
  back.addEventListener('mousedown', (e) => { if (e.target === back) close(); });
  for (const a of actions) {
    const b = h(`<button class="btn ${a.kind || ''}">${esc(a.label)}</button>`);
    b.onclick = async () => {
      if (!a.onClick) return close();
      b.disabled = true; const old = b.textContent; b.textContent = 'Please wait…';
      try { const r = await a.onClick(bodyEl, close); if (r !== false) close(); }
      catch (e) { showFormError(bodyEl, e.message || String(e)); }
      finally { if (document.body.contains(b)) { b.disabled = false; b.textContent = old; } }
    };
    foot.appendChild(b);
  }
  document.body.appendChild(back);
  const first = $('input:not([type=hidden]):not([readonly]),select,textarea', bodyEl);
  if (first) setTimeout(() => first.focus(), 30);
  return { el: back, body: bodyEl, close };
}

export function showFormError(root, msg) {
  let el = $('.form-error', root);
  if (!el) { el = h('<div class="form-error" role="alert"></div>'); root.prepend(el); }
  el.textContent = msg;
  el.scrollIntoView({ block: 'nearest' });
}

export function confirmDialog(title, message, { okLabel = 'Confirm', danger = false } = {}) {
  return new Promise((resolve) => {
    let done = false;
    modal({
      title, body: `<p>${esc(message)}</p>`,
      onClose: () => { if (!done) resolve(false); },
      actions: [{ label: 'Cancel' }, { label: okLabel, kind: danger ? 'btn-danger' : 'btn-primary', onClick: () => { done = true; resolve(true); } }],
    });
  });
}

// asks for a documented reason (min 3 chars) - used for voids, cancellations, overrides…
export function reasonDialog(title, message, { okLabel = 'Confirm', danger = false, extra = '' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    modal({
      title,
      body: `<p>${esc(message)}</p>${extra}<label class="field"><span>Reason <b class="req">*</b></span><textarea name="reason" rows="3" required></textarea></label>`,
      onClose: () => { if (!done) resolve(null); },
      actions: [{ label: 'Cancel' }, {
        label: okLabel, kind: danger ? 'btn-danger' : 'btn-primary',
        onClick: (b) => {
          const v = $('[name=reason]', b).value.trim();
          if (v.length < 3) throw new Error('Please enter a reason (at least 3 characters).');
          const out = { reason: v };
          $$('[data-extra]', b).forEach((x) => { out[x.name] = x.value; });
          done = true; resolve(out);
        },
      }],
    });
  });
}

// ---------------------------------------------------------------- form helpers
export function field(name, labelText, input, { req = false, hint = '', cls = '' } = {}) {
  return `<label class="field ${cls}"><span>${esc(labelText)}${req ? ' <b class="req">*</b>' : ''}</span>${input}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
}
export function input(name, value = '', attrs = '') { return `<input name="${name}" value="${esc(value ?? '')}" ${attrs}>`; }
export function textarea(name, value = '', attrs = '') { return `<textarea name="${name}" rows="2" ${attrs}>${esc(value ?? '')}</textarea>`; }
export function select(name, options, value = '', attrs = '', placeholder = '— Select —') {
  const opts = options.map((o) => {
    const [v, l] = Array.isArray(o) ? o : [o, o];
    return `<option value="${esc(v)}" ${String(v) === String(value ?? '') ? 'selected' : ''}>${esc(l)}</option>`;
  }).join('');
  return `<select name="${name}" ${attrs}>${placeholder !== null ? `<option value="">${esc(placeholder)}</option>` : ''}${opts}</select>`;
}
export function formData(root) {
  const o = {};
  $$('input[name],select[name],textarea[name]', root).forEach((el) => {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'file') return;
    else o[el.name] = el.value.trim();
  });
  return o;
}
export function intVal(v, labelText, { min = 0, required = true } = {}) {
  if (v === '' || v === null || v === undefined) { if (required) throw new Error(`${labelText} is required.`); return 0; }
  if (!/^-?\d+$/.test(String(v))) throw new Error(`${labelText} must be a whole number.`);
  const n = parseInt(v, 10);
  if (n < min) throw new Error(min === 0 ? `${labelText} cannot be negative.` : `${labelText} must be at least ${min}.`);
  return n;
}

// ---------------------------------------------------------------- cell formatting
export function cellText(col, row) {
  const v = col.value ? col.value(row) : row[col.key];
  switch (col.type) {
    case 'date': return fmtDate(v);
    case 'time': return fmtTime(v);
    case 'datetime': return fmtDateTime(v);
    case 'num': return num(v);
    case 'pct': return pct(v);
    default: return v ?? '';
  }
}
export function rawValue(col, row) { return col.value ? col.value(row) : row[col.key]; }

// ---------------------------------------------------------------- data table
// opts: { columns, rows, onRowClick, sort:{key,dir}, searchKeys, pageSize, report: () => ({title, filters, kpis}), empty, toolbarExtra }
export function dataTable(host, opts) {
  const state = { q: '', sortKey: opts.sort?.key || null, dir: opts.sort?.dir || 'asc', page: 1, rows: opts.rows || [] };
  const pageSize = opts.pageSize || 50;
  host.innerHTML = '';
  const wrap = h(`<div class="dt">
    <div class="dt-tools no-print">
      ${opts.search === false ? '<span></span>' : `<input type="search" class="dt-search" placeholder="${esc(opts.searchPlaceholder || 'Search…')}" aria-label="Search table">`}
      <span class="dt-count"></span>
      <span class="spacer"></span>
      ${opts.toolbarExtra || ''}
      ${opts.report ? exportButtons() : ''}
    </div>
    <div class="dt-scroll"><table class="table"><thead></thead><tbody></tbody><tfoot></tfoot></table></div>
    <div class="dt-pager no-print"></div></div>`);
  host.appendChild(wrap);
  const tbody = $('tbody', wrap), thead = $('thead', wrap), tfoot = $('tfoot', wrap);

  function filtered() {
    let rows = state.rows;
    if (state.q) {
      const q = state.q.toLowerCase();
      const keys = opts.searchKeys;
      rows = rows.filter((r) => (keys ? keys.map((k) => (typeof k === 'function' ? k(r) : r[k])) : opts.columns.map((c) => cellText(c, r)))
        .some((v) => String(v ?? '').toLowerCase().includes(q)));
    }
    if (state.sortKey) {
      const col = opts.columns.find((c) => c.key === state.sortKey);
      if (col) {
        const m = state.dir === 'asc' ? 1 : -1;
        rows = [...rows].sort((a, b) => {
          const x = col.sortValue ? col.sortValue(a) : rawValue(col, a), y = col.sortValue ? col.sortValue(b) : rawValue(col, b);
          if (x === y) return 0;
          if (x === null || x === undefined || x === '') return 1;
          if (y === null || y === undefined || y === '') return -1;
          return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true })) * m;
        });
      }
    }
    return rows;
  }

  function render() {
    const rows = filtered();
    thead.innerHTML = `<tr>${opts.columns.map((c) => `<th class="${c.type === 'num' || c.type === 'pct' ? 'num' : ''} ${c.hideSm ? 'hide-sm' : ''}" data-k="${c.key}" ${c.nosort ? '' : 'tabindex="0" role="button"'}>${esc(c.label)}${state.sortKey === c.key ? (state.dir === 'asc' ? ' ▲' : ' ▼') : ''}</th>`).join('')}</tr>`;
    const pages = Math.max(1, Math.ceil(rows.length / pageSize));
    if (state.page > pages) state.page = pages;
    const slice = rows.slice((state.page - 1) * pageSize, state.page * pageSize);
    tbody.innerHTML = slice.length ? slice.map((r, i) => `<tr data-i="${i}" class="${opts.onRowClick ? 'clickable' : ''} ${opts.rowClass ? opts.rowClass(r) : ''}">${opts.columns.map((c) =>
      `<td class="${c.type === 'num' || c.type === 'pct' ? 'num' : ''} ${c.hideSm ? 'hide-sm' : ''}" data-label="${esc(c.label)}">${c.render ? c.render(r) : esc(cellText(c, r))}</td>`).join('')}</tr>`).join('')
      : `<tr><td colspan="${opts.columns.length}" class="empty">${esc(opts.empty || 'No records match the current filters.')}</td></tr>`;
    const totalCols = opts.columns.filter((c) => c.total);
    tfoot.innerHTML = totalCols.length && rows.length ? `<tr>${opts.columns.map((c, i) => `<td class="${c.type === 'num' ? 'num' : ''} ${c.hideSm ? 'hide-sm' : ''}">${i === 0 ? 'Total' : c.total ? num(rows.reduce((a, r) => a + (Number(rawValue(c, r)) || 0), 0)) : ''}</td>`).join('')}</tr>` : '';
    $('.dt-count', wrap).textContent = `${rows.length.toLocaleString('en-US')} record${rows.length === 1 ? '' : 's'}${state.rows.length !== rows.length ? ` of ${state.rows.length.toLocaleString('en-US')}` : ''}`;
    $('.dt-pager', wrap).innerHTML = pages > 1 ? `<button class="btn btn-sm" data-p="-1" ${state.page === 1 ? 'disabled' : ''}>‹ Prev</button> <span>Page ${state.page} / ${pages}</span> <button class="btn btn-sm" data-p="1" ${state.page === pages ? 'disabled' : ''}>Next ›</button>` : '';
    $$('tbody tr[data-i]', wrap).forEach((tr) => { if (opts.onRowClick) tr.onclick = (e) => { if (!e.target.closest('button,a,input')) opts.onRowClick(slice[+tr.dataset.i]); }; });
  }

  thead.addEventListener('click', (e) => sortBy(e.target.closest('th')));
  thead.addEventListener('keydown', (e) => { if (e.key === 'Enter') sortBy(e.target.closest('th')); });
  function sortBy(th) {
    if (!th) return; const k = th.dataset.k; const c = opts.columns.find((x) => x.key === k); if (!c || c.nosort) return;
    if (state.sortKey === k) state.dir = state.dir === 'asc' ? 'desc' : 'asc'; else { state.sortKey = k; state.dir = c.type === 'num' || c.type === 'date' ? 'desc' : 'asc'; }
    render();
  }
  const s = $('.dt-search', wrap);
  if (s) s.addEventListener('input', debounce(() => { state.q = s.value.trim(); state.page = 1; render(); }, 150));
  $('.dt-pager', wrap).addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) { state.page += +b.dataset.p; render(); } });

  const api = {
    update(rows) { state.rows = rows; render(); },
    visibleRows: filtered,
    searchText: () => state.q,
    toSection(title) {
      const cols = opts.columns.filter((c) => !c.noExport);
      return {
        title, columns: cols.map((c) => ({ label: c.label, type: c.type || 'text' })),
        rows: filtered().map((r) => cols.map((c) => (c.exportValue ? c.exportValue(r) : rawValue(c, r)))),
        totals: cols.some((c) => c.total) ? cols.map((c, i) => (i === 0 ? 'Total' : c.total ? filtered().reduce((a, r) => a + (Number(rawValue(c, r)) || 0), 0) : '')) : null,
      };
    },
  };
  if (opts.report) bindExport(wrap, () => {
    const meta = opts.report();
    const sec = api.toSection(meta.tableTitle || meta.title);
    const filters = [...(meta.filters || [])];
    if (state.q) filters.push(['Search', state.q]);
    return { ...meta, filters, sections: [...(meta.before || []), sec, ...(meta.after || [])] };
  });
  render();
  return api;
}

export function exportButtons(extra = '') {
  return `<span class="export-bar no-print" role="group" aria-label="Export">
    <button class="btn btn-sm" data-export="pdf" title="Export PDF">⬇ PDF</button>
    <button class="btn btn-sm" data-export="xlsx" title="Export Excel">⬇ Excel</button>
    <button class="btn btn-sm" data-export="csv" title="Export CSV">CSV</button>
    <button class="btn btn-sm" data-export="print" title="Print">🖨 Print</button>${extra}</span>`;
}

// wires the PDF / Excel / CSV / Print buttons inside root to a report builder
export function bindExport(root, buildReport) {
  $$('[data-export]', root).forEach((b) => {
    b.onclick = async () => {
      const kind = b.dataset.export;
      const old = b.textContent; b.disabled = true; b.textContent = '…';
      try {
        const ex = await import('./export.js');
        const report = translateReport(await buildReport(kind));
        if (kind === 'pdf') await ex.exportPDF(report);
        else if (kind === 'xlsx') await ex.exportExcel(report);
        else if (kind === 'csv') ex.exportCSV(report);
        else ex.printReport(report);
        if (kind !== 'print') toast(`${kind === 'xlsx' ? 'Excel' : kind.toUpperCase()} file created.`);
      } catch (e) { console.error(e); toast('Export failed: ' + (e.message || e), 'error'); }
      finally { b.disabled = false; b.textContent = old; }
    };
  });
}

export function kpiCard(labelText, value, { tone = '', sub = '', href = '' } = {}) {
  const tag = href ? 'a' : 'div';
  return `<${tag} class="kpi ${tone ? 'kpi-' + tone : ''}" ${href ? `href="${href}"` : ''}><span class="kpi-label">${esc(labelText)}</span><span class="kpi-value">${esc(value)}</span>${sub ? `<span class="kpi-sub">${esc(sub)}</span>` : ''}</${tag}>`;
}

export function pageHeader(title, subtitle = '', right = '') {
  return `<div class="page-head"><div><h1>${esc(title)}</h1>${subtitle ? `<p class="muted">${esc(subtitle)}</p>` : ''}</div><div class="page-actions">${right}</div></div>`;
}

export function loading(host, text = 'Loading…') { host.innerHTML = `<div class="loading"><span class="spinner"></span>${esc(text)}</div>`; }
