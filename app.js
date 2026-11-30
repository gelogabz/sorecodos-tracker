/* ============================================================================
   SORECO Bill Tracker — client app
   Reads data/bills.json through /api/bills, computes every derived column,
   renders dashboard, log, form preview, and the raw JSON view.
   ========================================================================== */

'use strict';

/* ------------------------------------------------------------------ state */

const state = {
  entries: [],
  editId: null,
  loaded: false,
  fromFile: false,
};

const DATA_URL = 'data/bills.json';
const STORAGE_KEY = 'soreco-bills-v1';

/* Where saves are committed when a GitHub token is connected. */
const GITHUB = {
  owner: 'gelogabz',
  repo: 'sorecodos-tracker',
  branch: 'main',
  path: 'data/bills.json',
};

const TOKEN_SESSION_KEY = 'soreco-gh-token-session';
const TOKEN_LOCAL_KEY = 'soreco-gh-token-local';

/* ------------------------------------------------------------- formatting */

const peso = (n, digits = 2) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : '₱' +
      n.toLocaleString('en-PH', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });

const num = (n, digits = 0) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : n.toLocaleString('en-PH', {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });

const rate = (n) => num(n, 4);

const pct = (n, digits = 1) =>
  n == null || !Number.isFinite(n) ? '—' : `${n >= 0 ? '+' : ''}${(n * 100).toFixed(digits)}%`;

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthLabel(value) {
  const [y, m] = String(value).split('-').map(Number);
  if (!y || !m) return String(value);
  return `${MONTHS[m - 1]} ${y}`;
}

function shortMonth(value) {
  const [y, m] = String(value).split('-').map(Number);
  return `${SHORT_MONTHS[m - 1]} ${String(y).slice(2)}`;
}

function dateLabel(value) {
  if (!value) return '—';
  const d = new Date(value + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
}

function shortDate(value) {
  if (!value) return '—';
  const d = new Date(value + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
}

/* --------------------------------------------------------------- computing */

const DAY_MS = 86400000;

function daysBetween(from, to) {
  const a = Date.parse(from + 'T00:00:00Z');
  const b = Date.parse(to + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b)) return null;
  return Math.round((b - a) / DAY_MS);
}

function addDays(iso, days) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function addMonths(monthKey, count) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + count, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Every value the spreadsheet calculated, per row. */
function deriveAll(entries) {
  const rows = entries.map((entry, index) => {
    const prev = index > 0 ? entries[index - 1] : null;
    const days = daysBetween(entry.periodFrom, entry.periodTo);
    const usage = entry.presentReading - entry.previousReading;
    const effectiveRate = usage > 0 ? entry.billAmount / usage : null;
    const avgPerDay = days > 0 ? usage / days : null;
    const genLossRate = entry.genSysRate + entry.sysLossRate;
    const estBill = usage * genLossRate;
    const estShare = entry.billAmount > 0 ? estBill / entry.billAmount : null;
    const extra = entry.billAmount - estBill;

    return {
      ...entry,
      days,
      usage,
      effectiveRate,
      avgPerDay,
      genLossRate,
      estBill,
      estShare,
      extra,
      usageChange: prev ? usage - prev.usage : null,
      usageChangePct: prev && prev.usage ? (usage - prev.usage) / prev.usage : null,
      billChange: prev ? entry.billAmount - prev.billAmount : null,
      billChangePct: prev && prev.billAmount ? (entry.billAmount - prev.billAmount) / prev.billAmount : null,
      rateChangePct:
        prev && prev.residentialRate
          ? entry.residentialRate / prev.residentialRate - 1
          : null,
      rolling3: null,
    };
  });

  // 3-month rolling average of kWh/day, current month included.
  rows.forEach((row, i) => {
    const window = rows.slice(Math.max(0, i - 2), i + 1).filter((r) => Number.isFinite(r.avgPerDay));
    row.rolling3 = window.length
      ? window.reduce((sum, r) => sum + r.avgPerDay, 0) / window.length
      : null;
  });

  return rows;
}

/* --------------------------------------------------------------- storage */

function sortedEntries(entries) {
  return [...entries].sort((a, b) => String(a.billingMonth).localeCompare(String(b.billingMonth)));
}

function readLocal() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && Array.isArray(parsed.entries) ? parsed : null;
  } catch {
    return null;
  }
}

function writeLocal(entries) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(billsPayload(entries)));
    return true;
  } catch {
    return false;
  }
}

function clearLocal() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

/** Persist to the browser and make it the active dataset. */
function persist(entries) {
  state.entries = sortedEntries(entries);
  state.fromFile = false;
  if (!writeLocal(state.entries)) {
    toast('Browser storage is full or blocked. Download the JSON to keep this data.', true);
  }
  setStatus('local', `Browser copy · ${state.entries.length} months`);
}

async function loadData() {
  const local = readLocal();
  if (local) {
    state.entries = sortedEntries(local.entries);
    state.fromFile = false;
    setStatus('local', `Browser copy · ${state.entries.length} months`);
    state.loaded = true;
    return;
  }

  try {
    const res = await fetch(DATA_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    state.entries = sortedEntries(Array.isArray(data.entries) ? data.entries : []);
    state.fromFile = true;
    setStatus('live', `data/bills.json · ${state.entries.length} months`);
  } catch (err) {
    state.entries = [];
    state.fromFile = false;
    setStatus('error', 'No data loaded');
    toast(`Could not read ${DATA_URL} (${err.message}). Add a month to start a local copy.`, true);
  }
  state.loaded = true;
}

function setStatus(kind, text) {
  const pill = document.getElementById('status-pill');
  pill.textContent = text;
  pill.className =
    'pill' + (kind === 'live' ? ' is-live' : kind === 'local' ? ' is-local' : kind === 'error' ? ' is-error' : '');
}

/* ------------------------------------------------------------- github sync */

function getToken() {
  try {
    return sessionStorage.getItem(TOKEN_SESSION_KEY) || localStorage.getItem(TOKEN_LOCAL_KEY) || '';
  } catch {
    return '';
  }
}

function setToken(token, remember) {
  clearToken();
  try {
    if (remember) localStorage.setItem(TOKEN_LOCAL_KEY, token);
    else sessionStorage.setItem(TOKEN_SESSION_KEY, token);
    return true;
  } catch {
    return false;
  }
}

function clearToken() {
  try {
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
    localStorage.removeItem(TOKEN_LOCAL_KEY);
  } catch {
    /* ignore */
  }
}

/** UTF-8 safe base64, for the Contents API "content" field. */
function toBase64(str) {
  if (typeof TextEncoder !== 'undefined') {
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  }
  return btoa(unescape(encodeURIComponent(str)));
}

function billsPayload(entries = state.entries) {
  return {
    version: 1,
    currency: 'PHP',
    unit: 'kWh',
    updatedAt: new Date().toISOString(),
    entries: sortedEntries(entries),
  };
}

/**
 * Commit data/bills.json to the repo through the GitHub Contents API.
 * Reads the current file SHA first, then writes over it on the same branch.
 */
async function commitBills(entries, message) {
  const token = getToken();
  if (!token) throw new Error('No GitHub token saved.');

  const api = `https://api.github.com/repos/${GITHUB.owner}/${GITHUB.repo}/contents/${GITHUB.path}`;
  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
  };

  const readRes = await fetch(`${api}?ref=${encodeURIComponent(GITHUB.branch)}`, { headers, cache: 'no-store' });
  if (!readRes.ok) {
    if (readRes.status === 401) throw new Error('GitHub rejected the token (401). Check it and try again.');
    if (readRes.status === 404) throw new Error('Repo or file not found (404). Check the token scope.');
    throw new Error(`GitHub read failed (${readRes.status}).`);
  }
  const current = await readRes.json();

  const content = toBase64(JSON.stringify(billsPayload(entries), null, 2) + '\n');

  const writeRes = await fetch(api, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, content, sha: current.sha, branch: GITHUB.branch }),
  });

  if (!writeRes.ok) {
    const detail = await writeRes.json().catch(() => ({}));
    throw new Error(detail.message || `GitHub write failed (${writeRes.status}).`);
  }
  return writeRes.json();
}

function updateTokenUI() {
  const has = !!getToken();
  const status = document.getElementById('sync-status');
  const input = document.getElementById('token-input');
  const push = document.getElementById('push-btn');
  const clear = document.getElementById('clear-token');
  const stepCommit = document.getElementById('routine-step-commit');
  const stepManual = document.getElementById('routine-step-manual');

  if (status) {
    status.textContent = has
      ? `Connected · saves commit to ${GITHUB.owner}/${GITHUB.repo}`
      : 'Not connected · saves stay in this browser';
  }
  if (input) input.placeholder = has ? 'Token saved — paste a new one to replace it' : 'github_pat_…';
  if (push) push.hidden = !has;
  if (clear) clear.hidden = !has;
  if (stepCommit) stepCommit.hidden = !has;
  if (stepManual) stepManual.hidden = has;
}

async function handleSaveToken() {
  const input = document.getElementById('token-input');
  const remember = document.getElementById('token-remember').checked;
  const token = input.value.trim();

  if (!token) {
    toast('Paste a token first.', true);
    return;
  }
  if (!setToken(token, remember)) {
    toast('This browser blocked storage, so the token cannot be remembered.', true);
    return;
  }

  input.value = '';
  const btn = document.getElementById('save-token');
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'Checking…';
  try {
    await commitBills(state.entries, 'Verify GitHub sync');
    updateTokenUI();
    toast(`Connected. ${GITHUB.owner}/${GITHUB.repo} is ready for saves.`);
  } catch (err) {
    clearToken();
    updateTokenUI();
    toast(`Token not accepted: ${err.message}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

async function handlePush() {
  if (!getToken()) return;
  const btn = document.getElementById('push-btn');
  btn.disabled = true;
  const label = btn.textContent;
  btn.textContent = 'Pushing…';
  try {
    await commitBills(state.entries, `Update bills.json (${state.entries.length} months)`);
    toast('Pushed to GitHub. Pages redeploys in about a minute.');
  } catch (err) {
    toast(`Push failed: ${err.message}`, true);
  } finally {
    btn.disabled = false;
    btn.textContent = label;
  }
}

function handleDisconnect() {
  clearToken();
  updateTokenUI();
  toast('Disconnected. Saves stay in this browser again.');
}


/* --------------------------------------------------------------- rendering */

function render() {
  const rows = deriveAll(state.entries);
  renderDashboard(rows);
  renderLog(rows);
  renderData();
  renderPreview();
}

/* ----- dashboard */

function renderDashboard(rows) {
  const latest = rows[rows.length - 1];
  const heroMonth = document.getElementById('hero-month');
  const heroBill = document.getElementById('hero-bill');
  const heroSub = document.getElementById('hero-sub');
  const chips = document.getElementById('hero-chips');
  const heroSplit = document.getElementById('hero-split');

  chips.innerHTML = '';

  if (!latest) {
    heroMonth.textContent = 'No data yet';
    heroBill.textContent = '—';
    heroSub.textContent = 'Add your first month to see the numbers.';
    document.getElementById('hero-usage').textContent = '—';
    document.getElementById('hero-rate').textContent = '—';
    document.getElementById('hero-due').textContent = '—';
    heroSplit.hidden = true;
    document.getElementById('kpi-grid').innerHTML = '';
    renderCharts(rows);
    renderInsights(rows);
    return;
  }

  heroMonth.textContent = monthLabel(latest.billingMonth);
  heroBill.textContent = peso(latest.billAmount);
  heroSub.textContent = `${latest.days} days · ${dateLabel(latest.periodFrom)} → ${dateLabel(
    latest.periodTo
  )}`;

  // Bill breakdown: the estimate explains part of the bill, the rest is extra.
  const total = latest.estBill + latest.extra;
  const estPct = total > 0 ? (latest.estBill / total) * 100 : 0;
  document.getElementById('split-est').style.width = `${estPct}%`;
  document.getElementById('split-extra').style.width = `${100 - estPct}%`;
  document.getElementById('split-est-val').textContent = peso(latest.estBill);
  document.getElementById('split-extra-val').textContent = peso(latest.extra);
  document
    .getElementById('split-bar')
    .setAttribute('aria-label', `${peso(latest.estBill)} estimated, ${peso(latest.extra)} extra`);
  heroSplit.hidden = false;

  if (latest.billChangePct != null) {
    chips.appendChild(chip(`Bill ${pct(latest.billChangePct)} vs last month`, latest.billChangePct <= 0));
  }
  if (latest.usageChangePct != null) {
    chips.appendChild(chip(`Usage ${pct(latest.usageChangePct)}`, latest.usageChangePct <= 0));
  }

  document.getElementById('hero-usage').textContent = `${num(latest.usage)} kWh`;
  document.getElementById('hero-rate').textContent = `${rate(latest.effectiveRate)} ₱/kWh`;
  document.getElementById('hero-due').textContent = `Due ${dateLabel(latest.dueDate)}`;

  renderKpis(rows, latest);
  renderCharts(rows);
  renderInsights(rows);
}

function chip(text, good) {
  const el = document.createElement('span');
  el.className = 'chip' + (good ? ' is-down' : ' is-up');
  el.textContent = text;
  return el;
}

function renderKpis(rows, latest) {
  const totalBill = rows.reduce((sum, r) => sum + r.billAmount, 0);
  const totalUsage = rows.reduce((sum, r) => sum + r.usage, 0);
  const totalExtra = rows.reduce((sum, r) => sum + r.extra, 0);
  const avgRate = totalUsage > 0 ? totalBill / totalUsage : null;
  const bestExtra = rows.reduce((min, r) => (r.extra < min.extra ? r : min), rows[0]);
  const worstExtra = rows.reduce((max, r) => (r.extra > max.extra ? r : max), rows[0]);

  const kpis = [
    {
      tone: 'orange',
      label: 'Total paid',
      value: peso(totalBill),
      foot: `${rows.length} month${rows.length === 1 ? '' : 's'} · ${num(totalUsage)} kWh`,
    },
    {
      tone: 'blue',
      label: 'Average effective rate',
      value: avgRate == null ? '—' : `${rate(avgRate)} ₱/kWh`,
      foot: `Latest ${rate(latest.effectiveRate)} ₱/kWh`,
    },
    {
      tone: 'emerald',
      label: 'Average per day',
      value: latest.rolling3 == null ? '—' : `${num(latest.rolling3, 2)} kWh`,
      foot: `3-month rolling · this month ${num(latest.avgPerDay, 2)} kWh`,
    },
    {
      tone: 'red',
      label: 'Extra over estimate',
      value: peso(totalExtra),
      foot: `High ${peso(worstExtra.extra)} (${shortMonth(worstExtra.billingMonth)}) · low ${peso(
        bestExtra.extra
      )} (${shortMonth(bestExtra.billingMonth)})`,
    },
  ];

  document.getElementById('kpi-grid').innerHTML = kpis
    .map(
      (k) => `
      <article class="kpi" data-tone="${k.tone}">
        <p class="kpi-label">${k.label}</p>
        <p class="kpi-value">${k.value}</p>
        <p class="kpi-foot">${k.foot}</p>
      </article>`
    )
    .join('');
}

function renderInsights(rows) {
  const list = document.getElementById('insight-list');
  list.innerHTML = '';

  if (rows.length < 2) {
    list.innerHTML = '<li><span class="tag">Note</span>Add a second month to unlock comparisons.</li>';
    return;
  }

  const latest = rows[rows.length - 1];
  const previous = rows[rows.length - 2];
  const items = [];

  if (latest.usageChangePct != null) {
    const cheaper = latest.usageChangePct < 0;
    items.push({
      tag: cheaper ? 'good' : 'warn',
      tagText: cheaper ? 'Down' : 'Up',
      text: `Usage ${cheaper ? 'fell' : 'rose'} ${Math.abs(latest.usageChangePct * 100).toFixed(
        1
      )}% in ${monthLabel(latest.billingMonth)} (${num(latest.usage)} kWh vs ${num(previous.usage)} kWh).`,
    });
  }

  if (latest.billChangePct != null) {
    const cheaper = latest.billChangePct < 0;
    items.push({
      tag: cheaper ? 'good' : 'warn',
      tagText: cheaper ? 'Down' : 'Up',
      text: `The bill ${cheaper ? 'dropped' : 'grew'} ${peso(
        Math.abs(latest.billChange)
      )} (${pct(latest.billChangePct)}), while the residential rate moved ${pct(latest.rateChangePct)}.`,
    });
  }

  const extraByMonth = [...rows].sort((a, b) => b.extra - a.extra);
  const worst = extraByMonth[0];
  items.push({
    tag: 'warn',
    tagText: 'Extra',
    text: `${monthLabel(worst.billingMonth)} had the biggest gap between the bill and the gen-sys + system loss estimate: ${peso(
      worst.extra
    )} (${(worst.estShare * 100).toFixed(1)}% of the bill was covered by the estimate).`,
  });

  if (latest.rolling3 != null && latest.avgPerDay != null) {
    const above = latest.avgPerDay > latest.rolling3;
    items.push({
      tag: above ? 'warn' : 'good',
      tagText: above ? 'Watch' : 'Good',
      text: `This month averaged ${num(latest.avgPerDay, 2)} kWh/day, ${
        above ? 'above' : 'below'
      } the 3-month average of ${num(latest.rolling3, 2)} kWh/day.`,
    });
  }

  const totalExtra = rows.reduce((sum, r) => sum + r.extra, 0);
  items.push({
    tag: 'note',
    tagText: 'Total',
    text: `Across ${rows.length} months you paid ${peso(totalExtra)} beyond the gen-sys + system loss estimate.`,
  });

  list.innerHTML = items
    .map(
      (item) =>
        `<li><span class="tag ${item.tag === 'good' ? 'good' : item.tag === 'warn' ? 'warn' : ''}">${
          item.tagText
        }</span><span>${item.text}</span></li>`
    )
    .join('');
}

/* ----- charts */

const SVG_NS = 'http://www.w3.org/2000/svg';

function svgEl(name, attrs = {}) {
  const el = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  return el;
}

function chartFrame(container, rows, { yMax, yMin = 0, ticks = 4, height = 240 }) {
  container.innerHTML = '';
  const width = Math.max(320, Math.round(container.clientWidth || 640));
  const pad = { top: 16, right: 16, bottom: 34, left: 52 };
  const innerW = width - pad.left - pad.right;
  const innerH = height - pad.top - pad.bottom;

  const svg = svgEl('svg', {
    viewBox: `0 0 ${width} ${height}`,
    role: 'img',
    'aria-label': container.dataset.label || 'Chart',
  });

  const min = Number.isFinite(yMin) ? yMin : 0;
  const max = yMax > min ? yMax : min + 1;
  const span = max - min;

  for (let i = 0; i <= ticks; i += 1) {
    const value = min + (span / ticks) * i;
    const y = pad.top + innerH - ((value - min) / span) * innerH;
    svg.appendChild(
      svgEl('line', {
        x1: pad.left,
        x2: width - pad.right,
        y1: y,
        y2: y,
        class: 'grid-line',
      })
    );
    const label = svgEl('text', {
      x: pad.left - 8,
      y: y + 3,
      'text-anchor': 'end',
      class: 'axis-label',
    });
    label.textContent = num(value, value >= 1000 ? 0 : value >= 100 ? 0 : 1);
    svg.appendChild(label);
  }

  const band = innerW / Math.max(rows.length, 1);
  const xAt = (index) => pad.left + band * index + band / 2;
  const yAt = (value) => pad.top + innerH - ((value - min) / span) * innerH;

  rows.forEach((row, i) => {
    const label = svgEl('text', {
      x: xAt(i),
      y: height - 12,
      'text-anchor': 'middle',
      class: 'axis-label',
    });
    label.textContent = shortMonth(row.billingMonth);
    svg.appendChild(label);
  });

  container.appendChild(svg);
  return { svg, xAt, yAt, band, pad, innerH, width, height };
}

function renderCharts(rows) {
  const usageBox = document.getElementById('chart-usage');
  const billBox = document.getElementById('chart-bill');
  const rateBox = document.getElementById('chart-rate');

  if (!rows.length) {
    for (const box of [usageBox, billBox, rateBox]) {
      box.innerHTML = '<div class="chart-empty">No data yet</div>';
    }
    return;
  }

  /* usage bars + rolling average line */
  usageBox.dataset.label = 'Average kWh per day by month, with 3-month average line';
  const usageMax = Math.max(...rows.map((r) => r.avgPerDay || 0), ...rows.map((r) => r.rolling3 || 0));
  {
    const { svg, xAt, yAt, band } = chartFrame(usageBox, rows, { yMax: usageMax * 1.15 });
    const barW = Math.min(38, band * 0.5);
    rows.forEach((row, i) => {
      if (!Number.isFinite(row.avgPerDay)) return;
      const bar = svgEl('rect', {
        x: xAt(i) - barW / 2,
        y: yAt(row.avgPerDay),
        width: barW,
        height: Math.max(1, yAt(0) - yAt(row.avgPerDay)),
        rx: 3,
        class: 'bar',
      });
      bar.appendChild(titleEl(`${monthLabel(row.billingMonth)}: ${num(row.avgPerDay, 2)} kWh/day`));
      svg.appendChild(bar);
    });

    const points = rows
      .map((row, i) => (Number.isFinite(row.rolling3) ? `${xAt(i)},${yAt(row.rolling3)}` : null))
      .filter(Boolean);
    if (points.length > 1) {
      const line = svgEl('polyline', { points: points.join(' '), class: 'line', stroke: '#0057c8' });
      svg.appendChild(line);
    }
    rows.forEach((row, i) => {
      if (!Number.isFinite(row.rolling3)) return;
      const dot = svgEl('circle', {
        cx: xAt(i),
        cy: yAt(row.rolling3),
        r: 3.5,
        fill: '#0057c8',
        class: 'point',
      });
      dot.appendChild(titleEl(`3-month avg ${num(row.rolling3, 2)} kWh/day`));
      svg.appendChild(dot);
    });
  }

  /* bill bars vs estimate bars */
  billBox.dataset.label = 'Bill amount and estimated charge by month';
  const billMax = Math.max(...rows.map((r) => Math.max(r.billAmount, r.estBill)));
  {
    const { svg, xAt, yAt, band, width } = chartFrame(billBox, rows, { yMax: billMax * 1.12 });
    const pairW = Math.min(46, band * 0.66);
    const barW = pairW / 2 - 2;
    rows.forEach((row, i) => {
      const x = xAt(i);
      const actual = svgEl('rect', {
        x: x - pairW / 2,
        y: yAt(row.billAmount),
        width: barW,
        height: Math.max(1, yAt(0) - yAt(row.billAmount)),
        rx: 3,
        class: 'bar',
      });
      actual.appendChild(titleEl(`${monthLabel(row.billingMonth)} bill: ${peso(row.billAmount)}`));
      svg.appendChild(actual);

      const est = svgEl('rect', {
        x: x - pairW / 2 + barW + 4,
        y: yAt(row.estBill),
        width: barW,
        height: Math.max(1, yAt(0) - yAt(row.estBill)),
        rx: 3,
        class: 'bar-alt',
      });
      est.appendChild(titleEl(`Estimated: ${peso(row.estBill)}`));
      svg.appendChild(est);
    });

    // legend
    const legendY = 12;
    svg.appendChild(legendItem(width - 178, legendY, '#0057c8', 'Bill'));
    svg.appendChild(legendItem(width - 108, legendY, '#c8d3ef', 'Estimate'));
  }

  /* rate lines */
  rateBox.dataset.label = 'Residential, effective, and generation plus system loss rates by month';
  const rateMax = Math.max(
    ...rows.map((r) => Math.max(r.residentialRate, r.effectiveRate || 0, r.genLossRate))
  );
  const rateMin = Math.min(
    ...rows.map((r) => Math.min(r.residentialRate, r.effectiveRate || r.residentialRate, r.genLossRate))
  );
  {
    const { svg, xAt, yAt, width } = chartFrame(rateBox, rows, {
      yMax: rateMax * 1.08,
      yMin: Math.max(0, Math.floor(rateMin * 0.8)),
      height: 280,
    });
    const series = [
      { key: 'effectiveRate', color: '#d9a60a', label: 'Effective' },
      { key: 'residentialRate', color: '#0057c8', label: 'Residential', dash: '6 4' },
      { key: 'genLossRate', color: '#c0392b', label: 'Gen-sys + loss' },
    ];

    series.forEach((s, idx) => {
      const points = rows
        .map((row, i) => (Number.isFinite(row[s.key]) ? `${xAt(i)},${yAt(row[s.key])}` : null))
        .filter(Boolean);
      if (points.length > 1) {
        const attrs = { points: points.join(' '), class: 'line', stroke: s.color };
        if (s.dash) attrs['stroke-dasharray'] = s.dash;
        svg.appendChild(svgEl('polyline', attrs));
      }
      rows.forEach((row, i) => {
        if (!Number.isFinite(row[s.key])) return;
        const dot = svgEl('circle', {
          cx: xAt(i),
          cy: yAt(row[s.key]),
          r: 3,
          fill: s.color,
          class: 'point',
        });
        dot.appendChild(titleEl(`${monthLabel(row.billingMonth)} ${s.label}: ${rate(row[s.key])} ₱/kWh`));
        svg.appendChild(dot);
      });
      svg.appendChild(legendItem(width - 340 + idx * 112, 12, s.color, s.label));
    });
  }
}

function titleEl(text) {
  const t = svgEl('title');
  t.textContent = text;
  return t;
}

function legendItem(x, y, color, label) {
  const g = svgEl('g');
  g.appendChild(svgEl('rect', { x, y: y - 7, width: 9, height: 9, rx: 2, fill: color }));
  const text = svgEl('text', { x: x + 14, y: y + 1, class: 'axis-label' });
  text.textContent = label;
  g.appendChild(text);
  return g;
}

/* ----- log table */

function renderLog(rows) {
  const body = document.getElementById('log-body');
  const empty = document.getElementById('log-empty');
  body.innerHTML = '';

  if (!rows.length) {
    empty.hidden = false;
    return;
  }
  empty.hidden = true;

  rows
    .slice()
    .reverse()
    .forEach((row) => {
      const tr = document.createElement('tr');

      const cells = [
        { html: monthCell(row), cls: 'col-sticky' },
        { text: `${shortDate(row.periodFrom)} – ${shortDate(row.periodTo)}` },
        { text: num(row.days), cls: 'num' },
        { text: num(row.previousReading, 2), cls: 'num' },
        { text: num(row.presentReading, 2), cls: 'num' },
        { text: num(row.usage), cls: 'num calc' },
        { text: rate(row.residentialRate), cls: 'num' },
        { text: peso(row.billAmount), cls: 'num' },
        { text: `${rate(row.effectiveRate)}`, cls: 'num calc' },
        { text: num(row.avgPerDay, 2), cls: 'num calc' },
        { text: rate(row.genSysRate), cls: 'num' },
        { text: rate(row.sysLossRate), cls: 'num' },
        { text: peso(row.estBill), cls: 'num calc' },
        {
          text: row.estShare == null ? '—' : `${(row.estShare * 100).toFixed(1)}%`,
          cls: 'num calc',
        },
        {
          text: peso(row.extra),
          cls: `num calc ${row.extra > 0 ? 'money-neg' : row.extra < 0 ? 'money-pos' : ''}`,
        },
        { text: dateLabel(row.dueDate) },
      ];

      for (const cell of cells) {
        const td = document.createElement('td');
        if (cell.cls) td.className = cell.cls;
        if (cell.html) td.innerHTML = cell.html;
        else td.textContent = cell.text;
        tr.appendChild(td);
      }

      const actions = document.createElement('td');
      actions.innerHTML = `
        <div class="row-actions">
          <button class="icon-btn" type="button" data-edit="${row.id}">Edit</button>
          <button class="icon-btn is-danger" type="button" data-delete="${row.id}">Delete</button>
        </div>`;
      tr.appendChild(actions);
      body.appendChild(tr);
    });
}

function monthCell(row) {
  const notes = row.notes ? `<span class="month-sub" title="${escapeAttr(row.notes)}">Note</span>` : '';
  return `<span class="month-cell"><span>${monthLabel(row.billingMonth)}</span>${notes}</span>`;
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/* ----- data view */

function renderData() {
  const view = document.getElementById('json-view');
  const meta = document.getElementById('data-meta');
  const notice = document.getElementById('data-notice');

  view.innerHTML = highlightJson(JSON.stringify(billsPayload(), null, 2));
  meta.textContent = `${state.entries.length} entries · ${
    state.fromFile ? 'loaded from data/bills.json' : 'stored in this browser'
  }`;

  const connected = !!getToken();
  if (connected) {
    notice.className = 'notice';
    notice.textContent = `Connected to ${GITHUB.owner}/${GITHUB.repo}. Every save commits ${GITHUB.path} and Pages redeploys.`;
  } else if (state.fromFile) {
    notice.className = 'notice';
    notice.textContent = 'Showing data/bills.json from the repo. Nothing to commit yet.';
  } else {
    notice.className = 'notice is-pending';
    notice.textContent =
      'These changes live in this browser only. Connect a token above to commit automatically, or download bills.json and commit it yourself.';
  }

  updateTokenUI();
}

function highlightJson(json) {
  return json
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/("(\\u[\da-fA-F]{4}|\\[^u]|[^\\"])*"(\s*:)?|\b(true|false|null)\b|-?\d+(?:\.\d*)?(?:[eE][+-]?\d+)?)/g, (match) => {
      let cls = 'n';
      if (match.startsWith('"')) cls = match.endsWith(':') ? 'k' : 's';
      else if (/true|false|null/.test(match)) cls = 'b';
      return `<span class="${cls}">${match}</span>`;
    });
}

/* ------------------------------------------------------------------ form */

const form = document.getElementById('entry-form');
const FIELDS = [
  'billingMonth',
  'dueDate',
  'periodFrom',
  'periodTo',
  'previousReading',
  'presentReading',
  'residentialRate',
  'billAmount',
  'genSysRate',
  'sysLossRate',
  'notes',
];

function fieldEl(name) {
  return document.getElementById(`f-${name}`);
}

function readForm() {
  const raw = {};
  for (const name of FIELDS) raw[name] = fieldEl(name).value;
  return {
    billingMonth: raw.billingMonth,
    periodFrom: raw.periodFrom,
    periodTo: raw.periodTo,
    previousReading: raw.previousReading === '' ? NaN : Number(raw.previousReading),
    presentReading: raw.presentReading === '' ? NaN : Number(raw.presentReading),
    residentialRate: raw.residentialRate === '' ? NaN : Number(raw.residentialRate),
    billAmount: raw.billAmount === '' ? NaN : Number(raw.billAmount),
    genSysRate: raw.genSysRate === '' ? NaN : Number(raw.genSysRate),
    sysLossRate: raw.sysLossRate === '' ? NaN : Number(raw.sysLossRate),
    dueDate: raw.dueDate,
    notes: raw.notes.trim(),
  };
}

function fillForm(entry) {
  for (const name of FIELDS) {
    const el = fieldEl(name);
    el.value = entry && entry[name] != null ? entry[name] : '';
  }
}

function suggestNextEntry() {
  const last = state.entries[state.entries.length - 1];
  if (!last) {
    const now = new Date();
    const month = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const first = `${month}-01`;
    return {
      billingMonth: month,
      periodFrom: first,
      periodTo: first,
      dueDate: addDays(first, 10),
      previousReading: '',
      presentReading: '',
      residentialRate: '',
      billAmount: '',
      genSysRate: '',
      sysLossRate: '',
      notes: '',
    };
  }
  return {
    billingMonth: addMonths(last.billingMonth, 1),
    periodFrom: last.periodTo,
    periodTo: addDays(last.periodTo, 30),
    dueDate: addDays(last.periodTo, 40),
    previousReading: last.presentReading,
    presentReading: '',
    residentialRate: last.residentialRate,
    billAmount: '',
    genSysRate: last.genSysRate,
    sysLossRate: last.sysLossRate,
    notes: '',
  };
}

function startNewEntry() {
  state.editId = null;
  fillForm(suggestNextEntry());
  document.getElementById('add-title').textContent = 'Add a month';
  document.getElementById('save-btn').textContent = 'Save month';
  document.getElementById('cancel-edit').hidden = true;
  hideFormError();
  renderPreview();
}

function startEdit(id) {
  const entry = state.entries.find((e) => e.id === id);
  if (!entry) return;
  state.editId = id;
  fillForm(entry);
  document.getElementById('add-title').textContent = `Edit ${monthLabel(entry.billingMonth)}`;
  document.getElementById('save-btn').textContent = 'Update month';
  document.getElementById('cancel-edit').hidden = false;
  hideFormError();
  renderPreview();
  showView('add');
  form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderPreview() {
  const list = document.getElementById('preview-list');
  if (!list) return;

  const raw = readForm();
  const days = daysBetween(raw.periodFrom, raw.periodTo);
  const usage =
    Number.isFinite(raw.presentReading) && Number.isFinite(raw.previousReading)
      ? raw.presentReading - raw.previousReading
      : null;
  const effectiveRate = usage > 0 && Number.isFinite(raw.billAmount) ? raw.billAmount / usage : null;
  const avgPerDay = usage != null && days > 0 ? usage / days : null;
  const genLoss =
    Number.isFinite(raw.genSysRate) && Number.isFinite(raw.sysLossRate)
      ? raw.genSysRate + raw.sysLossRate
      : null;
  const estBill = usage != null && genLoss != null ? usage * genLoss : null;
  const extra =
    estBill != null && Number.isFinite(raw.billAmount) ? raw.billAmount - estBill : null;
  const estShare =
    estBill != null && raw.billAmount > 0 ? estBill / raw.billAmount : null;

  const items = [
    ['Days in period', days == null || days <= 0 ? null : `${num(days)} days`],
    ['Usage', usage == null || usage < 0 ? null : `${num(usage)} kWh`],
    ['Effective rate', effectiveRate == null ? null : `${rate(effectiveRate)} ₱/kWh`],
    ['Average per day', avgPerDay == null ? null : `${num(avgPerDay, 2)} kWh`],
    ['Gen-sys + system loss', genLoss == null ? null : `${rate(genLoss)} ₱/kWh`],
    ['Estimated bill', estBill == null ? null : peso(estBill)],
    ['Estimate covers', estShare == null ? null : `${(estShare * 100).toFixed(1)}% of bill`],
    ['Extra over estimate', extra == null ? null : peso(extra)],
  ];

  list.innerHTML = items
    .map(
      ([label, value]) =>
        `<div><dt>${label}</dt><dd class="${value == null ? 'is-placeholder' : ''}">${
          value == null ? 'Waiting for input' : value
        }</dd></div>`
    )
    .join('');
}

function showFormError(message) {
  const el = document.getElementById('form-error');
  el.textContent = message;
  el.hidden = false;
}

function hideFormError() {
  const el = document.getElementById('form-error');
  el.hidden = true;
  el.textContent = '';
}

async function handleSubmit(event) {
  event.preventDefault();
  hideFormError();

  const entry = readForm();

  if (!entry.billingMonth) return showFormError('Pick the billing month.');
  if (!entry.periodFrom || !entry.periodTo) return showFormError('Both period dates are required.');
  if (entry.periodTo < entry.periodFrom) return showFormError('Period end cannot be earlier than period start.');
  if (!entry.dueDate) return showFormError('Due date is required.');

  const numbers = [
    ['previousReading', 'Previous reading'],
    ['presentReading', 'Present reading'],
    ['residentialRate', 'Residential rate'],
    ['billAmount', 'Bill amount'],
    ['genSysRate', 'Gen-sys rate'],
    ['sysLossRate', 'System loss rate'],
  ];
  for (const [key, label] of numbers) {
    if (!Number.isFinite(entry[key])) return showFormError(`${label} must be a number.`);
    if (entry[key] < 0) return showFormError(`${label} cannot be negative.`);
  }
  if (entry.presentReading < entry.previousReading) {
    return showFormError('Present reading cannot be lower than previous reading.');
  }
  if (entry.presentReading === entry.previousReading) {
    return showFormError('Present reading equals previous reading — usage would be zero.');
  }

  const duplicate = state.entries.find(
    (e) => e.billingMonth === entry.billingMonth && e.id !== state.editId
  );
  if (duplicate) {
    return showFormError(`${monthLabel(entry.billingMonth)} is already recorded. Edit that entry instead.`);
  }

  const btn = document.getElementById('save-btn');
  btn.disabled = true;

  try {
    const next = state.entries.filter((e) => e.id !== state.editId);
    const id = state.editId || `${entry.billingMonth}-${Date.now().toString(36)}`;
    next.push({ ...entry, id });
    persist(next);

    if (getToken()) {
      const label = btn.textContent;
      btn.textContent = 'Committing…';
      try {
        await commitBills(state.entries, `Track ${monthLabel(entry.billingMonth)} bill`);
        toast(`${monthLabel(entry.billingMonth)} saved and committed to GitHub. Pages redeploys shortly.`);
      } catch (err) {
        toast(`Saved in this browser, but the GitHub commit failed: ${err.message}`, true);
      } finally {
        btn.textContent = label;
      }
    } else {
      toast(
        state.editId
          ? `${monthLabel(entry.billingMonth)} updated in this browser.`
          : `${monthLabel(entry.billingMonth)} added. Download the JSON to commit it.`
      );
    }

    startNewEntry();
    render();
    showView('dashboard');
  } finally {
    btn.disabled = false;
  }
}

/* -------------------------------------------------------------- import */

async function handleImport(file) {
  if (!file) return;
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);
    if (!parsed || !Array.isArray(parsed.entries)) throw new Error('File must contain an "entries" array');
    if (!confirm(`Replace the current ${state.entries.length} entries with ${parsed.entries.length} from this file?`)) return;
    persist(parsed.entries);
    render();
    toast(`Imported ${state.entries.length} entries into this browser.`);
  } catch (err) {
    toast(`Import failed: ${err.message}`, true);
  } finally {
    document.getElementById('import-input').value = '';
  }
}

function handleExport() {
  const blob = new Blob([JSON.stringify(billsPayload(), null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'bills.json';
  a.click();
  URL.revokeObjectURL(url);
  toast('bills.json downloaded. Replace data/bills.json in the repo and commit.');
}

async function resetToFile() {
  if (!confirm('Discard the browser copy and reload data/bills.json from the repo?')) return;
  clearLocal();
  await loadData();
  render();
  toast('Reloaded from data/bills.json.');
}

/* ------------------------------------------------------------------ ui */

function showView(name) {
  document.querySelectorAll('.view').forEach((view) => {
    view.hidden = view.id !== `view-${name}`;
  });
  document.querySelectorAll('.tab').forEach((tab) => {
    const active = tab.dataset.view === name;
    tab.classList.toggle('is-active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  });
  if (location.hash !== `#${name}`) history.replaceState(null, '', `#${name}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

let toastTimer = null;

function toast(message, isError = false) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = 'toast' + (isError ? ' is-error' : '');
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.hidden = true;
  }, isError ? 7000 : 3500);
}

/* ----------------------------------------------------------------- wiring */

function wireEvents() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const view = tab.dataset.view;
      if (view === 'add') startNewEntry();
      showView(view);
    });
  });

  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.goto === 'add') startNewEntry();
      showView(btn.dataset.goto);
    });
  });

  form.addEventListener('input', renderPreview);
  form.addEventListener('submit', handleSubmit);
  form.addEventListener('reset', () => {
    setTimeout(() => {
      startNewEntry();
    }, 0);
  });

  document.getElementById('cancel-edit').addEventListener('click', () => {
    startNewEntry();
    showView('log');
  });

  document.getElementById('log-body').addEventListener('click', async (event) => {
    const editBtn = event.target.closest('[data-edit]');
    const deleteBtn = event.target.closest('[data-delete]');

    if (editBtn) {
      startEdit(editBtn.dataset.edit);
      return;
    }

    if (deleteBtn) {
      const entry = state.entries.find((e) => e.id === deleteBtn.dataset.delete);
      if (!entry) return;
      if (!confirm(`Delete ${monthLabel(entry.billingMonth)} from this browser copy?`)) return;
      persist(state.entries.filter((e) => e.id !== entry.id));
      render();
      toast(`${monthLabel(entry.billingMonth)} deleted. Download the JSON to commit it.`);
    }
  });

  document.getElementById('export-btn').addEventListener('click', handleExport);
  document.getElementById('export-top').addEventListener('click', handleExport);
  document.getElementById('reset-btn').addEventListener('click', resetToFile);
  document.getElementById('save-token').addEventListener('click', handleSaveToken);
  document.getElementById('push-btn').addEventListener('click', handlePush);
  document.getElementById('clear-token').addEventListener('click', handleDisconnect);
  document.getElementById('token-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      handleSaveToken();
    }
  });
  document.getElementById('import-input').addEventListener('change', (event) => {
    handleImport(event.target.files?.[0]);
  });
}

/* ------------------------------------------------------------------ boot */

function watchChartResize() {
  if (!('ResizeObserver' in window)) return;
  const widths = new Map();
  let timer = null;

  const observer = new ResizeObserver((entries) => {
    let changed = false;
    for (const entry of entries) {
      const width = Math.round(entry.contentRect.width);
      if (width && widths.get(entry.target) !== width) {
        widths.set(entry.target, width);
        changed = true;
      }
    }
    if (!changed) return;
    clearTimeout(timer);
    timer = setTimeout(() => renderCharts(deriveAll(state.entries)), 120);
  });

  ['chart-usage', 'chart-bill', 'chart-rate'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el);
  });
}

async function boot() {
  wireEvents();
  await loadData();
  startNewEntry();
  render();
  watchChartResize();

  const initial = location.hash.replace('#', '');
  const known = ['dashboard', 'log', 'add', 'data'];
  showView(known.includes(initial) ? initial : 'dashboard');
}

boot();
