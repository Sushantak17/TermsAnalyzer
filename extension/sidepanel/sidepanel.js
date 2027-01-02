import { locateClauses } from "../../frontend/src/ask/sources.js";
import { createChat } from "../../frontend/src/ask/chat.js";

// Sessions live only in this panel. Never show another tab's document or persist its text.
const sessions = new Map();
let activeId;
let pinned;
let windowId;
let source;
let running;
const views = document.querySelectorAll('.view');
const status = document.getElementById('highlight-status');
const restrictedPage = 'Chrome didn’t allow access. Open a regular website outside the Chrome Web Store, or use Paste Text in the web app.';
const readerFailed = 'The page reader couldn’t get the text. Refresh the page, click the TermsAnalyzer toolbar icon and analyze again. You can also use Paste Text in the web app.';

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
async function goToTab(target) {
  if (!target || !valid(target)) return;
  try {
    await chrome.tabs.update(target.tabId, { active: true });
  } catch {
    // Switching can fail transiently while tabs are being dragged. Keep the report.
    if (valid(target)) await chrome.tabs.get(target.tabId).catch(() => discard(target.tabId));
  }
}

function otherReports() {
  const list = document.getElementById('open-reports');
  list.replaceChildren();
  if (!source || source.error || source.awaitingAccess) {
    for (const target of sessions.values()) {
      if (!target.title || target.error || target === source) continue;
      const button = document.createElement('button');
      const title = document.createElement('strong');
      const note = document.createElement('span');
      title.textContent = target.title;
      note.textContent = target.result ? 'Return to report ↗' : 'Analyzing… ↗';
      button.append(title, note);
      button.onclick = () => goToTab(target);
      list.append(button);
    }
  }
  document.getElementById('other-tabs').hidden = !list.childElementCount;
}

function updatePin() {
  const away = !!pinned && pinned.tabId !== activeId;
  const button = document.getElementById('pin-btn');
  button.setAttribute('aria-pressed', String(!!pinned));
  button.querySelector('span').textContent = pinned ? 'Unpin' : 'Pin report';
  button.title = pinned ? 'Follow the active tab' : 'Keep this report visible when you switch tabs';
  document.getElementById('source-label').textContent = away ? 'Pinned from another tab' : 'Current tab';
  document.getElementById('away').hidden = !away;
  // Page-specific actions must never operate on an unrelated foreground document.
  document.querySelector('.actions-row').hidden = away || source.view === 'chat-host';
  status.hidden = away || source.view === 'chat-host';
}

function togglePin() {
  if (!source?.result) return;
  pinned = pinned ? null : source;
  if (!pinned && source.tabId !== activeId) {
    rememberView();
    display();
  } else updatePin();
}
document.getElementById('pin-btn').onclick = togglePin;
document.getElementById('follow-btn').onclick = togglePin;
document.getElementById('return-btn').onclick = () => goToTab(source);

function rememberView() {
  if (!source?.result) return;
  const text = document.getElementById('review-text');
  source.scroll = window.scrollY;
  source.selection = [text.selectionStart, text.selectionEnd];
  source.textScroll = text.scrollTop;
  source.reviewOpen = document.getElementById('review').open;
  source.chatScroll = source.chat.root.querySelector('.ask-log').scrollTop;
}

async function pageHint(tabId) {
  const hint = document.getElementById('page-hint');
  hint.textContent = 'Click the TermsAnalyzer toolbar icon on this tab to allow access.';
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!source && activeId === tabId && /^https?:\/\//i.test(tab?.url || '')) {
    hint.textContent = tab.title || new URL(tab.url).hostname;
  }
}

chrome.runtime.onMessage.addListener(message => {
  if (message.type !== 'TOOLBAR_OPEN' || activeId !== message.tabId) return;
  if (!source) pageHint(activeId);
  // A toolbar click alone must never start a new analysis.
  else if (source.awaitingAccess && source.tabId === activeId) readPage(source, true);
});

function display() {
  document.getElementById('chat-host').replaceChildren();
  source = pinned || sessions.get(activeId);
  document.getElementById('page-hint').textContent = '';
  otherReports();
  status.textContent = source?.status || '';
  document.getElementById('clause-list').replaceChildren();
  document.getElementById('review-text').value = '';
  document.getElementById('review').open = false;
  document.getElementById('page-title').textContent = '';
  document.getElementById('summary-text').textContent = '';
  document.getElementById('reading').textContent = '';
  if (!source) {
    showView('landing');
    if (activeId !== undefined) pageHint(activeId);
  } else if (source.awaitingAccess) {
    showView('access');
  } else if (source.error) {
    document.getElementById('error-message').textContent = source.error;
    showView('error');
  } else if (!source.result) {
    document.getElementById('loading-status').textContent = source.progress;
    showView('loading');
  } else {
    showView('results');
    renderResults(source.result, source.title);
  }
  window.scrollTo(0, source?.scroll || 0);
}
function activate(tabId) {
  if (activeId === tabId) return;
  if (!pinned) rememberView();
  activeId = tabId;
  if (pinned) updatePin();
  else display();
}
function discard(tabId) {
  const target = sessions.get(tabId);
  if (!target) return;
  target.chat?.stop();
  if (target === pinned) pinned = null;
  sessions.delete(tabId);
  if (target.documentId) {
    send(target, 'CLEAR_HIGHLIGHTS').catch(() => {});
    chrome.action.setBadgeText({ tabId, text: '' }).catch(() => {});
  }
  if (source === target) display();
  else otherReports();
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
  else otherReports();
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
      else otherReports();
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
  const target = { tabId, view: 'report', expanded: new Set(), filter: 'all', progress: 'Reading this page…' };
  sessions.set(tabId, target);
  await readPage(target, false);
}

async function readPage(target, afterGrant) {
  const { tabId } = target;
  target.awaitingAccess = false;
  display();
  try {
    const [tab] = await chrome.tabs.query({ active: true, windowId });
    if (!valid(target)) return;
    if (tab?.id !== tabId) return discard(tabId);
    // Without activeTab Chrome withholds the URL. Wait for an explicit toolbar click.
    if (!tab.url && !afterGrant) {
      target.awaitingAccess = true;
      return display();
    }
    if (!/^https?:\/\//i.test(tab.url || '') || new URL(tab.url).hostname === 'chromewebstore.google.com') {
      return fail(target, restrictedPage);
    }
    const [{ documentId }] = await chrome.scripting.executeScript({
      target: { tabId }, files: ['content-script.js'],
    });
    if (!valid(target)) return;
    target.documentId = documentId;
    const page = await send(target, 'EXTRACT_TEXT');
    if (!valid(target)) return;
    if (page.error) return fail(target, page.error);
    if (!page.text) return fail(target, 'No readable text found. Open a policy page and try again.');
    target.title = page.title || new URL(tab.url).hostname;
    otherReports();
    target.pending = page.text;
    progress(target, 'Waiting for another tab to finish…');
    runNext();
  } catch (error) {
    if (!valid(target)) return;
    const blocked = !target.documentId && /cannot access|permission|extensions gallery/i.test(error.message);
    fail(target, blocked ? restrictedPage : readerFailed);
  }
}

document.getElementById('analyze-btn').addEventListener('click', startAnalysis);
document.getElementById('cancel-access').addEventListener('click', () => discard(activeId));
document.getElementById('retry-btn').addEventListener('click', startAnalysis);
document.getElementById('new-analysis-btn').addEventListener('click', () => discard(activeId));
document.getElementById('review-text').addEventListener('focus', event => event.target.select());

function switchView(name) {
  if (!source?.result) return;
  source.view = name;
  for (const view of document.querySelectorAll('.report-view')) view.hidden = view.id !== name;
  for (const button of document.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === name));
  }
  updatePin();
}

for (const button of document.querySelectorAll('[data-view]')) {
  button.onclick = () => {
    switchView(button.dataset.view);
    window.scrollTo(0, 0);
  };
}
document.getElementById('back-chat').onclick = () => {
  switchView('chat-host');
  window.scrollTo(0, 0);
};

function cite(index) {
  const review = document.getElementById('review');
  const text = document.getElementById('review-text');
  const { clauses, raw_text } = source.result;
  const { start, end } = typeof index === 'number' ? locateClauses(raw_text, clauses)[index] : index;
  source.cited = true;
  document.getElementById('back-chat').hidden = false;
  switchView('document-view');
  review.open = true;
  text.focus();
  text.setSelectionRange(start, end);
  review.scrollIntoView({ block: 'center' });
}

function renderResults(data, pageTitle) {
  source.chat ??= createChat(data, () =>
    new Worker(chrome.runtime.getURL('worker.js'), { type: 'module' }), cite);
  document.getElementById('chat-host').append(source.chat.root);
  switchView(source.view);
  document.getElementById('back-chat').hidden = !source.cited;
  source.chat.root.querySelector('.ask-log').scrollTop = source.chatScroll || 0;
  const { clauses, summary, summary_text } = data;

  // Risk banner
  const banner = document.getElementById('risk-banner');
  const riskClass = summary.overall_risk.toLowerCase().replace(/\s+/g, '-');
  banner.className = `risk-banner ${riskClass}`;
  document.getElementById('risk-label').textContent = summary.overall_risk;
  document.getElementById('risk-score').textContent = `${summary.average_risk_score} / 5`;

  // Page info
  document.getElementById('page-title').textContent = pageTitle;
  const { level, grade_level, word_count } = data.readability;
  document.getElementById('reading').textContent = level + ' · Grade ' + grade_level +
    ' · ' + word_count.toLocaleString() + ' words';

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
  const text = document.getElementById('review-text');
  text.value = data.raw_text;
  document.getElementById('review').open = source.reviewOpen ?? true;
  if (source.selection) text.setSelectionRange(...source.selection);
  text.scrollTop = source.textScroll || 0;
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

  const numbers = new Map(clauses.map((item, i) => [item, i + 1]));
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
        <span>Clause ${numbers.get(clause)}</span><span class="clause-badge ${clause.label}">${labelText}</span>
        <span class="clause-confidence">${Math.round(clause.confidence * 100)}% confidence</span>
      </div>
      <p class="clause-text">${escapeHtml(clause.clause)}</p>
    `;

    if (clause.category && clause.category !== 'General') {
      html += `<span class="clause-category">${escapeHtml(clause.category)}</span>`;
    }

    // RAG explanations
    if (clause.explanations && clause.explanations.length > 0) {
      const id = 'exp-' + numbers.get(clause);
      const open = source.expanded.has(id);
      html += `
        <div class="clause-explanations">
          <button class="explanation-toggle" aria-expanded="${open}" data-target="${id}">
            ${open ? '▼' : '▶'} Reference examples (${clause.explanations.length})
          </button>
          <div class="explanation-list${open ? ' open' : ''}" id="${id}">
            ${clause.explanations.map(exp => `
              <div class="explanation-item">
                <div class="explanation-meta">
                  <span class="explanation-company">${escapeHtml(exp.company)}</span>
                  <span class="explanation-similarity">${Math.round(exp.similarity * 100)}% similarity</span>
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
  toggle.setAttribute('aria-expanded', String(isOpen));
  if (isOpen) source.expanded.add(targetId);
  else source.expanded.delete(targetId);
  toggle.textContent = isOpen
    ? `▼ Reference examples (${list.children.length})`
    : `▶ Reference examples (${list.children.length})`;
});


function setHighlights(active) {
  document.getElementById('highlight-btn').hidden = !!active;
  document.getElementById('clear-highlight-btn').hidden = !active;
}

document.getElementById('highlight-btn').addEventListener('click', async () => {
  const target = source;
  if (!target?.result || target.tabId !== activeId) return;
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
  if (!target || target.tabId !== activeId) return;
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
