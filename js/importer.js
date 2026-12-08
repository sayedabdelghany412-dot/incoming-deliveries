// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Import from file (Excel .xlsx or CSV) for factories, employees, deliveries, receiving, WMS registrations and
// discrepancies. Every row is saved through the SAME database functions as the screens, so every business rule
// (e.g. WMS cartons can never exceed physically received cartons) is enforced by the database. Nothing is
// saved until the user has seen the checked preview and pressed Import.
import { store, loadAll } from './store.js';
import { getApi } from './api.js';
import { LABELS, esc, stamp } from './util.js';
import { $, modal, toast } from './ui.js';
import { t, isAr } from './i18n.js';
import { DICT } from './i18n-ar.js';

// ---------------------------------------------------------------- definitions
const F = (key, en, type = 'text', o = {}) => ({ key, en, type, ...o });
const KINDS = {
  factories: {
    title: 'Import factories / branches', admin: true, file: 'factories',
    fields: [
      F('name', 'Factory / Branch name', 'text', { req: true, ex: 'Al Nour Factory' }),
      F('location', 'Location', 'text', { ex: '10th of Ramadan' }),
      F('contact_person', 'Contact person', 'text', { ex: 'Ahmed Ali' }),
      F('contact_number', 'Contact number', 'text', { ex: '01001234567' }),
      F('default_delivery_type', 'Default delivery type', 'dtype', { ex: 'Main Warehouse' }),
      F('is_active', 'Status', 'bool', { ex: 'Active' }),
      F('notes', 'Notes'),
    ],
    validate: (r) => (r.name.length < 2 ? 'Enter the factory / branch name.'
      : r.contact_number && !/^[0-9+()\-. /]{3,30}$/.test(r.contact_number) ? 'Contact number may contain only digits, spaces and + ( ) - . /' : ''),
    duplicate: (r) => (store.factories.some((f) => norm(f.name) === norm(r.name)) ? 'Name already exists' : ''),
    fileKey: (r) => norm(r.name),
    save: (r) => rpc('save_factory', { p: { ...r, id: null, is_active: r.is_active ?? true } }).then((x) => x.name),
  },
  employees: {
    title: 'Import employees', admin: true, file: 'employees',
    fields: [
      F('name', 'Employee name', 'text', { req: true, ex: 'Mohamed Hassan' }),
      F('employee_code', 'Employee ID', 'text', { ex: 'EMP-015' }),
      F('department', 'Department', 'text', { ex: 'Receiving' }),
      F('is_active', 'Status', 'bool', { ex: 'Active' }),
      F('notes', 'Notes'),
    ],
    validate: (r) => (r.employee_code && !/^[A-Za-z0-9._/-]{1,30}$/.test(r.employee_code) ? 'Employee ID may contain only letters, numbers . _ / -' : ''),
    duplicate: (r) => (store.employees.some((e) => norm(e.name) === norm(r.name) || (r.employee_code && norm(e.employee_code) === norm(r.employee_code))) ? 'Name already exists' : ''),
    fileKey: (r) => norm(r.name),
    save: (r) => rpc('save_employee', { p: { ...r, id: null, is_active: r.is_active ?? true } }).then((x) => x.name),
  },
  deliveries: {
    title: 'Import deliveries', admin: true, file: 'deliveries',
    fields: [
      F('factory_id', 'Factory / Branch', 'factory', { req: true, ex: 'Al Nour Factory' }),
      F('delivery_type', 'Delivery type', 'dtype', { ex: 'Main Warehouse', note: 'Empty = the factory’s default type' }),
      F('original_expected_date', 'Original expected arrival date', 'date', { req: true, ex: '2026-12-20' }),
      F('expected_time', 'Expected arrival time', 'time', { ex: '10:30' }),
      F('expected_cartons', 'Expected cartons', 'int', { req: true, min: 1, ex: '120' }),
      F('supplier_ref', 'Supplier reference number', 'text', { ex: 'PO-5521' }),
      F('description', 'Delivery description', 'text', { ex: 'Summer collection' }),
      F('notification_status', 'Notification status', 'notif', { ex: 'Notified' }),
      F('notified_by', 'Notified by', 'emp', { ex: 'Mohamed Hassan' }),
      F('notification_date', 'Notification date', 'date', { ex: '2026-12-08' }),
      F('created_by_employee', 'Created By', 'emp'),
      F('notes', 'Notes'),
    ],
    prepare: (r) => {
      if (!r.delivery_type && r.factory_id) r.delivery_type = store.facById.get(r.factory_id)?.default_delivery_type || null;
      if (!r.delivery_type) return 'Select the delivery type.';
      if (r.notification_status === 'notified' && !r.notified_by) return 'Select who was notified / notified the warehouse.';
      if (r.supplier_ref && !/^[A-Za-z0-9][A-Za-z0-9 ._/#-]{0,49}$/.test(r.supplier_ref)) return 'Supplier reference may contain only letters, numbers, space . _ / # - (max 50 characters).';
      return '';
    },
    duplicate: (r) => (r.supplier_ref && store.overview.some((d) => d.factory_id === r.factory_id && norm(d.supplier_ref) === norm(r.supplier_ref))
      ? 'Duplicate: this supplier reference number already exists for this factory / branch.' : ''),
    fileKey: (r) => (r.supplier_ref ? `${r.factory_id}|${norm(r.supplier_ref)}` : null),
    save: (r) => rpc('create_delivery', { p: { ...r, notification_status: r.notification_status || 'not_notified' } }).then((x) => x.delivery_no),
  },
  receiving: {
    title: 'Import receiving transactions', admin: false, file: 'receiving',
    fields: [
      F('delivery_id', 'Delivery ID', 'delivery', { req: true, ex: 'DLV-2026-00012', note: 'Delivery ID or supplier reference number' }),
      F('arrival_date', 'Arrival date', 'date', { req: true, ex: '2026-12-08' }),
      F('arrival_time', 'Arrival time', 'time', { req: true, ex: '09:15' }),
      F('received_by', 'Received by', 'emp', { req: true, ex: 'Mohamed Hassan' }),
      F('cartons', 'Cartons received', 'int', { req: true, ex: '70' }),
      F('damaged', 'Damaged cartons', 'int', { ex: '0' }),
      F('missing', 'Missing cartons', 'int', { ex: '0' }),
      F('extra', 'Extra cartons', 'int', { ex: '0' }),
      F('notes', 'Notes'),
    ],
    prepare: (r) => ((r.damaged || 0) > r.cartons ? 'Damaged cartons cannot be more than cartons received.' : ''),
    duplicate: (r) => (store.receiving.some((x) => !x.is_voided && x.delivery_id === r.delivery_id && x.arrival_date === r.arrival_date
      && String(x.arrival_time).slice(0, 5) === r.arrival_time && x.cartons_received === r.cartons) ? 'Same transaction already exists' : ''),
    fileKey: (r) => `${r.delivery_id}|${r.arrival_date}|${r.arrival_time}|${r.cartons}`,
    save: (r) => rpc('record_receiving', { p_delivery_id: r.delivery_id, p_arrival_date: r.arrival_date, p_arrival_time: r.arrival_time, p_received_by: r.received_by,
      p_cartons: r.cartons, p_damaged: r.damaged || 0, p_missing: r.missing || 0, p_extra: r.extra || 0, p_notes: r.notes || null }).then((x) => x.txn_no),
  },
  wms: {
    title: 'Import WMS registrations', admin: false, file: 'wms-registrations',
    fields: [
      F('delivery_id', 'Delivery ID', 'delivery', { req: true, ex: 'DLV-2026-00012', note: 'Delivery ID or supplier reference number' }),
      F('date', 'Registration date', 'date', { req: true, ex: '2026-12-08' }),
      F('time', 'Registration time', 'time', { req: true, ex: '11:00' }),
      F('registered_by', 'Registered by', 'emp', { req: true, ex: 'Mohamed Hassan' }),
      F('cartons', 'Cartons registered', 'int', { req: true, min: 1, ex: '50' }),
      F('reference', 'WMS / ERP reference number', 'text', { ex: 'GRN-88412' }),
      F('notes', 'Notes'),
    ],
    prepare: (r) => (r.reference && !/^[A-Za-z0-9][A-Za-z0-9 ._/#-]{0,49}$/.test(r.reference) ? 'WMS reference may contain only letters, numbers, space . _ / # - (max 50).' : ''),
    duplicate: (r) => (store.wms.some((x) => !x.is_voided && x.delivery_id === r.delivery_id && x.registration_date === r.date
      && String(x.registration_time).slice(0, 5) === r.time && x.cartons_registered === r.cartons) ? 'Same transaction already exists' : ''),
    fileKey: (r) => `${r.delivery_id}|${r.date}|${r.time}|${r.cartons}`,
    save: (r) => rpc('record_wms_registration', { p_delivery_id: r.delivery_id, p_date: r.date, p_time: r.time, p_registered_by: r.registered_by,
      p_cartons: r.cartons, p_reference: r.reference || null, p_notes: r.notes || null }).then((x) => x.txn_no),
  },
  discrepancies: {
    title: 'Import discrepancies', admin: false, file: 'discrepancies',
    fields: [
      F('delivery_id', 'Delivery ID', 'delivery', { req: true, ex: 'DLV-2026-00012', note: 'Delivery ID or supplier reference number' }),
      F('disc_type', 'Discrepancy type', 'disc', { req: true, ex: 'Damaged Cartons' }),
      F('quantity', 'Quantity (cartons)', 'int', { req: true, ex: '3' }),
      F('responsible_employee', 'Responsible employee', 'emp', { ex: 'Mohamed Hassan' }),
      F('description', 'Notes / description', 'text', { ex: 'Wet cartons' }),
    ],
    duplicate: (r) => (store.discrepancies.some((x) => x.delivery_id === r.delivery_id && x.disc_type === r.disc_type && x.quantity === r.quantity
      && norm(x.description) === norm(r.description)) ? 'Same transaction already exists' : ''),
    fileKey: (r) => `${r.delivery_id}|${r.disc_type}|${r.quantity}|${norm(r.description)}`,
    save: (r) => rpc('create_discrepancy', { p: { delivery_id: r.delivery_id, disc_type: r.disc_type, quantity: r.quantity, description: r.description || null,
      responsible_employee: r.responsible_employee || null } }).then((x) => x.disc_no),
  },
};

const rpc = (fn, args) => getApi().rpc(fn, args);
// other common column titles people use for the same field (English + Arabic)
const ALIASES = {
  employee_code: ['Employee code', 'Code', 'Emp ID', 'رقم الموظف', 'الكود', 'كود'],
  name: ['Name', 'الاسم'],
  contact_number: ['Phone', 'Mobile', 'Telephone', 'رقم الهاتف', 'الموبايل', 'التليفون', 'رقم التليفون'],
  delivery_id: ['Delivery No', 'Delivery number', 'Supplier reference number', 'رقم مرجع المورد'],
  factory_id: ['Factory', 'Branch', 'Supplier', 'المصنع', 'الفرع', 'المورد'],
  supplier_ref: ['Supplier ref', 'PO', 'PO number', 'مرجع المورد'],
  cartons: ['Cartons', 'Qty', 'Quantity', 'الكراتين', 'الكمية', 'عدد الكراتين'],
  expected_cartons: ['Cartons', 'Qty', 'عدد الكراتين', 'الكراتين'],
  quantity: ['Quantity', 'Qty', 'الكمية'],
  description: ['Description', 'Notes', 'الوصف', 'ملاحظات'],
  arrival_date: ['Date', 'التاريخ'], date: ['Date', 'التاريخ'],
  arrival_time: ['Time', 'الوقت'], time: ['Time', 'الوقت'],
  original_expected_date: ['Expected date', 'Expected arrival date', 'التاريخ المتوقع', 'تاريخ الوصول المتوقع'],
  department: ['Dept', 'القسم', 'الإدارة'],
};

// ---------------------------------------------------------------- public: button + dialog
export function importButton(kind) {
  const k = KINDS[kind];
  if (!k || (k.admin && !store.isAdmin)) return '';
  return `<button class="btn" data-import="${kind}">⇪ Import from file</button>`;
}
document.addEventListener('click', (e) => { const b = e.target.closest('[data-import]'); if (b) openImport(b.dataset.import); });

// ---------------------------------------------------------------- value parsing
const AR_DIGITS = /[٠-٩۰-۹]/g;
const digits = (s) => String(s).replace(AR_DIGITS, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d) >= 0 ? '٠١٢٣٤٥٦٧٨٩'.indexOf(d) : '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
export function norm(s) { return digits(s ?? '').toLowerCase().replace(/[\s*:_\-./()'"“”]+/g, ''); }

function cellValue(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v;
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((x) => x.text).join('');
    if ('result' in v) return cellValue(v.result);
    if ('text' in v) return cellValue(v.text);
    if ('error' in v) return '';
  }
  return typeof v === 'string' ? v.trim() : v;
}
const pad = (n) => String(n).padStart(2, '0');
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function validYmd(y, m, d) { const x = new Date(Date.UTC(y, m - 1, d)); return x.getUTCFullYear() === y && x.getUTCMonth() === m - 1 && x.getUTCDate() === d && y > 1990 && y < 2200; }
function parseDate(v) {
  if (v instanceof Date) return isNaN(v) ? null : `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  if (typeof v === 'number') { if (v < 20000 || v > 80000) return null; return parseDate(new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 86400000)); }
  const s = digits(v).trim();
  let m, y, mo, d;
  if ((m = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[ T].*)?$/.exec(s))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})(?: .*)?$/.exec(s))) [d, mo, y] = [+m[1], +m[2], +m[3]];
  else if ((m = /^(\d{1,2})[- ]([A-Za-z]{3})[A-Za-z]*[- ,]+(\d{4})$/.exec(s)) && MON[m[2].toLowerCase()]) [d, mo, y] = [+m[1], MON[m[2].toLowerCase()], +m[3]];
  else return null;
  return validYmd(y, mo, d) ? `${y}-${pad(mo)}-${pad(d)}` : null;
}
function parseTime(v) {
  if (v instanceof Date) return isNaN(v) ? null : `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}`;
  if (typeof v === 'number') { if (v < 0 || v >= 1) return null; const mins = Math.round(v * 1440); return `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`; }
  const s = digits(v).trim().toLowerCase().replace(/\s*(ص|am)$/, ' am').replace(/\s*(م|pm)$/, ' pm');
  const m = /^(\d{1,2})[:.](\d{2})(?::\d{2})?(?: (am|pm))?$/.exec(s);
  if (!m) return null;
  let h = +m[1]; const mi = +m[2];
  if (m[3] === 'pm' && h < 12) h += 12; if (m[3] === 'am' && h === 12) h = 0;
  return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : null;
}
function parseInt0(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : NaN;
  const s = digits(v).replace(/[,\s]/g, '');
  return /^-?\d+$/.test(s) ? parseInt(s, 10) : NaN;
}
// codes, English labels and Arabic labels all map to the code
function codeMap(group, extra = {}) {
  const m = new Map();
  for (const [code, en] of Object.entries(LABELS[group])) { m.set(norm(code), code); m.set(norm(en), code); if (DICT[en]) m.set(norm(DICT[en]), code); }
  for (const [k, code] of Object.entries(extra)) m.set(norm(k), code);
  return m;
}
const DTYPE = () => codeMap('delivery_type', { main: 'main_warehouse', warehouse: 'main_warehouse', ecommerce: 'ecommerce', online: 'ecommerce', internet: 'ecommerce', 'اونلاين': 'ecommerce', 'خامات': 'material', 'مخزن رئيسي': 'main_warehouse' });
const NOTIF = () => codeMap('notification_status', { yes: 'notified', no: 'not_notified', 'نعم': 'notified', 'لا': 'not_notified' });
const DISC = () => { const m = codeMap('disc_type', { over: 'over_receipt', 'over received': 'over_receipt', 'ناقص': 'missing', 'زيادة': 'extra', 'تالف': 'damaged' }); for (const [k, v] of [...m]) if (v === 'short_shipment') m.delete(k); return m; };
const BOOL = new Map([...['yes', 'true', '1', 'active', 'نعم', 'نشط', 'فعال', 'y'].map((x) => [norm(x), true]), ...['no', 'false', '0', 'inactive', 'لا', 'غير نشط', 'موقوف', 'n'].map((x) => [norm(x), false])]);

function lookupFactory(v) {
  const n = norm(v); const hits = store.factories.filter((f) => norm(f.name) === n);
  return hits.length === 1 ? hits[0].id : null;
}
function lookupEmployee(v) {
  const n = norm(v); const act = store.employees.filter((e) => e.is_active);
  const hits = act.filter((e) => norm(e.name) === n || (e.employee_code && norm(e.employee_code) === n));
  return hits.length === 1 ? hits[0].id : null;
}
function lookupDelivery(v) {
  const n = norm(v);
  let hits = store.overview.filter((d) => norm(d.delivery_no) === n);
  if (!hits.length) hits = store.overview.filter((d) => d.supplier_ref && norm(d.supplier_ref) === n);
  return hits.length === 1 ? hits[0].id : null;
}

function convert(field, raw) {
  const v = cellValue(raw);
  if (v === '' || v === null) return { value: null };
  const str = String(v instanceof Date ? '' : v);
  switch (field.type) {
    case 'date': { const d = parseDate(v); return d ? { value: d } : { error: 'Invalid date' }; }
    case 'time': { const x = parseTime(v); return x ? { value: x } : { error: 'Invalid time' }; }
    case 'int': { const n = parseInt0(v); if (Number.isNaN(n)) return { error: 'Must be a whole number' }; if (n < (field.min ?? 0)) return { error: field.min ? `${field.en} must be at least ${field.min}.` : `${field.en} cannot be negative.` }; return { value: n }; }
    case 'dtype': { const c = DTYPE().get(norm(str)); return c ? { value: c } : { error: 'Unknown value' }; }
    case 'notif': { const c = NOTIF().get(norm(str)); return c ? { value: c } : { error: 'Unknown value' }; }
    case 'disc': { const c = DISC().get(norm(str)); return c ? { value: c } : { error: 'Unknown value' }; }
    case 'bool': { const b = BOOL.get(norm(str)); return b === undefined ? { error: 'Unknown value' } : { value: b }; }
    case 'factory': { const id = lookupFactory(str); return id ? { value: id } : { error: 'Unknown factory / branch' }; }
    case 'emp': { const id = lookupEmployee(str); return id ? { value: id } : { error: 'Unknown employee' }; }
    case 'delivery': { const id = lookupDelivery(str); return id ? { value: id } : { error: 'Unknown delivery' }; }
    default: return { value: str.trim().slice(0, 1000) };
  }
}

// ---------------------------------------------------------------- reading the file
const loaded = {};
function loadScript(src) {
  if (!loaded[src]) loaded[src] = new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s); });
  return loaded[src];
}
function parseCSV(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/)[0] || '';
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
    else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
async function readFile(file) {
  if (/\.csv$/i.test(file.name) || file.type === 'text/csv') return parseCSV(await file.text());
  if (!/\.xlsx$/i.test(file.name)) throw new Error('Choose file (.xlsx or .csv)');
  await loadScript('vendor/exceljs.min.js');
  const wb = new window.ExcelJS.Workbook();
  try { await wb.xlsx.load(await file.arrayBuffer()); } catch { throw new Error('Could not read the file.'); }
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const rows = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => { const a = []; r.eachCell({ includeEmpty: true }, (c, i) => { a[i - 1] = c.value; }); rows[n - 1] = a; });
  return Array.from(rows, (r) => r || []);
}

function headerIndex(kind, rows) {
  const k = KINDS[kind];
  const names = new Map();
  for (const f of k.fields) {
    for (const n of [f.key, f.en, DICT[f.en]]) if (n) names.set(norm(n), f.key);
  }
  for (const f of k.fields) for (const n of ALIASES[f.key] || []) if (!names.has(norm(n))) names.set(norm(n), f.key);
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const map = {}; const unknown = [];
    (rows[i] || []).forEach((h, col) => {
      const title = String(cellValue(h) ?? '').trim();
      const key = names.get(norm(title));
      if (key && !(key in map)) map[key] = col; else if (title) unknown.push(title);
    });
    if (k.fields.filter((f) => f.req).every((f) => f.key in map)) return { row: i, map, unknown };
  }
  return null;
}

function checkRows(kind, rows) {
  const k = KINDS[kind];
  const hdr = headerIndex(kind, rows);
  if (!hdr) throw new Error('The file has no header row the system recognises. Use the template.');
  const out = []; const seen = new Set();
  for (let i = hdr.row + 1; i < rows.length; i++) {
    const raw = rows[i] || [];
    if (!Object.values(hdr.map).some((c) => cellValue(raw[c]) !== '')) continue; // empty line
    const rec = {}; const errs = []; const shown = {};
    for (const f of k.fields) {
      const col = hdr.map[f.key];
      const v = col === undefined ? '' : raw[col];
      shown[f.key] = (() => { const x = cellValue(v); return x instanceof Date ? (f.type === 'time' ? parseTime(x) : parseDate(x)) : String(x ?? ''); })();
      const r = convert(f, v);
      if (r.error) errs.push(`${t(f.en)}: ${t(r.error)}`);
      else if (r.value === null && f.req) errs.push(t(`${f.en} is required.`));
      else { rec[f.key] = r.value; if ((f.type === 'date' || f.type === 'time') && r.value) shown[f.key] = r.value; }
    }
    let status = 'ok', msg = '';
    if (errs.length) { status = 'bad'; msg = errs.join(' · '); }
    else {
      const p = k.prepare && k.prepare(rec);
      const v = k.validate && k.validate(rec);
      if (p || v) { status = 'bad'; msg = t(p || v); }
      else {
        const d = k.duplicate && k.duplicate(rec);
        const fk = k.fileKey && k.fileKey(rec);
        if (d) { status = 'skip'; msg = t(d); }
        else if (fk && seen.has(fk)) { status = 'skip'; msg = t('Same row appears earlier in the file'); }
        if (fk) seen.add(fk);
      }
    }
    out.push({ line: i + 1, rec, shown, status, msg });
  }
  out.unknown = hdr.unknown;
  return out;
}

// ---------------------------------------------------------------- template
async function downloadTemplate(kind) {
  const k = KINDS[kind];
  await loadScript('vendor/exceljs.min.js');
  const wb = new window.ExcelJS.Workbook();
  wb.creator = 'Sayed Abdelghany'; wb.company = 'Sayed Abdelghany';
  const ws = wb.addWorksheet(t('Data'), { views: [{ state: 'frozen', ySplit: 1, rightToLeft: isAr }] });
  const head = k.fields.map((f) => t(f.en) + (f.req ? ' *' : ''));
  const hr = ws.addRow(head);
  hr.eachCell((c, i) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: k.fields[i - 1].req ? 'FF0F766E' : 'FF475569' } };
    c.alignment = { vertical: 'middle', wrapText: true };
  });
  hr.height = 30;
  k.fields.forEach((f, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(14, Math.min(34, head[i].length + 4));
    if (['date', 'time', 'int'].includes(f.type) || f.key === 'contact_number' || f.key === 'employee_code' || f.key === 'supplier_ref') col.numFmt = '@'; // keep as typed
  });
  // instructions sheet
  const ins = wb.addWorksheet(t('Instructions'), { views: [{ rightToLeft: isAr }] });
  ins.columns = [{ width: 32 }, { width: 10 }, { width: 58 }, { width: 24 }];
  ins.addRow([t(k.title)]).font = { bold: true, size: 13, color: { argb: 'FF0F766E' } };
  ins.addRow([t('Only the first worksheet is read. Column titles may be in English or Arabic.')]);
  ins.addRow([t('Every row is saved through the same checks as the screens (for example WMS cartons can never exceed received cartons). Rows that fail are listed with the reason and nothing else is changed.')]);
  ins.addRow([]);
  const h2 = ins.addRow([t('Column'), t('Required'), t('Accepted values / format'), t('Example')]);
  h2.font = { bold: true };
  for (const f of k.fields) ins.addRow([t(f.en), f.req ? t('Yes') : '', formatHint(f), ['bool', 'dtype', 'notif', 'disc'].includes(f.type) ? t(f.ex || '') : (f.ex || '')]);
  ins.addRow([]);
  ins.addRow(['Developed & Owned By: Sayed Abdelghany · Copyright © 2026 Sayed Abdelghany. All Rights Reserved.']).font = { italic: true, size: 8, color: { argb: 'FF64748B' } };
  const buf = await wb.xlsx.writeBuffer();
  const { downloadBlob } = await import('./export.js');
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `import-template_${k.file}.xlsx`);
}
function formatHint(f) {
  const lab = (g) => Object.values(LABELS[g]).filter((x) => !/Short Shipment/.test(x)).map((x) => t(x)).join(' / ');
  const map = {
    date: isAr ? 'تاريخ: 2026-12-20 أو 20/12/2026' : 'Date: 2026-12-20 or 20/12/2026',
    time: isAr ? 'وقت 24 ساعة: 14:30' : '24-hour time: 14:30',
    int: isAr ? 'رقم صحيح' : 'Whole number',
    dtype: lab('delivery_type'), notif: lab('notification_status'), disc: lab('disc_type'),
    bool: isAr ? 'نشط / غير نشط (فاضي = نشط)' : 'Active / Inactive (empty = Active)',
    factory: isAr ? 'اسم المصنع / الفرع كما هو مسجل في النظام' : 'Factory / branch name exactly as in the system',
    emp: isAr ? 'اسم الموظف أو كوده كما هو مسجل في النظام' : 'Employee name or Employee ID as in the system',
    delivery: isAr ? 'رقم الشحنة (DLV-…) أو رقم مرجع المورد' : 'Delivery ID (DLV-…) or supplier reference number',
    text: isAr ? 'نص' : 'Text',
  };
  return [map[f.type] || map.text, f.note ? t(f.note) : ''].filter(Boolean).join(' — ');
}

// ---------------------------------------------------------------- dialog
export function openImport(kind) {
  const k = KINDS[kind];
  if (!k) return;
  if (k.admin && !store.isAdmin) { toast('Access denied: administrator permission required.', 'error'); return; }
  let checked = null; let imported = false;
  const body = document.createElement('div');
  body.innerHTML = `<div class="import-steps">
    <div class="step"><h3>1. <span>${esc('Download template (Excel)')}</span></h3>
      <p class="small muted">${esc('Only the first worksheet is read. Column titles may be in English or Arabic.')}</p>
      <button class="btn btn-sm" type="button" data-tpl>⬇ ${esc('Download template (Excel)')}</button></div>
    <div class="step"><h3>2. <span>${esc('Choose file (.xlsx or .csv)')}</span></h3>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><input type="file" name="impfile" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      <button class="btn btn-sm btn-primary" type="button" data-check>${esc('Check file')}</button></div>
      <p class="small muted" style="margin:6px 0 0">${esc('Every row is saved through the same checks as the screens (for example WMS cartons can never exceed received cartons). Rows that fail are listed with the reason and nothing else is changed.')}</p></div>
    <div class="step" data-result hidden></div></div>`;
  const dlg = modal({ title: k.title, body, wide: true, actions: [{ label: 'Close' }], onClose: () => { if (imported) loadAll().catch(() => {}); } });
  $('[data-tpl]', body).onclick = () => downloadTemplate(kind).catch((e) => toast(e.message, 'error'));
  $('[data-check]', body).onclick = async () => {
    const file = $('[name=impfile]', body).files[0];
    const box = $('[data-result]', body);
    if (!file) { toast(t('Choose a file first.'), 'error'); return; }
    box.hidden = false; box.innerHTML = `<div class="loading"><span class="spinner"></span>${esc('Please wait…')}</div>`;
    try {
      const rows = await readFile(file);
      checked = checkRows(kind, rows);
      if (!checked.length) throw new Error('No rows found in the file.');
      renderResult(box, kind, checked, false);
    } catch (e) { box.innerHTML = `<div class="form-error">${esc(t(e.message))}</div>`; }
  };
  body.addEventListener('click', async (e) => {
    if (e.target.closest('[data-run]')) {
      const btn = e.target.closest('[data-run]'); btn.disabled = true;
      const box = $('[data-result]', body);
      imported = true;
      const todo = checked.filter((r) => r.status === 'ok');
      let n = 0;
      for (const r of todo) {
        n++; btn.textContent = `${t('Importing…')} ${n} / ${todo.length}`;
        try { const id = await k.save(r.rec); r.status = 'done'; r.msg = `${t('Imported')}: ${id}`; }
        catch (err) { r.status = 'bad'; r.msg = t(err.message || String(err)); }
        renderResult(box, kind, checked, true);
      }
      renderResult(box, kind, checked, true);
      toast(t('Import finished.'));
      try { await loadAll(); } catch { /* live refresh will retry */ }
    }
    if (e.target.closest('[data-dlres]')) downloadResult(kind, checked).catch((er) => toast(er.message, 'error'));
  });
  return dlg;
}

function renderResult(box, kind, rows, after) {
  const k = KINDS[kind];
  const c = (s) => rows.filter((r) => r.status === s).length;
  const cols = k.fields.filter((f) => f.key !== 'notes');
  const st = { ok: 'Ready', bad: 'Error', skip: 'Skipped', done: 'Imported' };
  box.innerHTML = `<h3>3. <span>${esc(after ? 'Import finished.' : 'Check file')}</span></h3>
    <div class="import-summary">
      ${after ? `<span>${esc('Imported')}: <b>${c('done')}</b></span>` : `<span>${esc('Rows ready to import')}: <b>${c('ok')}</b></span>`}
      <span>${esc('Rows with errors (will be skipped)')}: <b>${c('bad')}</b></span>
      <span>${esc('Already in the system (will be skipped)')}: <b>${c('skip')}</b></span></div>
    ${rows.unknown && rows.unknown.length ? `<div class="form-error" role="alert"><span>${esc('Columns not recognised (their data will NOT be imported)')}</span>: <span dir="auto" class="no-i18n">${esc(rows.unknown.join(' · '))}</span></div>` : ''}
    <div class="import-table"><table><thead><tr><th>${esc('Row')}</th>${cols.map((f) => `<th>${esc(f.en)}</th>`).join('')}<th>${esc('Result')}</th></tr></thead>
    <tbody>${rows.map((r) => `<tr class="${r.status}"><td>${r.line}</td>${cols.map((f) => `<td dir="auto">${esc(r.shown[f.key])}</td>`).join('')}
      <td><span class="badge tone-${{ ok: 'info', bad: 'bad', skip: 'gray', done: 'good' }[r.status]}">${esc(st[r.status])}</span> <span class="small">${esc(r.msg)}</span></td></tr>`).join('')}</tbody></table></div>
    <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap">
      ${!after && c('ok') ? `<button class="btn btn-primary" type="button" data-run><span>${esc('Import')}</span> (${c('ok')})</button>` : ''}
      <button class="btn btn-sm" type="button" data-dlres>⬇ ${esc('Download result (Excel)')}</button></div>`;
}

async function downloadResult(kind, rows) {
  const k = KINDS[kind];
  await loadScript('vendor/exceljs.min.js');
  const wb = new window.ExcelJS.Workbook();
  const ws = wb.addWorksheet(t('Result'), { views: [{ rightToLeft: isAr }] });
  const st = { ok: 'Ready', bad: 'Error', skip: 'Skipped', done: 'Imported' };
  ws.addRow([t('Row'), ...k.fields.map((f) => t(f.en)), t('Result'), t('Details')]).font = { bold: true };
  for (const r of rows) ws.addRow([r.line, ...k.fields.map((f) => r.shown[f.key]), t(st[r.status]), r.msg]);
  ws.columns.forEach((c) => { c.width = 18; });
  const buf = await wb.xlsx.writeBuffer();
  const { downloadBlob } = await import('./export.js');
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `import-result_${k.file}_${stamp()}.xlsx`);
}
