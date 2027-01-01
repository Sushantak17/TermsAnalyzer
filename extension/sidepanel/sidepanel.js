import { locateClauses } from "../../frontend/src/ask/sources.js";
import { createChat } from "../../frontend/src/ask/chat.js";

// Sessions live only in this panel. Never show another tab's document or persist its text.
const sessions = new Map();
let activeId;
let windowId;
let source;
let running;
const views = document.querySelectorAll('.view');
const status = document.getElementById('highlight-status');
const permissionHelp = 'Open an ordinary webpage and click the TermsAnalyzer toolbar icon on that tab, then try again. Chrome protects internal pages and the Web Store.';

document.querySelector('.version').textContent = 'v' + chrome.runtime.getManifest().version;
function showView(name) {
  for (const view of views) view.classList.toggle('active', view.id === name);
}
function send(target, type, extra = {}) {
  return chrome.tabs.sendMessage(target.tabId, { type, ...extra }, { documentId: target.documentId });
}
function valid(target) {
  return sessions.get(target.tabId) === target;
}
function display() {
  document.getElementById('chat-host').replaceChildren();
  source = sessions.get(activeId);
  status.textContent = source?.status || '';
  document.getElementById('clause-list').replaceChildren();
  document.getElementById('review-text').value = '';
  document.getElementById('review').open = false;
  document.getElementById('page-title').textContent = '';
  document.getElementById('summary-text').textContent = '';
  if (!source) {
    showView('landing');
  } else if (source.error) {
    document.getElementById('error-message').textContent = source.error;
    showView('error');
  } else if (!source.result) {
    document.getElementById('loading-status').textContent = source.progress;
    showView('loading');
  } else {
    renderResults(source.result, source.title);
    showView('results');
  }
  window.scrollTo(0, source?.scroll || 0);
}
function activate(tabId) {
  if (activeId === tabId) return;
  if (source) source.scroll = window.scrollY;
  activeId = tabId;
  display();
}
function discard(tabId) {
  const target = sessions.get(tabId);
  if (!target) return;
  target.chat?.stop();
  sessions.delete(tabId);
  if (target.documentId) {
    send(target, 'CLEAR_HIGHLIGHTS').catch(() => {});
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
  }
  if (source === target) display();
  if (running === target) {
    running.worker.terminate();
    running = null;
    runNext();
  }
}
window.addEventListener('pagehide', () => {
  running?.worker.terminate();
  running = null;
  for (const id of sessions.keys()) discard(id);
});
chrome.tabs.onActivated.addListener(info => {
  if (info.windowId === windowId) activate(info.tabId);
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (change.status === 'loading' || change.url || change.discarded) discard(tabId);
});
chrome.tabs.onRemoved.addListener(tabId => discard(tabId));
chrome.tabs.onDetached.addListener(tabId => discard(tabId));
chrome.tabs.onReplaced.addListener((added, removed) => discard(removed));

const ready = chrome.windows.getCurrent().then(async win => {
  windowId = win.id;
  const [tab] = await chrome.tabs.query({ active: true, windowId });
  if (activeId === undefined) activate(tab?.id);
});

function fail(target, message) {
  target.error = message;
  if (source === target) display();
}
function progress(target, message) {
  target.progress = message;
  if (source === target) document.getElementById('loading-status').textContent = message;
}

// One model at a time bounds memory use when the user analyzes several tabs.
function runNext() {
  if (running) return;
  const target = Array.from(sessions.values()).find(item => item.pending);
  if (!target) return;
  running = target;
  const text = target.pending;
  delete target.pending;
  function finish({ error, result }) {
    if (!valid(target) || target !== running) return;
    target.worker?.terminate();
    delete target.worker;
    running = null;
    if (error) fail(target, error);
    else {
      target.result = result;
      const [badge, color] = {
        'Low Risk': ['✓', '#15803D'], 'Medium Risk': ['~', '#A16207'],
        'High Risk': ['!', '#DC2626'], 'Very High Risk': ['!!', '#991B1B'],
      }[result.summary.overall_risk];
      chrome.action.setBadgeBackgroundColor({ tabId: target.tabId, color }).catch(() => {});
      chrome.action.setBadgeText({ tabId: target.tabId, text: badge }).catch(() => {});
      if (source === target) display();
    }
    runNext();
  }
  const failed = () => finish({ error: 'The local model could not start. Reload the extension and try again.' });
  try {
    progress(target, 'Starting the on-device model…');
    target.worker = new Worker(chrome.runtime.getURL('worker.js'), { type: 'module' });
    target.worker.onerror = failed;
    target.worker.onmessage = ({ data }) => {
      if (data.message) progress(target, data.message.replace('110 MB on first use', 'on device'));
      else finish(data);
    };
    target.worker.postMessage(text);
  } catch {
    failed();
  }
}

async function startAnalysis() {
  await ready;
  const tabId = activeId;
  discard(tabId);
  const target = { tabId, filter: 'all', progress: 'Reading this page…' };
  sessions.set(tabId, target);
  display();
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (!valid(target)) return;
    if (tab?.id !== tabId) return discard(tabId);
    if (!tab.url || !/^https?:\/\//i.test(tab.url)) return fail(target, permissionHelp);
    const [{ documentId }] = await chrome.scripting.executeScript({
      target: { tabId }, files: ['content-script.js'],
    });
    if (!valid(target)) return;
    target.documentId = documentId;
    const page = await send(target, 'EXTRACT_TEXT');
    if (!valid(target)) return;
    if (page.error) return fail(target, page.error);
    if (!page.text) return fail(target, 'No readable text found. Open a policy page and try again.');
    target.title = page.title;
    target.pending = page.text;
    progress(target, 'Waiting for another tab to finish…');
    runNext();
  } catch {
    if (valid(target)) fail(target, permissionHelp);
  }
}

document.getElementById('analyze-btn').addEventListener('click', startAnalysis);
document.getElementById('retry-btn').addEventListener('click', startAnalysis);
document.getElementById('new-analysis-btn').addEventListener('click', () => discard(activeId));
document.getElementById('review-text').addEventListener('focus', event => event.target.select());

function switchView(asking) {
  if (!source?.result) return;
  source.asking = asking;
  document.getElementById('report').hidden = asking;
  document.getElementById('chat-host').hidden = !asking;
  document.getElementById('report-tab').setAttribute('aria-pressed', String(!asking));
  document.getElementById('ask-tab').setAttribute('aria-pressed', String(asking));
}

document.getElementById('ask-tab').onclick = () => switchView(true);
document.getElementById('report-tab').onclick = () => switchView(false);

function cite(index) {
  const review = document.getElementById('review');
  const text = document.getElementById('review-text');
  const { clauses, raw_text } = source.result;
  const { start, end } = locateClauses(raw_text, clauses)[index];
  switchView(false);
  review.open = true;
  text.focus();
  text.setSelectionRange(start, end);
  review.scrollIntoView({ block: 'center' });
}

function renderResults(data, pageTitle) {
  source.chat ??= createChat(data.clauses, () =>
    new Worker(chrome.runtime.getURL('worker.js'), { type: 'module' }), cite);
  document.getElementById('chat-host').append(source.chat.root);
  switchView(!!source.asking);
  const { clauses, summary, summary_text } = data;

  // Risk banner
  const banner = document.getElementById('risk-banner');
  const riskClass = summary.overall_risk.toLowerCase().replace(/\s+/g, '-');
  banner.className = `risk-banner ${riskClass}`;
  document.getElementById('risk-label').textContent = summary.overall_risk;
  document.getElementById('risk-score').textContent = `${summary.average_risk_score} / 5`;

  // Page info
  document.getElementById('page-title').textContent = pageTitle;

  // Stats
  const bd = summary.breakdown;
  document.getElementById('stat-total').textContent = summary.total_clauses;
  document.getElementById('stat-fair').textContent = bd.fair || 0;
  document.getElementById('stat-risky').textContent = bd.potentially_unfair || 0;
  document.getElementById('stat-unfair').textContent = bd.unfair || 0;

  // Distribution bar
  const total = summary.total_clauses || 1;
  document.getElementById('dist-fair').style.width = `${((bd.fair || 0) / total) * 100}%`;
  document.getElementById('dist-risky').style.width = `${((bd.potentially_unfair || 0) / total) * 100}%`;
  document.getElementById('dist-unfair').style.width = `${((bd.unfair || 0) / total) * 100}%`;

  // Summary text
  document.getElementById('summary-text').textContent = summary_text;

  // Clause list
  document.getElementById('review-text').value = data.raw_text;
  document.getElementById('text-length').textContent = data.raw_text.length.toLocaleString();
  renderClauses(clauses, source.filter);

  setHighlights(source.highlighted);
  for (const tab of document.querySelectorAll('.filter-tab')) {
    tab.classList.toggle('active', tab.dataset.filter === source.filter);
  }
}

function renderClauses(clauses, filter) {
  const list = document.getElementById('clause-list');
  list.innerHTML = '';

  const filtered = filter === 'all' ? clauses : clauses.filter(c => c.label === filter);

  if (!filtered.length) {
    list.innerHTML = '<p style="text-align:center; color:#64748B; padding:24px;">No clauses in this category.</p>';
    return;
  }

  // Sort: unfair first, then risky, then fair
  const order = { unfair: 0, potentially_unfair: 1, fair: 2 };
  const sorted = [...filtered].sort((a, b) => (order[a.label] ?? 9) - (order[b.label] ?? 9) || b.confidence - a.confidence);

  for (const clause of sorted) {
    const card = document.createElement('div');
    card.className = `clause-card ${clause.label}`;

    const labelText = {
      fair: 'Fair',
      potentially_unfair: 'Potentially Unfair',
      unfair: 'Clearly Unfair',
    }[clause.label] || clause.label;

    let html = `
      <div class="clause-header">
        <span>Clause ${clauses.indexOf(clause) + 1}</span><span class="clause-badge ${clause.label}">${labelText}</span>
        <span class="clause-confidence">${Math.round(clause.confidence * 100)}%</span>
      </div>
      <p class="clause-text">${escapeHtml(clause.clause)}</p>
    `;

    if (clause.category && clause.category !== 'General') {
      html += `<span class="clause-category">${escapeHtml(clause.category)}</span>`;
    }

    // RAG explanations
    if (clause.explanations && clause.explanations.length > 0) {
      const id = `exp-${Math.random().toString(36).slice(2, 8)}`;
      html += `
        <div class="clause-explanations">
          <button class="explanation-toggle" data-target="${id}">
            ▶ Similar cases (${clause.explanations.length})
          </button>
          <div class="explanation-list" id="${id}">
            ${clause.explanations.map(exp => `
              <div class="explanation-item">
                <div class="explanation-meta">
                  <span class="explanation-company">${escapeHtml(exp.company)}</span>
                  <span class="explanation-similarity">${Math.round(exp.similarity * 100)}% similar</span>
                </div>
                <p class="explanation-text">${escapeHtml(exp.explanation || exp.similar_clause)}</p>
              </div>
            `).join('')}
          </div>
        </div>
      `;
    }

    card.innerHTML = html;
    list.appendChild(card);
  }
}


// ==================== Filter Tabs ====================

document.querySelectorAll('.filter-tab').forEach(tab => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
    tab.classList.add('active');
    const filter = tab.dataset.filter;
    if (source?.result) {
      source.filter = filter;
      renderClauses(source.result.clauses, filter);
    }
  });
});


// ==================== Explanation Toggle ====================

document.addEventListener('click', (e) => {
  const toggle = e.target.closest('.explanation-toggle');
  if (!toggle) return;

  const targetId = toggle.dataset.target;
  const list = document.getElementById(targetId);
  if (!list) return;

  const isOpen = list.classList.toggle('open');
  toggle.textContent = isOpen
    ? `▼ Similar cases (${list.children.length})`
    : `▶ Similar cases (${list.children.length})`;
});


function setHighlights(active) {
  document.getElementById('highlight-btn').style.display = active ? 'none' : '';
  document.getElementById('clear-highlight-btn').style.display = active ? '' : 'none';
}

document.getElementById('highlight-btn').addEventListener('click', async () => {
  const target = source;
  if (!target?.result) return;
  try {
    const clauses = target.result.clauses.map(({ clause, label }) => ({ clause, label }));
    const flagged = clauses.filter(c => c.label !== 'fair').length;
    if (!flagged) {
      target.status = 'No flagged clauses to highlight.';
      status.textContent = target.status;
      return;
    }
    await chrome.scripting.insertCSS({
      target: { tabId: target.tabId, documentIds: [target.documentId] },
      files: ['highlights.css'],
    });
    if (!valid(target)) return;
    const result = await send(target, 'HIGHLIGHT_CLAUSES', { clauses });
    if (!valid(target)) return;
    if (result.error) throw new Error(result.error);
    target.highlighted = result.highlighted > 0;
    target.status = 'Highlighted ' + result.highlighted + ' of ' + flagged + ' flagged clauses.';
  } catch {
    target.status = 'The page changed or access expired. Click the extension icon and analyze again.';
  }
  if (source === target) {
    setHighlights(target.highlighted);
    status.textContent = target.status;
  }
});

document.getElementById('clear-highlight-btn').addEventListener('click', async () => {
  const target = source;
  if (!target) return;
  await send(target, 'CLEAR_HIGHLIGHTS').catch(() => {});
  target.highlighted = false;
  target.status = '';
  if (source === target) {
    setHighlights(false);
    status.textContent = '';
  }
});

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
