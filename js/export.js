// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Universal PDF (jsPDF + AutoTable, Arabic via Amiri font), Excel (ExcelJS .xlsx), CSV and Print.
//
// A "report" object drives every format:
//  { title, subtitle?, dateRange?, filters: [[label, value]], kpis: [[label, value]],
//    images?: [{ title, dataUrl }], sections: [{ title, sheetName?, columns: [{label,type}], rows: [[...]], totals? }],
//    orientation?: 'landscape'|'portrait', fileName? }
import { APP, fmtDate, fmtTime, fmtDateTime, num, pct, hasArabic, slug, stamp, getTimezone } from './util.js';
import { t, isAr } from './i18n.js';
const recs = (n) => (isAr ? `(${n} سجل)` : `(${n} record${n === 1 ? '' : 's'})`);
const RTL = (arr) => (isAr ? [...arr].reverse() : arr);

const loaded = {};
function loadScript(src) {
  if (!loaded[src]) {
    loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('Could not load ' + src)); document.head.appendChild(s);
    });
  }
  return loaded[src];
}

function generatedAt() { return fmtDateTime(new Date().toISOString()) + ` (${getTimezone()})`; }

function fmtCell(v, type) {
  if (v === null || v === undefined) return '';
  switch (type) {
    case 'date': return fmtDate(v);
    case 'time': return fmtTime(v);
    case 'datetime': return fmtDateTime(v);
    case 'num': return typeof v === 'number' || /^-?\d+(\.\d+)?$/.test(String(v)) ? num(v) : String(v);
    case 'pct': return v === '' ? '' : pct(v);
    default: return String(v);
  }
}

function fileName(report, ext) { return `${report.fileName || slug(report.title || 'report')}_${stamp()}.${ext}`; }

export function downloadBlob(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}

function metaRows(report) {
  const rows = [];
  if (report.dateRange) rows.push([t('Date range'), report.dateRange]);
  for (const f of report.filters || []) if (f[1] !== '' && f[1] !== null && f[1] !== undefined) rows.push(f);
  if (!report.dateRange && !(report.filters || []).length) rows.push([t('Filters'), t('None (all records)')]);
  return rows;
}

// ================================================================ PDF
let fontCache = null;
async function amiri() {
  if (fontCache) return fontCache;
  const toB64 = async (url) => {
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  };
  fontCache = { regular: await toB64('vendor/fonts/Amiri-Regular.ttf'), bold: await toB64('vendor/fonts/Amiri-Bold.ttf') };
  return fontCache;
}

export async function exportPDF(report) {
  await loadScript('vendor/jspdf.umd.min.js');
  await loadScript('vendor/jspdf.plugin.autotable.min.js');
  const { jsPDF } = window.jspdf;
  const maxCols = Math.max(0, ...(report.sections || []).map((s) => s.columns.length));
  const orientation = report.orientation || (maxCols > 7 ? 'landscape' : 'portrait');
  const doc = new jsPDF({ orientation, unit: 'pt', format: 'a4', compress: true });
  const f = await amiri();
  doc.addFileToVFS('Amiri-Regular.ttf', f.regular); doc.addFont('Amiri-Regular.ttf', 'Amiri', 'normal');
  doc.addFileToVFS('Amiri-Bold.ttf', f.bold); doc.addFont('Amiri-Bold.ttf', 'Amiri', 'bold');
  doc.setProperties({ title: `${report.title} - ${APP.name}`, author: APP.owner, creator: `${APP.name} v${APP.version}`, subject: APP.copyright });

  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 36;
  const TOP = 64, BOTTOM = 46;
  const gen = generatedAt();
  const X0 = isAr ? W - M : M, AL = isAr ? { align: 'right' } : {};
  // jsPDF shapes pure Arabic correctly but scrambles lines that MIX Arabic with Latin text, numbers or brackets
  // ("تاريخ الإنشاء: 08-Dec-2026 (UTC)"). So mixed lines are split into runs (Arabic / Latin+digits / neutral)
  // and each run is placed by us in bidi order: Arabic runs go to jsPDF alone, Latin runs are drawn as-is,
  // neutral runs (spaces, brackets, ":") take the paragraph direction (reversed + brackets mirrored when RTL).
  const AR_CH = '؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿';
  const LT_CH = 'A-Za-z0-9À-ɏ';
  const TOK = new RegExp(`[${AR_CH}]+|[${LT_CH}]+|[^${AR_CH}${LT_CH}]+`, 'g');
  const isArTok = (s) => new RegExp(`[${AR_CH}]`).test(s), isLtTok = (s) => new RegExp(`[${LT_CH}]`).test(s);
  const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '<': '>', '>': '<', '{': '}', '}': '{' };
  function bidiRuns(s) {
    const raw = String(s).match(TOK) || [];
    const k = raw.map((x) => (isArTok(x) ? 'ar' : isLtTok(x) ? 'lt' : 'n'));
    const firstStrong = k.find((x) => x !== 'n');
    const rtl = firstStrong !== 'lt';
    // a neutral between two runs of the same kind joins them; otherwise it follows the paragraph direction
    const kinds = k.map((x, i) => {
      if (x !== 'n') return x;
      const prev = k.slice(0, i).reverse().find((y) => y !== 'n'), next = k.slice(i + 1).find((y) => y !== 'n');
      return prev && prev === next ? prev : 'n';
    });
    const runs = [];
    raw.forEach((text, i) => { const last = runs[runs.length - 1]; if (last && last.kind === kinds[i]) last.text += text; else runs.push({ kind: kinds[i], text }); });
    // bracket pairs: a ")" closing a "(" opened inside a Latin run belongs to that run ("13:53 (UTC)")
    for (let i = 1; i < runs.length; i++) {
      const p = runs[i - 1], r = runs[i];
      if (p.kind !== 'lt' || r.kind !== 'n') continue;
      let open = (p.text.match(/[([]/g) || []).length - (p.text.match(/[)\]]/g) || []).length;
      let j = 0; while (open > 0 && j < r.text.length && /[)\]]/.test(r.text[j])) { j++; open--; }
      if (j) { p.text += r.text.slice(0, j); r.text = r.text.slice(j); }
    }
    return { rtl, runs: runs.filter((r) => r.text) };
  }
  const runFont = (r, bold) => doc.setFont(r.kind === 'lt' ? 'helvetica' : 'Amiri', bold ? 'bold' : 'normal');
  const runText = (r, rtl) => (r.kind === 'n' && rtl ? [...r.text].reverse().map((c) => MIRROR[c] || c).join('') : r.text);
  const runWidth = (r, rtl, bold) => {
    runFont(r, bold);
    const s = runText(r, rtl);
    return doc.getTextWidth(r.kind === 'ar' && doc.processArabic ? doc.processArabic(s) : s);
  };
  // draws s so that it ends at `right` (RTL lines) / starts at right - width (LTR lines); returns the width
  function drawMixed(s, right, y, bold) {
    const { rtl, runs } = bidiRuns(s);
    const ws = runs.map((r) => runWidth(r, rtl, bold));
    const total = ws.reduce((a, b) => a + b, 0);
    const order = runs.map((r, i) => i);
    let x = rtl ? right : right - total;
    for (const i of order) {
      const r = runs[i]; runFont(r, bold);
      if (rtl) { doc.text(runText(r, rtl), x, y, { align: 'right' }); x -= ws[i]; }
      else { doc.text(runText(r, rtl), x, y); x += ws[i]; }
    }
    return total;
  }
  const mixedWidth = (s, bold) => { const { rtl, runs } = bidiRuns(s); return runs.reduce((a, r) => a + runWidth(r, rtl, bold), 0); };
  const txt = (s, x, y, opt = {}) => {
    if (!hasArabic(s)) { doc.setFont('helvetica', opt.bold ? 'bold' : 'normal'); doc.text(String(s), x, y, opt.align ? { align: opt.align } : undefined); return; }
    const w = mixedWidth(s, opt.bold);
    const right = opt.align === 'right' ? x : opt.align === 'center' ? x + w / 2 : x + w;
    drawMixed(s, right, y, opt.bold);
  };

  // ---- title block
  let y = TOP + 6;
  doc.setTextColor(15, 23, 42); doc.setFontSize(18); txt(report.title, X0, y, { bold: true, ...AL }); y += 18;
  if (report.subtitle) { doc.setFontSize(10.5); doc.setTextColor(71, 85, 105); txt(report.subtitle, X0, y, AL); y += 14; }
  doc.setFontSize(9); doc.setTextColor(71, 85, 105); txt(`${t('Generated')}: ${gen}`, X0, y, AL); y += 8;

  const autoTable = (o) => { doc.autoTable(o); return doc.lastAutoTable.finalY; };
  const arabicHook = (data) => {
    const t = Array.isArray(data.cell.text) ? data.cell.text.join(' ') : String(data.cell.text || '');
    if (hasArabic(t)) { data.cell.styles.font = 'Amiri'; data.cell.styles.fontStyle = data.cell.styles.fontStyle === 'bold' ? 'bold' : 'normal'; }
  };
  // Arabic cells: autoTable sizes the cell (and wraps lines), we draw the text ourselves with drawMixed
  const arabicWill = (data) => {
    const lines = Array.isArray(data.cell.text) ? data.cell.text : [String(data.cell.text || '')];
    if (lines.some(hasArabic)) { data.cell.__ar = lines; data.cell.text = []; }
  };
  const arabicDid = (data) => {
    const c = data.cell, lines = c.__ar;
    if (!lines) return;
    const st = c.styles, fs = st.fontSize, bold = st.fontStyle === 'bold';
    doc.setFontSize(fs);
    const col = Array.isArray(st.textColor) ? st.textColor : [st.textColor, st.textColor, st.textColor];
    doc.setTextColor(...col);
    const lh = fs * doc.getLineHeightFactor();
    const top = st.valign === 'middle' ? c.y + (c.height - lines.length * lh) / 2 : c.y + c.padding('top');
    lines.forEach((ln, i) => {
      const y = top + i * lh + fs * 0.8;
      const w = mixedWidth(ln, bold);
      const right = st.halign === 'right' ? c.x + c.width - c.padding('right')
        : st.halign === 'center' ? c.x + (c.width + w) / 2 : c.x + c.padding('left') + w;
      drawMixed(ln, right, y, bold);
    });
  };
  const hooks = { didParseCell: arabicHook, willDrawCell: arabicWill, didDrawCell: arabicDid };
  const meta = metaRows(report);
  y = autoTable({
    startY: y + 6, margin: { left: M, right: M, top: TOP, bottom: BOTTOM }, theme: 'plain', styles: { fontSize: 8.5, cellPadding: 2.5, textColor: [30, 41, 59] },
    columnStyles: isAr ? { 1: { fontStyle: 'bold', cellWidth: 110, halign: 'right' }, 0: { halign: 'right' } } : { 0: { fontStyle: 'bold', cellWidth: 110 } },
    body: meta.map(([k, v]) => RTL([k, String(v)])), ...hooks,
  });

  if (report.kpis && report.kpis.length) {
    const per = orientation === 'landscape' ? 4 : 3;
    const body = [];
    for (let i = 0; i < report.kpis.length; i += per) {
      const row = [];
      for (let j = 0; j < per; j++) { const k = report.kpis[i + j]; row.push(k ? `${k[0]}` : '', k ? String(k[1]) : ''); }
      body.push(RTL(row));
    }
    const cs = {}; for (let j = 0; j < per; j++) { const a = j * 2, b = j * 2 + 1; const [lab, val] = isAr ? [per * 2 - 1 - a, per * 2 - 1 - b] : [a, b]; cs[lab] = { textColor: [71, 85, 105], halign: isAr ? 'right' : 'left' }; cs[val] = { fontStyle: 'bold', halign: isAr ? 'left' : 'right', textColor: [15, 23, 42] }; }
    doc.setFontSize(11); doc.setTextColor(15, 23, 42); txt(t('Summary'), X0, y + 18, { bold: true, ...AL });
    y = autoTable({
      startY: y + 24, margin: { left: M, right: M, top: TOP, bottom: BOTTOM }, theme: 'grid', body, columnStyles: cs, rowPageBreak: 'avoid',
      styles: { fontSize: 8.5, cellPadding: 4, lineColor: [226, 232, 240], lineWidth: 0.5 }, ...hooks,
    });
  }

  // ---- chart images (2 per row)
  if (report.images && report.images.length) {
    const gap = 14, iw = (W - 2 * M - gap) / 2, ih = iw * 0.55;
    y += 16;
    for (let i = 0; i < report.images.length; i++) {
      const col = i % 2;
      if (col === 0 && y + ih + 20 > H - BOTTOM) { doc.addPage(); y = TOP + 4; }
      const x = M + col * (iw + gap);
      doc.setFontSize(9.5); doc.setTextColor(15, 23, 42); txt(report.images[i].title, x, y + 10, { bold: true });
      doc.setDrawColor(226, 232, 240); doc.rect(x, y + 14, iw, ih);
      try {
        const pr = doc.getImageProperties(report.images[i].dataUrl);
        const bw = iw - 8, bh = ih - 8, s = Math.min(bw / pr.width, bh / pr.height);   // keep aspect ratio
        const w = pr.width * s, hh = pr.height * s;
        doc.addImage(report.images[i].dataUrl, 'PNG', x + 4 + (bw - w) / 2, y + 18 + (bh - hh) / 2, w, hh, undefined, 'FAST');
      } catch { /* empty chart */ }
      if (col === 1 || i === report.images.length - 1) y += ih + 26;
    }
  }

  // ---- data tables
  for (const sec of report.sections || []) {
    if (y + 60 > H - BOTTOM) { doc.addPage(); y = TOP - 10; }
    doc.setFontSize(11.5); doc.setTextColor(15, 23, 42); txt(`${sec.title}  ${recs(sec.rows.length)}`, X0, y + 22, { bold: true, ...AL });
    const numericIdx = new Set(sec.columns.map((c, i) => (['num', 'pct'].includes(c.type) ? i : -1)).filter((i) => i >= 0));
    const nc = sec.columns.length, ci = (i) => (isAr ? nc - 1 - i : i);
    const colStyles = {}; if (isAr) for (let i = 0; i < nc; i++) colStyles[i] = { halign: 'right' }; numericIdx.forEach((i) => { colStyles[ci(i)] = { halign: isAr ? 'left' : 'right' }; });
    y = autoTable({
      startY: y + 28, margin: { left: M, right: M, top: TOP, bottom: BOTTOM },
      head: [RTL(sec.columns.map((c) => c.label))],
      body: sec.rows.length ? sec.rows.map((r) => RTL(r.map((v, i) => fmtCell(v, sec.columns[i].type)))) : [[{ content: t('No records'), colSpan: sec.columns.length, styles: { halign: 'center', textColor: [100, 116, 139] } }]],
      foot: sec.totals ? [RTL(sec.totals.map((v, i) => (i === 0 ? v : fmtCell(v, sec.columns[i].type))))] : undefined,
      showHead: 'everyPage', showFoot: 'lastPage', rowPageBreak: 'avoid', theme: 'striped',
      styles: { fontSize: sec.columns.length > 12 ? 6.4 : sec.columns.length > 8 ? 7.2 : 8.2, cellPadding: 3, overflow: 'linebreak', valign: 'middle' },
      headStyles: { fillColor: [15, 118, 110], textColor: 255, fontStyle: 'bold' },
      footStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [248, 250, 252] }, columnStyles: colStyles, ...hooks,
    });
  }

  // ---- header & footer on every page
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFillColor(15, 118, 110); doc.rect(0, 0, W, 4, 'F');
    doc.setFontSize(9); doc.setTextColor(15, 118, 110); txt(t(APP.name), X0, 26, { bold: true, ...AL });
    doc.setTextColor(100, 116, 139); doc.setFontSize(8.5); txt(report.title, isAr ? M : W - M, 26, isAr ? {} : { align: 'right' });
    doc.setDrawColor(226, 232, 240); doc.line(M, 34, W - M, 34);
    doc.line(M, H - 32, W - M, H - 32);
    doc.setFontSize(7.5); doc.setTextColor(100, 116, 139);
    txt(`System Owner: ${APP.owner}  ·  ${APP.copyright}`, M, H - 20);
    txt(t(`Page ${p} of ${pages}`), W - M, H - 20, { align: 'right' });
    txt(`${t('Generated')} ${gen}`, W - M, H - 10, { align: 'right' });
  }
  const blob = doc.output('blob');
  if (!blob || blob.size < 1000) throw new Error('PDF generation produced an empty file.');
  downloadBlob(blob, fileName(report, 'pdf'));
}

// ================================================================ EXCEL
function excelValue(v, type) {
  if (v === null || v === undefined || v === '') return null;
  if (type === 'date' && /^\d{4}-\d{2}-\d{2}/.test(String(v))) { const [y, m, d] = String(v).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  if (type === 'datetime') {
    const s = fmtDateTime(v); const m = /^(\d{2})-(\w{3})-(\d{4}) (\d{2}):(\d{2})$/.exec(s);
    if (!m) return String(v);
    const mon = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].indexOf(m[2]);
    return new Date(Date.UTC(+m[3], mon, +m[1], +m[4], +m[5]));
  }
  if (type === 'time') return String(v).slice(0, 5);
  if (type === 'num') { const n = Number(v); return Number.isFinite(n) ? n : String(v); }
  if (type === 'pct') { const n = Number(v); return Number.isFinite(n) ? n / 100 : String(v); }
  return String(v);
}
const NUMFMT = { date: 'dd-mmm-yyyy', datetime: 'dd-mmm-yyyy hh:mm', num: '#,##0', pct: '0.0%' };

export async function exportExcel(report) {
  await loadScript('vendor/exceljs.min.js');
  const wb = new window.ExcelJS.Workbook();
  wb.creator = APP.owner; wb.lastModifiedBy = APP.owner; wb.company = APP.owner; wb.title = report.title;
  wb.subject = APP.name; wb.description = APP.copyright; wb.created = new Date();
  const used = new Set();
  const sheetName = (n) => {
    let s = String(n || 'Sheet').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31).trim() || 'Sheet';
    let k = 2; while (used.has(s.toLowerCase())) { s = `${s.slice(0, 27)} (${k++})`; }
    used.add(s.toLowerCase()); return s;
  };
  const dark = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
  const thin = { style: 'thin', color: { argb: 'FFCBD5E1' } };
  const footer = `&L${APP.copyright}&R&P / &N`;

  // summary / info sheet
  const info = wb.addWorksheet(sheetName(t('Report Info')), { views: [{ showGridLines: false, rightToLeft: isAr }] });
  info.columns = [{ width: 34 }, { width: 60 }];
  info.addRow([t(APP.name)]).font = { bold: true, size: 14, color: { argb: 'FF0F766E' } };
  info.addRow([report.title]).font = { bold: true, size: 12 };
  info.addRow([]);
  const kv = [[t('Generated'), generatedAt()], ['System Owner', APP.owner], ['Copyright', APP.copyright], ...metaRows(report)];
  kv.forEach(([k, v]) => { const r = info.addRow([k, String(v)]); r.getCell(1).font = { bold: true }; });
  if (report.kpis && report.kpis.length) {
    info.addRow([]);
    info.addRow([t('Summary KPIs')]).font = { bold: true, size: 12 };
    report.kpis.forEach(([k, v]) => {
      const n = typeof v === 'number' ? v : (/^-?[\d,]+(\.\d+)?$/.test(String(v)) ? Number(String(v).replace(/,/g, '')) : null);
      const pctv = /%$/.test(String(v)) ? Number(String(v).replace(/[%,]/g, '')) / 100 : null;
      const r = info.addRow([k, pctv !== null ? pctv : n !== null ? n : String(v)]);
      r.getCell(1).font = { bold: true };
      if (pctv !== null) r.getCell(2).numFmt = '0.0%'; else if (n !== null) r.getCell(2).numFmt = '#,##0';
      r.getCell(2).alignment = { horizontal: isAr ? 'right' : 'left' };
    });
  }
  info.headerFooter.oddFooter = footer;

  for (const sec of report.sections || []) {
    const ws = wb.addWorksheet(sheetName(sec.sheetName || sec.title));
    const n = sec.columns.length;
    ws.addRow([t(APP.name)]).font = { bold: true, size: 12, color: { argb: 'FF0F766E' } };
    ws.addRow([`${sec.title}`]).font = { bold: true, size: 11 };
    ws.addRow([`${t('Generated')} ${generatedAt()}  ·  ${APP.copyright}`]).font = { size: 9, color: { argb: 'FF64748B' } };
    const HR = 5;
    ws.addRow([]);
    const hr = ws.addRow(sec.columns.map((c) => c.label));
    hr.eachCell((c) => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = dark; c.border = { top: thin, bottom: thin, left: thin, right: thin }; c.alignment = { vertical: 'middle', wrapText: true }; });
    hr.height = 30;
    for (const row of sec.rows) {
      const r = ws.addRow(row.map((v, i) => excelValue(v, sec.columns[i].type)));
      r.eachCell({ includeEmpty: true }, (c, i) => {
        const t = sec.columns[i - 1] && sec.columns[i - 1].type;
        if (NUMFMT[t]) c.numFmt = NUMFMT[t];
        c.border = { bottom: { style: 'hair', color: { argb: 'FFE2E8F0' } } };
        if (typeof c.value === 'string' && hasArabic(c.value)) c.alignment = { horizontal: 'right', readingOrder: 'rtl' };
      });
    }
    if (sec.totals) {
      const tr = ws.addRow(sec.totals.map((v, i) => (i === 0 ? v : excelValue(v, sec.columns[i].type))));
      tr.eachCell((c, i) => { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } }; const t = sec.columns[i - 1]?.type; if (NUMFMT[t]) c.numFmt = NUMFMT[t]; });
    }
    ws.addRow([]);
    ws.addRow([`${APP.copyright}  ·  System Owner: ${APP.owner}`]).font = { italic: true, size: 8, color: { argb: 'FF64748B' } };
    ws.views = [{ state: 'frozen', ySplit: HR, xSplit: 1, rightToLeft: isAr }];
    if (sec.rows.length) ws.autoFilter = { from: { row: HR, column: 1 }, to: { row: HR + sec.rows.length, column: n } };
    sec.columns.forEach((c, i) => {
      const lens = [c.label.length, ...sec.rows.slice(0, 500).map((r) => fmtCell(r[i], c.type).length)];
      ws.getColumn(i + 1).width = Math.min(48, Math.max(c.type === 'date' ? 13 : 9, Math.max(...lens) + 2));
    });
    ws.pageSetup = { orientation: n > 7 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0, printTitlesRow: `${HR}:${HR}`, paperSize: 9 };
    ws.headerFooter.oddFooter = footer;
  }
  const buf = await wb.xlsx.writeBuffer();
  if (!buf || !buf.byteLength) throw new Error('Excel file was empty.');
  downloadBlob(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), fileName(report, 'xlsx'));
}

// ================================================================ CSV
export function exportCSV(report) {
  const q = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lines = [[t(APP.name)], [report.title], [t('Generated'), generatedAt()], ...metaRows(report), [APP.copyright], []];
  for (const sec of report.sections || []) {
    if ((report.sections || []).length > 1) lines.push([sec.title]);
    lines.push(sec.columns.map((c) => c.label));
    for (const r of sec.rows) lines.push(r.map((v, i) => (sec.columns[i].type === 'pct' ? v : sec.columns[i].type === 'num' ? v : fmtCell(v, sec.columns[i].type))));
    if (sec.totals) lines.push(sec.totals);
    lines.push([]);
  }
  const csv = '﻿' + lines.map((l) => l.map(q).join(',')).join('\r\n');
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), fileName(report, 'csv'));
}

// ================================================================ PRINT
export function printReport(report) {
  const esc = (v) => String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const maxCols = Math.max(0, ...(report.sections || []).map((s) => s.columns.length));
  const orientation = report.orientation || (maxCols > 7 ? 'landscape' : 'portrait');
  document.getElementById('print-root')?.remove();
  document.getElementById('print-page-style')?.remove();
  const style = document.createElement('style'); style.id = 'print-page-style';
  style.textContent = `@page { size: A4 ${orientation}; margin: 12mm 10mm 16mm; }`;
  document.head.appendChild(style);
  const root = document.createElement('div'); root.id = 'print-root'; root.dir = isAr ? 'rtl' : 'ltr';
  const meta = metaRows(report);
  root.innerHTML = `
    <div class="pr-footer">System Owner: ${esc(APP.owner)} · ${esc(APP.copyright)} · Printed ${esc(generatedAt())}</div>
    <table class="pr-wrap"><thead><tr><td><div class="pr-head"><b>${esc(t(APP.name))}</b><span>${esc(report.title)}</span></div></td></tr></thead><tbody><tr><td>
    <h1>${esc(report.title)}</h1>${report.subtitle ? `<p>${esc(report.subtitle)}</p>` : ''}
    <p class="pr-meta">${esc(t('Generated'))}: ${esc(generatedAt())}</p>
    <table class="pr-kv">${meta.map(([k, v]) => `<tr><th>${esc(k)}</th><td dir="auto">${esc(v)}</td></tr>`).join('')}</table>
    ${report.kpis && report.kpis.length ? `<h2>${esc(t('Summary'))}</h2><div class="pr-kpis">${report.kpis.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join('')}</div>` : ''}
    ${(report.images || []).length ? `<div class="pr-images">${report.images.map((i) => `<figure><figcaption>${esc(i.title)}</figcaption><img src="${i.dataUrl}" alt=""></figure>`).join('')}</div>` : ''}
    ${(report.sections || []).map((s) => `<h2>${esc(s.title)} <small>${recs(s.rows.length)}</small></h2>
      <table class="pr-table"><thead><tr>${s.columns.map((c) => `<th>${esc(c.label)}</th>`).join('')}</tr></thead>
      <tbody>${s.rows.length ? s.rows.map((r) => `<tr>${r.map((v, i) => `<td class="${['num', 'pct'].includes(s.columns[i].type) ? 'num' : ''}" dir="auto">${esc(fmtCell(v, s.columns[i].type))}</td>`).join('')}</tr>`).join('') : `<tr><td colspan="${s.columns.length}">${esc(t('No records'))}</td></tr>`}</tbody>
      ${s.totals ? `<tfoot><tr>${s.totals.map((v, i) => `<td class="${['num', 'pct'].includes(s.columns[i].type) ? 'num' : ''}">${esc(i === 0 ? v : fmtCell(v, s.columns[i].type))}</td>`).join('')}</tr></tfoot>` : ''}</table>`).join('')}
    </td></tr></tbody><tfoot><tr><td><div class="pr-foot-space"></div></td></tr></tfoot></table>`;
  document.body.appendChild(root);
  document.body.classList.add('printing');
  const cleanup = () => { document.body.classList.remove('printing'); root.remove(); style.remove(); window.removeEventListener('afterprint', cleanup); };
  window.addEventListener('afterprint', cleanup);
  setTimeout(() => window.print(), 50);
}
