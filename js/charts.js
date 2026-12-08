// INCOMING DELIVERIES CONTROL SYSTEM - Copyright (c) 2026 Sayed Abdelghany. All Rights Reserved.
// Chart helpers (Chart.js). Validated categorical order (fixed, never cycled) + reserved status colours.
import { t, isAr } from './i18n.js';
export const SERIES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'];
export const STATUS = { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d', neutral: '#94a3b8' };
const INK = '#191919', INK2 = '#666666', GRID = '#eef0f3';

const live = new Set();
export function destroyCharts() { live.forEach((c) => c.destroy()); live.clear(); }

function base(extra = {}) {
  return {
    responsive: true, maintainAspectRatio: false, animation: false,
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { position: 'bottom', labels: { color: INK2, boxWidth: 12, boxHeight: 12, usePointStyle: false, font: { size: 11.5 } } },
      tooltip: { backgroundColor: '#0f172a', titleColor: '#fff', bodyColor: '#e2e8f0', padding: 8, cornerRadius: 6 },
    },
    ...extra,
  };
}
const axes = (stacked = false, horizontal = false) => {
  const val = { beginAtZero: true, stacked, grid: { color: GRID }, border: { display: false }, ticks: { color: INK2, precision: 0 } };
  const cat = { stacked, grid: { display: false }, border: { color: '#cbd5e1' }, ticks: { color: INK2, autoSkip: !horizontal, maxRotation: 0 } };
  return horizontal ? { x: val, y: cat } : { x: cat, y: val };
};

// white background for exported images
const whiteBg = { id: 'whiteBg', beforeDraw: (c) => { const x = c.ctx; x.save(); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.restore(); } };

function make(canvas, cfg) {
  if (!window.Chart || !canvas) return null;
  if (isAr) { // chart text is drawn on the canvas, so translate the labels here
    cfg.data.labels = (cfg.data.labels || []).map((l) => (Array.isArray(l) ? l.map(t) : t(l)));
    cfg.data.datasets.forEach((d) => { if (d.label) d.label = t(d.label); });
  }
  cfg.plugins = [...(cfg.plugins || []), whiteBg];
  const ch = new window.Chart(canvas, cfg);
  live.add(ch);
  return ch;
}

// bars: datasets [{label, data, color}] ; single series -> no legend
const wrap = (s, n = 18) => {
  const words = String(s).split(' '); const lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > n && cur) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur);
  return lines.length > 1 ? lines : s;
};
export function barChart(canvas, labels, datasets, { stacked = false, horizontal = false } = {}) {
  if (horizontal) labels = labels.map((l) => wrap(isAr ? t(l) : l)); // translate before wrapping into lines
  return make(canvas, {
    type: 'bar',
    data: { labels, datasets: datasets.map((d, i) => ({
      label: d.label, data: d.data, backgroundColor: d.color || SERIES[i], borderColor: '#ffffff', borderWidth: stacked ? { top: 2 } : 0,
      borderRadius: stacked ? 0 : 4, borderSkipped: 'start', maxBarThickness: 34, categoryPercentage: 0.75, barPercentage: 0.9,
    })) },
    options: base({ indexAxis: horizontal ? 'y' : 'x', scales: axes(stacked, horizontal), plugins: { ...base().plugins, legend: { ...base().plugins.legend, display: datasets.length > 1 } } }),
  });
}

export function lineChart(canvas, labels, datasets) {
  return make(canvas, {
    type: 'line',
    data: { labels, datasets: datasets.map((d, i) => ({
      label: d.label, data: d.data, borderColor: d.color || SERIES[i], backgroundColor: d.color || SERIES[i], borderWidth: 2,
      pointRadius: 4, pointHoverRadius: 6, pointBorderColor: '#fff', pointBorderWidth: 2, tension: 0.25, spanGaps: true,
    })) },
    options: base({ scales: axes(false), plugins: { ...base().plugins, legend: { ...base().plugins.legend, display: datasets.length > 1 } } }),
  });
}

export function doughnutChart(canvas, labels, data, colors) {
  return make(canvas, {
    type: 'doughnut',
    data: { labels, datasets: [{ data, backgroundColor: colors || SERIES.slice(0, data.length), borderColor: '#fff', borderWidth: 2 }] },
    options: base({ cutout: '62%', interaction: { mode: 'nearest', intersect: true }, plugins: { ...base().plugins, legend: { ...base().plugins.legend, position: 'right' } } }),
  });
}

export function chartImage(canvas) { try { return canvas.toDataURL('image/png', 1); } catch { return null; } }
