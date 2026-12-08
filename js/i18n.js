// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Language layer: English (default) / Arabic (right-to-left).
// The screens are written in English; in Arabic mode every visible text, placeholder, tooltip, message and
// export label is translated from the dictionary in i18n-ar.js. Data typed by users (names, notes, references)
// is never translated. Ownership / copyright text is intentionally kept as written.
import { DICT, PATTERNS } from './i18n-ar.js';

const KEY = 'idcs_lang'; // UI preference only (no operational data is stored in the browser)
function readLang() { try { return localStorage.getItem(KEY) === 'ar' ? 'ar' : 'en'; } catch { return 'en'; } }

export const LANG = readLang();
export const isAr = LANG === 'ar';

export function setLang(l) {
  try { localStorage.setItem(KEY, l === 'ar' ? 'ar' : 'en'); } catch { /* private mode */ }
  location.reload();
}

// translate one string (keeps surrounding whitespace); unknown strings are returned unchanged
export function t(s) {
  if (!isAr || s === null || s === undefined) return s;
  const str = String(s);
  if (!/[A-Za-z]/.test(str)) return str;
  const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(str);
  const core = m[2];
  const out = tr(core);
  return out === core ? str : m[1] + out + m[3];
}

function tr(core) {
  if (Object.prototype.hasOwnProperty.call(DICT, core)) return DICT[core];
  const norm = core.replace(/\s+/g, ' ');
  if (norm !== core && Object.prototype.hasOwnProperty.call(DICT, norm)) return DICT[norm];
  for (const [re, fn] of PATTERNS) {
    const mm = re.exec(norm);
    if (mm) return typeof fn === 'function' ? fn(mm, tr) : fn;
  }
  // icons / sort arrows glued to a label: "▲ Name", "⬇ Download", "Save ✓"
  const ic = /^([^A-Za-z0-9\s]{1,3}\s*)?([\s\S]*?)(\s*[^A-Za-z0-9\s.)…]{1,3})?$/.exec(norm);
  if (ic && (ic[1] || ic[3]) && ic[2] && ic[2] !== norm) {
    const inner = tr(ic[2]);
    if (inner !== ic[2]) return (ic[1] || '') + inner + (ic[3] || '');
  }
  return core;
}

// ---------------------------------------------------------------- DOM translation
const ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'CODE', 'PRE']);
function skipped(el) {
  return !el || el.closest('[dir="auto"],.no-i18n,code,pre,textarea,script,style') !== null;
}

function translateText(node) {
  const v = node.nodeValue;
  if (!v || !/[A-Za-z]/.test(v)) return;
  if (skipped(node.parentElement) || SKIP_TAGS.has(node.parentElement?.tagName)) return;
  const n = t(v);
  if (n !== v) node.nodeValue = n;
}
function translateAttrs(el) {
  if (skipped(el)) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v && /[A-Za-z]/.test(v)) { const n = t(v); if (n !== v) el.setAttribute(a, n); }
  }
}
export function translateTree(root) {
  if (!isAr || !root) return;
  if (root.nodeType === 3) return translateText(root);
  if (root.nodeType !== 1) return;
  translateAttrs(root);
  root.querySelectorAll('[placeholder],[title],[aria-label]').forEach(translateAttrs);
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let n; while ((n = w.nextNode())) translateText(n);
}

export function startDomTranslation() {
  document.documentElement.lang = LANG;
  document.documentElement.dir = isAr ? 'rtl' : 'ltr';
  if (!isAr) return;
  translateTree(document.body);
  const titleEl = document.querySelector('title');
  const fixTitle = () => { const n = t(document.title); if (n !== document.title) document.title = n; };
  fixTitle();
  new MutationObserver((muts) => {
    for (const m of muts) {
      if (m.type === 'characterData') translateText(m.target);
      else if (m.type === 'attributes') translateAttrs(m.target);
      else m.addedNodes.forEach(translateTree);
    }
  }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  if (titleEl) new MutationObserver(fixTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
  // native confirm() dialogs
  const nativeConfirm = window.confirm.bind(window);
  window.confirm = (msg) => nativeConfirm(String(msg).split('\n').map(t).join('\n'));
}

// ---------------------------------------------------------------- exports (PDF / Excel / CSV / Print)
// Translates the labels of a report object. Cell values are translated only when they are fixed labels
// (statuses, types, Valid / Voided …) - free text typed by users stays as it is.
export function translateReport(r) {
  if (!isAr || !r) return r;
  const cell = (v) => (typeof v === 'string' ? t(v) : v);
  return {
    ...r,
    title: t(r.title), subtitle: r.subtitle ? t(r.subtitle) : r.subtitle, dateRange: r.dateRange ? t(r.dateRange) : r.dateRange,
    filters: (r.filters || []).map(([k, v]) => [t(k), cell(v)]),
    kpis: (r.kpis || []).map(([k, v]) => [t(k), v]),
    images: (r.images || []).map((i) => ({ ...i, title: t(i.title) })),
    sections: (r.sections || []).map((s) => ({
      ...s, title: t(s.title), sheetName: s.sheetName ? t(s.sheetName) : s.sheetName,
      columns: s.columns.map((c) => ({ ...c, label: t(c.label) })),
      rows: s.rows.map((row) => row.map((v, i) => (s.columns[i] && (!s.columns[i].type || s.columns[i].type === 'text') ? cell(v) : v))),
      totals: s.totals ? s.totals.map((v, i) => (i === 0 ? t(v) : v)) : s.totals,
    })),
  };
}
