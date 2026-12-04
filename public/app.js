const state = {
  mode: 'keyword',
  categories: [],
  library: [],
  libraryLoaded: false,
  editingId: null,
  lastSearch: null,
};

const $ = (selector) => document.querySelector(selector);

const els = {
  tabs: [...document.querySelectorAll('.view-tabs .tab')],
  views: { search: $('#search-view'), library: $('#library-view') },
  modeButtons: [...document.querySelectorAll('.mode')],

  form: $('#search-form'),
  query: $('#query-input'),
  category: $('#category-select'),
  submit: $('#search-submit'),
  inlineError: $('#search-inline-error'),
  examples: $('#examples'),

  answerPanel: $('#answer-panel'),
  resultMeta: $('#result-meta'),
  results: $('#results'),

  libraryBody: $('#library-body'),
  libraryCount: $('#library-count'),
  libraryCategory: $('#library-category'),
  libraryEmpty: $('#library-empty'),
  libraryTableWrap: $('#library-table-wrap'),
  newDocBtn: $('#new-doc-btn'),

  footerStats: $('#footer-stats'),

  viewDialog: $('#view-dialog'),
  viewCategory: $('#view-category'),
  viewTitle: $('#view-title'),
  viewMeta: $('#view-meta'),
  viewDescription: $('#view-description'),
  viewContent: $('#view-content'),
  viewId: $('#view-id'),

  editorDialog: $('#editor-dialog'),
  editorTitle: $('#editor-title'),
  docForm: $('#doc-form'),
  formErrors: $('#form-errors'),
  saveBtn: $('#save-doc-btn'),
  categoryOptions: $('#category-options'),
  fields: {
    name: $('#f-name'),
    category: $('#f-category'),
    description: $('#f-description'),
    content: $('#f-content'),
  },

  toast: $('#toast'),
};

/* ---------- API helper ---------- */

async function api(path, { method = 'GET', body } = {}) {
  const response = await fetch(path, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 204) return null;

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const error = new Error(data?.error?.message ?? `Request failed (HTTP ${response.status}).`);
    error.status = response.status;
    error.code = data?.error?.code;
    error.details = data?.error?.details;
    error.requestId = data?.error?.requestId;
    throw error;
  }

  return data;
}

/* ---------- Formatting helpers ---------- */

function esc(value) {
  return String(value ?? '').replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character],
  );
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function highlight(text, terms = []) {
  const unique = [...new Set(terms.filter((term) => typeof term === 'string' && term.length >= 2))];
  if (unique.length === 0) return esc(text);

  const pattern = new RegExp(`(${unique.map(escapeRegExp).join('|')})`, 'gi');
  return String(text)
    .split(pattern)
    .map((part, index) => (index % 2 === 1 ? `<mark>${esc(part)}</mark>` : esc(part)))
    .join('');
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function truncate(text, maxLength) {
  if (!text || text.length <= maxLength) return text ?? '';
  const cut = text.slice(0, maxLength);
  const boundary = cut.lastIndexOf(' ');
  return `${(boundary > 0 ? cut.slice(0, boundary) : cut).trim()}…`;
}

/* ---------- Toasts ---------- */

let toastTimer;

function toast(message, type = 'success') {
  els.toast.textContent = message;
  els.toast.classList.toggle('is-error', type === 'error');
  els.toast.hidden = false;
  requestAnimationFrame(() => els.toast.classList.add('is-visible'));

  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.remove('is-visible');
    setTimeout(() => {
      els.toast.hidden = true;
    }, 200);
  }, 3200);
}

/* ---------- Views and modes ---------- */

function switchView(view) {
  for (const tab of els.tabs) {
    const active = tab.dataset.view === view;
    tab.classList.toggle('is-active', active);
    if (active) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }

  for (const [name, section] of Object.entries(els.views)) {
    section.hidden = name !== view;
  }

  if (view === 'library' && !state.libraryLoaded) {
    loadLibrary();
  }
}

function setMode(mode) {
  state.mode = mode;

  for (const button of els.modeButtons) {
    const active = button.dataset.mode === mode;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  }

  if (mode === 'question') {
    els.query.placeholder = 'Ask a question, e.g. Where can I find guidance on database design?';
    els.submit.textContent = 'Ask';
  } else {
    els.query.placeholder = 'Search documents, e.g. database indexing';
    els.submit.textContent = 'Search';
  }
}

/* ---------- Search ---------- */

function showInlineError(message) {
  els.inlineError.textContent = message;
  els.inlineError.hidden = false;
}

function hideInlineError() {
  els.inlineError.hidden = true;
}

function setSearchBusy(busy) {
  els.submit.disabled = busy;
  els.results.setAttribute('aria-busy', String(busy));
  if (busy) {
    els.submit.textContent = state.mode === 'question' ? 'Asking…' : 'Searching…';
  } else {
    els.submit.textContent = state.mode === 'question' ? 'Ask' : 'Search';
  }
}

async function runSearch(event) {
  event?.preventDefault();
  hideInlineError();

  const query = els.query.value.trim();
  if (!query) {
    showInlineError('Enter a search query or question first.');
    els.query.focus();
    return;
  }

  state.lastSearch = {
    mode: state.mode,
    query,
    category: els.category.value || null,
  };

  await executeSearch(state.lastSearch);
}

async function executeSearch({ mode, query, category }, { quiet = false } = {}) {
  setSearchBusy(true);
  try {
    let data;
    if (mode === 'question') {
      data = await api('/api/search/query', {
        method: 'POST',
        body: { query, limit: 10, ...(category ? { category } : {}) },
      });
    } else {
      const params = new URLSearchParams({ q: query, limit: '10' });
      if (category) params.set('category', category);
      data = await api(`/api/documents/search?${params}`);
    }
    renderSearch(data);
  } catch (error) {
    if (!quiet) renderSearchError(error);
  } finally {
    setSearchBusy(false);
  }
}

function renderSearch(data) {
  const isQuestion = data.mode === 'natural-language';

  if (data.resultCount === 0) {
    els.answerPanel.hidden = true;
    els.resultMeta.textContent = `0 results · ${data.tookMs} ms`;
    els.results.innerHTML = emptyState(data);
    return;
  }

  if (isQuestion && data.answer) {
    renderAnswer(data);
  } else {
    els.answerPanel.hidden = true;
  }

  els.resultMeta.textContent = `${data.resultCount} of ${data.totalMatches} matching document${
    data.totalMatches === 1 ? '' : 's'
  } · ${isQuestion ? 'natural-language query' : 'keyword search'} · ${data.tookMs} ms`;

  els.results.innerHTML = data.results
    .map((hit, index) => resultCard(hit, index, isQuestion))
    .join('');

  for (const bar of els.results.querySelectorAll('[data-score]')) {
    bar.style.width = `${Number(bar.dataset.score) || 0}%`;
  }
}

function renderAnswer(data) {
  const termChips = (data.interpreted?.searchTerms ?? [])
    .map((term) => `<span class="term-chip">${esc(term)}</span>`)
    .join('');

  const related = data.interpreted?.expandedTerms ?? [];
  const relatedChips = related.length
    ? `<span>+ related:</span>${related
        .slice(0, 5)
        .map(
          (entry) =>
            `<span class="term-chip" title="Expanded from '${esc(entry.from)}'">${esc(entry.term)}</span>`,
        )
        .join('')}`
    : '';

  els.answerPanel.innerHTML = `
    <div class="answer-head">
      <span class="intent-chip">${data.intent === 'informational' ? 'answer' : 'result summary'}</span>
      <span class="subtle">Retrieved, ranked and explained by the search API</span>
    </div>
    <p class="answer-text">${esc(data.answer)}</p>
    <div class="term-row"><span>Understood as:</span>${termChips}${relatedChips}</div>
  `;
  els.answerPanel.hidden = false;
}

function resultCard(hit, index, isQuestion) {
  const chips = hit.matchedTerms
    .slice(0, 4)
    .map((term) => `<span class="term-chip">${esc(term.term)}</span>`)
    .join('');
  const extra =
    hit.matchedTerms.length > 4
      ? `<span class="subtle">+${hit.matchedTerms.length - 4} more</span>`
      : '';
  const phrase = hit.phraseMatch ? '<span class="badge">phrase match</span>' : '';
  const why =
    isQuestion && hit.whyRelevant ? `<p class="why">${esc(hit.whyRelevant)}</p>` : '';

  return `
    <article class="result-card">
      <div class="rank" aria-hidden="true">${index + 1}</div>
      <div class="card-main">
        <div class="card-head">
          <h3 class="card-title">${esc(hit.name)}</h3>
          <span class="cat-chip">${esc(hit.category)}</span>
          <div class="score" title="BM25 relevance score: ${esc(hit.relevanceScore)}">
            <span class="score-value">${esc(hit.relevancePercent)}<small>%</small></span>
            <div class="score-track" role="img" aria-label="Relevance ${esc(hit.relevancePercent)} percent">
              <span data-score="${esc(hit.relevancePercent)}"></span>
            </div>
          </div>
        </div>
        <p class="card-desc">${highlight(hit.snippet || hit.description, hit.highlights)}</p>
        <div class="card-meta">
          <span class="bm25">BM25 ${esc(hit.relevanceScore)}</span>
          ${chips}${extra}${phrase}
        </div>
        ${why}
        <div class="card-actions">
          <button type="button" class="link-btn" data-open-doc="${esc(hit.id)}">Open document →</button>
        </div>
      </div>
    </article>
  `;
}

function emptyState(data) {
  const suggestions = data.suggestions ?? [];
  const message =
    data.answer ||
    data.note ||
    'No documents matched your query. Try a broader term or check the spelling.';

  const chips = suggestions.length
    ? `<div class="suggestion-row"><span>Suggested terms:</span>${suggestions
        .map(
          (suggestion) =>
            `<button type="button" data-suggestion="${esc(suggestion)}">${esc(suggestion)}</button>`,
        )
        .join('')}</div>`
    : '';

  return `
    <div class="empty-state">
      <div class="empty-icon" aria-hidden="true">⌕</div>
      <h3>No matching documents</h3>
      <p>${esc(message)}</p>
      ${chips}
    </div>
  `;
}

function renderSearchError(error) {
  els.answerPanel.hidden = true;
  els.resultMeta.textContent = '';
  els.results.innerHTML = `
    <div class="empty-state">
      <div class="empty-icon" aria-hidden="true">!</div>
      <h3>Search failed</h3>
      <p>${esc(error.message)}</p>
      ${
        error.requestId
          ? `<p class="subtle mono">Reference: ${esc(error.requestId)}</p>`
          : ''
      }
    </div>
  `;
}

/* ---------- Document viewer ---------- */

async function openDocument(id) {
  try {
    const document = await api(`/api/documents/${id}`);
    renderDocumentDialog(document);
  } catch (error) {
    toast(error.message, 'error');
  }
}

function renderDocumentDialog(document) {
  els.viewCategory.textContent = document.category;
  els.viewTitle.textContent = document.name;
  els.viewMeta.textContent = `Created ${formatDate(document.createdAt)} · Updated ${formatDate(
    document.updatedAt,
  )}`;
  els.viewDescription.textContent = document.description;
  els.viewContent.textContent = document.content;
  els.viewId.textContent = document.id;
  els.viewDialog.showModal();
}

/* ---------- Library ---------- */

async function loadLibrary() {
  const category = els.libraryCategory.value || null;
  els.libraryCount.textContent = 'Loading…';

  try {
    const params = new URLSearchParams({ limit: '100' });
    if (category) params.set('category', category);

    const data = await api(`/api/documents?${params}`);
    state.library = data.items;
    state.libraryLoaded = true;
    renderLibrary(data, category);
  } catch (error) {
    els.libraryTableWrap.hidden = true;
    els.libraryEmpty.hidden = false;
    els.libraryEmpty.innerHTML = `
      <h3>Could not load documents</h3>
      <p>${esc(error.message)}</p>
    `;
    els.libraryCount.textContent = '';
  }
}

function renderLibrary(data, category) {
  const total = data.pagination.total;
  els.libraryCount.textContent = `${total} document${total === 1 ? '' : 's'}${
    category ? ` in “${category}”` : ''
  } · newest updates first`;

  if (total === 0) {
    els.libraryTableWrap.hidden = true;
    els.libraryEmpty.hidden = false;
    els.libraryEmpty.innerHTML = `
      <h3>No documents ${category ? 'in this category' : 'yet'}</h3>
      <p>${
        category
          ? 'Try another category or clear the filter.'
          : 'Create your first document to start building the search index.'
      }</p>
      <div class="suggestion-row">
        ${
          category
            ? '<button type="button" data-action="clear-filter">Show all documents</button>'
            : '<button type="button" data-action="new">New document</button>'
        }
      </div>
    `;
    return;
  }

  els.libraryTableWrap.hidden = false;
  els.libraryEmpty.hidden = true;

  els.libraryBody.innerHTML = data.items
    .map(
      (document) => `
      <tr>
        <td>
          <button type="button" class="link-btn row-name" data-action="view" data-id="${esc(
            document.id,
          )}">${esc(document.name)}</button>
          <div class="row-desc">${esc(truncate(document.description, 120))}</div>
        </td>
        <td><span class="cat-chip">${esc(document.category)}</span></td>
        <td class="nowrap subtle">${esc(formatDate(document.updatedAt))}</td>
        <td>
          <div class="row-actions">
            <button type="button" data-action="view" data-id="${esc(document.id)}">View</button>
            <button type="button" data-action="edit" data-id="${esc(document.id)}">Edit</button>
            <button type="button" class="danger" data-action="delete" data-id="${esc(
              document.id,
            )}">Delete</button>
          </div>
        </td>
      </tr>
    `,
    )
    .join('');
}

/* ---------- Editor ---------- */

function clearFormErrors() {
  els.formErrors.hidden = true;
  els.formErrors.innerHTML = '';
  for (const [name, input] of Object.entries(els.fields)) {
    input.classList.remove('invalid');
    input.removeAttribute('aria-invalid');
    const message = document.querySelector(`[data-error-for="${name}"]`);
    if (message) message.textContent = '';
  }
}

function showFormErrors(error) {
  clearFormErrors();

  const details = Array.isArray(error.details) ? error.details : [];
  const unmapped = [];

  for (const detail of details) {
    const input = els.fields[detail.field];
    const message = document.querySelector(`[data-error-for="${detail.field}"]`);
    if (input && message) {
      message.textContent = detail.message;
      input.classList.add('invalid');
      input.setAttribute('aria-invalid', 'true');
    } else {
      unmapped.push(`${detail.field}: ${detail.message}`);
    }
  }

  const summary = details.length
    ? 'Please fix the highlighted fields.'
    : error.message;

  els.formErrors.innerHTML = `
    <p>${esc(summary)}</p>
    ${unmapped.length ? `<ul>${unmapped.map((line) => `<li>${esc(line)}</li>`).join('')}</ul>` : ''}
  `;
  els.formErrors.hidden = false;
  els.formErrors.scrollIntoView({ block: 'nearest' });

  const firstInvalid = Object.values(els.fields).find((input) =>
    input.classList.contains('invalid'),
  );
  firstInvalid?.focus();
}

function openEditor(document) {
  state.editingId = document?.id ?? null;

  els.editorTitle.textContent = document ? 'Edit document' : 'New document';
  els.fields.name.value = document?.name ?? '';
  els.fields.category.value = document?.category ?? '';
  els.fields.description.value = document?.description ?? '';
  els.fields.content.value = document?.content ?? '';

  clearFormErrors();
  els.editorDialog.showModal();
  els.fields.name.focus();
}

function setSaving(saving) {
  els.saveBtn.disabled = saving;
  els.saveBtn.textContent = saving ? 'Saving…' : 'Save document';
}

async function saveDocument(event) {
  event.preventDefault();
  clearFormErrors();

  if (!els.docForm.reportValidity()) return;

  const payload = {
    name: els.fields.name.value,
    category: els.fields.category.value,
    description: els.fields.description.value,
    content: els.fields.content.value,
  };

  setSaving(true);
  try {
    if (state.editingId) {
      await api(`/api/documents/${state.editingId}`, { method: 'PUT', body: payload });
    } else {
      await api('/api/documents', { method: 'POST', body: payload });
    }

    els.editorDialog.close();
    toast(state.editingId ? 'Document updated.' : 'Document created.');
    state.editingId = null;
    await afterMutation();
  } catch (error) {
    if (error.code === 'VALIDATION_ERROR' || error.code === 'DUPLICATE_DOCUMENT') {
      showFormErrors(error);
    } else {
      toast(error.message, 'error');
    }
  } finally {
    setSaving(false);
  }
}

async function deleteDocument(id) {
  const document =
    state.library.find((item) => item.id === id) ??
    (await api(`/api/documents/${id}`).catch(() => null));

  if (!document) {
    toast('Document not found.', 'error');
    return;
  }

  const confirmed = window.confirm(
    `Delete "${document.name}"?\n\nThis removes it from the database and the search index and cannot be undone.`,
  );
  if (!confirmed) return;

  try {
    await api(`/api/documents/${id}`, { method: 'DELETE' });
    toast('Document deleted.');
    await afterMutation();
  } catch (error) {
    toast(error.message, 'error');
  }
}

async function afterMutation() {
  await Promise.all([refreshCategories(), loadHealth()]);
  if (state.libraryLoaded) await loadLibrary();
  if (state.lastSearch) await executeSearch(state.lastSearch, { quiet: true });
}

/* ---------- Categories and health ---------- */

function fillCategorySelect(select, categories, selected) {
  select.innerHTML = [
    '<option value="">All categories</option>',
    ...categories.map(
      (entry) => `<option value="${esc(entry.name)}">${esc(entry.name)} (${entry.documentCount})</option>`,
    ),
  ].join('');
  if (selected) select.value = selected;
}

async function refreshCategories() {
  try {
    const data = await api('/api/categories');
    state.categories = data.categories;

    fillCategorySelect(els.category, data.categories, els.category.value);
    fillCategorySelect(els.libraryCategory, data.categories, els.libraryCategory.value);

    els.categoryOptions.innerHTML = data.categories
      .map((entry) => `<option value="${esc(entry.name)}"></option>`)
      .join('');
  } catch {
    // Category filters are a convenience; the app remains usable without them.
  }
}

async function loadHealth() {
  try {
    const data = await api('/api/health');
    els.footerStats.textContent = `${data.documentCount} documents · ${data.indexTerms} index terms · SQLite`;
  } catch {
    els.footerStats.textContent = 'Index status unavailable';
  }
}

/* ---------- Event wiring ---------- */

function wireEvents() {
  for (const tab of els.tabs) {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  }

  for (const button of els.modeButtons) {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  }

  els.form.addEventListener('submit', runSearch);
  els.query.addEventListener('input', hideInlineError);

  els.examples.addEventListener('click', (event) => {
    const button = event.target.closest('[data-example]');
    if (!button) return;
    setMode(button.dataset.mode === 'question' ? 'question' : 'keyword');
    els.query.value = button.dataset.example;
    runSearch();
  });

  els.results.addEventListener('click', (event) => {
    const suggestion = event.target.closest('[data-suggestion]');
    if (suggestion) {
      setMode('keyword');
      els.query.value = suggestion.dataset.suggestion;
      runSearch();
      return;
    }

    const openButton = event.target.closest('[data-open-doc]');
    if (openButton) openDocument(openButton.dataset.openDoc);
  });

  els.libraryBody.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    const { action, id } = button.dataset;
    const document = state.library.find((item) => item.id === id);

    if (action === 'view') openDocument(id);
    if (action === 'edit' && document) openEditor(document);
    if (action === 'delete') deleteDocument(id);
  });

  els.libraryEmpty.addEventListener('click', (event) => {
    const button = event.target.closest('[data-action]');
    if (!button) return;

    if (button.dataset.action === 'new') openEditor(null);
    if (button.dataset.action === 'clear-filter') {
      els.libraryCategory.value = '';
      loadLibrary();
    }
  });

  els.libraryCategory.addEventListener('change', loadLibrary);
  els.newDocBtn.addEventListener('click', () => openEditor(null));
  els.docForm.addEventListener('submit', saveDocument);

  for (const button of document.querySelectorAll('[data-close-dialog]')) {
    button.addEventListener('click', () => button.closest('dialog').close());
  }

  for (const dialog of [els.viewDialog, els.editorDialog]) {
    dialog.addEventListener('click', (event) => {
      if (event.target === dialog) dialog.close();
    });
  }
}

function init() {
  // Keep client-side constraints in sync with the API contract.
  els.fields.name.minLength = 3;
  els.fields.category.minLength = 2;
  els.fields.description.minLength = 10;
  els.fields.content.minLength = 20;

  wireEvents();
  refreshCategories();
  loadHealth();
  els.query.focus();
}

init();
