// Read only the tab explicitly granted through the extension toolbar action.
let currentResults = null;
let source = null;
let worker = null;
let generation = 0;
const views = document.querySelectorAll('.view');
const status = document.getElementById('highlight-status');
const permissionHelp = 'Open an ordinary webpage and click the TermsAnalyzer toolbar icon on that tab, then try again. Chrome protects internal pages and the Web Store.';

document.querySelector('.version').textContent = 'v' + chrome.runtime.getManifest().version;
function showView(name) {
  for (const view of views) view.classList.toggle('active', view.id === name);
}
function showError(message) {
  document.getElementById('error-message').textContent = message;
  showView('error');
}
function send(target, type, extra = {}) {
  return chrome.tabs.sendMessage(target.tabId, { type, ...extra }, { documentId: target.documentId });
}

function reset() {
  generation++;
  worker?.terminate();
  worker = null;
  if (source) {
    send(source, 'CLEAR_HIGHLIGHTS').catch(() => {});
    chrome.action.setBadgeText({ tabId: source.tabId, text: '' }).catch(() => {});
  }
  source = null;
  currentResults = null;
  status.textContent = '';
  document.getElementById('clause-list').replaceChildren();
  showView('landing');
}

window.addEventListener('pagehide', reset);
chrome.tabs.onActivated.addListener(({ tabId, windowId }) => {
  if (source && source.windowId === windowId && source.tabId !== tabId) reset();
});
chrome.tabs.onUpdated.addListener((tabId, change) => {
  if (source?.tabId === tabId && (change.status === 'loading' || change.url)) reset();
});
chrome.tabs.onRemoved.addListener(tabId => {
  if (source?.tabId === tabId) reset();
});

async function startAnalysis() {
  reset();
  const request = generation;
  showView('loading');
  const progress = document.getElementById('loading-status');
  progress.textContent = 'Reading this page…';
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (request !== generation) return;
    if (!tab?.url || !/^https?:\/\//i.test(tab.url)) return showError(permissionHelp);
    const [{ documentId }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, files: ['content-script.js'],
    });
    if (request !== generation) return;
    source = { tabId: tab.id, windowId: tab.windowId, documentId };
    const [active] = await chrome.tabs.query({ active: true, windowId: tab.windowId });
    if (request !== generation) return;
    if (active?.id !== tab.id) return reset();
    const page = await send(source, 'EXTRACT_TEXT');
    if (request !== generation) return;
    if (page.error) return showError(page.error);
    if (!page.text) return showError('No readable text found. Open a policy page and try again.');
    progress.textContent = 'Starting the on-device model…';
    worker = new Worker(chrome.runtime.getURL('worker.js'), { type: 'module' });
    worker.onerror = () => {
      if (request === generation) showError('The local model could not start. Reload the extension and try again.');
    };
    worker.onmessage = ({ data }) => {
      if (request !== generation) return;
      if (data.message) {
        progress.textContent = data.message.replace('110 MB on first use', 'on device');
        return;
      }
      worker.terminate();
      worker = null;
      if (data.error) return showError(data.error);
      currentResults = data.result;
      renderResults(currentResults, page.title);
      const risk = currentResults.summary.overall_risk;
      const [text, color] = {
        'Low Risk': ['✓', '#15803D'], 'Medium Risk': ['~', '#A16207'],
        'High Risk': ['!', '#DC2626'], 'Very High Risk': ['!!', '#991B1B'],
      }[risk];
      chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color });
      chrome.action.setBadgeText({ tabId: tab.id, text });
      showView('results');
    };
    worker.postMessage(page.text);
  } catch {
    if (request === generation) showError(permissionHelp);
  }
}

document.getElementById('analyze-btn').addEventListener('click', startAnalysis);
document.getElementById('retry-btn').addEventListener('click', startAnalysis);
document.getElementById('new-analysis-btn').addEventListener('click', reset);

function renderResults(data, pageTitle) {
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
  renderClauses(clauses, 'all');

  setHighlights(false);
  for (const tab of document.querySelectorAll('.filter-tab')) {
    tab.classList.toggle('active', tab.dataset.filter === 'all');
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
        <span class="clause-badge ${clause.label}">${labelText}</span>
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
    if (currentResults) {
      renderClauses(currentResults.clauses, filter);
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
  if (!currentResults || !target) return;
  try {
    const clauses = currentResults.clauses.map(({ clause, label }) => ({ clause, label }));
    const flagged = clauses.filter(c => c.label !== 'fair').length;
    if (!flagged) {
      status.textContent = 'No flagged clauses to highlight.';
      return;
    }
    await chrome.scripting.insertCSS({
      target: { tabId: target.tabId, documentIds: [target.documentId] },
      files: ['highlights.css'],
    });
    const result = await send(target, 'HIGHLIGHT_CLAUSES', { clauses });
    if (source !== target) return;
    if (result.error) throw new Error(result.error);
    setHighlights(result.highlighted > 0);
    status.textContent = 'Highlighted ' + result.highlighted + ' of ' + flagged + ' flagged clauses.';
  } catch {
    status.textContent = 'The page changed or access expired. Click the extension icon and analyze again.';
  }
});

document.getElementById('clear-highlight-btn').addEventListener('click', async () => {
  if (!source) return;
  await send(source, 'CLEAR_HIGHLIGHTS').catch(() => {});
  setHighlights(false);
  status.textContent = '';
});

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
