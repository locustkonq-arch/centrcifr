(() => {
  'use strict';

  const Auth = window.CentrCifrAuth;
  const apiFetch = (endpoint, options) => Auth.apiFetch(endpoint, options);
  const triggerBlobDownload = (blob, filename) => Auth.triggerBlobDownload(blob, filename);

  const MUSICAL_KEYS = [
    'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
    'Cm', 'C#m', 'Dbm', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gbm', 'Gm', 'G#m', 'Abm', 'Am', 'A#m', 'Bbm', 'Bm',
  ];

  const CHORD_TOKEN_RE =
    /^[A-G](#|b)?(m|maj|min|dim|aug|sus|add|M)?\d*(\([^)]+\))?(\/[A-G](#|b)?)?$/;

  const CHART_SECTION_RE =
    /^((?:PR[ÉE]-?REFR[ÃA]O|REFR[ÃA]O|ESTROFE|INTRO(?:DU[ÇC][ÃA]O)?|INSTRUMENTAL|SOLO|PONTE|INTERL[ÚU]DIO|VERSO|CORO|FINAL|OUTRO|BRIDGE)(?:\s+\d+x?)?(?:\s+\d+)?)(?=\s|$|[“"(\[:])/i;

  const CHART_TEMPLATE = `INTRO
||: Em | C | G | % :||

ESTROFE “Primeira frase...”
||: Em | C | G | % :||

PRÉ-REFRÃO “Frase do pré-refrão...”
||: C | D | Em | G :||

REFRÃO “Frase do refrão...”
||: Em | C | G | D :||

PONTE (+ BAT) “Frase da ponte...”
| C | D | Em | G   pausa |
                   1 2 3 4`;

  const state = {
    allCifras: [],
    filteredCifras: [],
    repertorios: [],
    setlist: [], // array de objetos cifra na ordem escolhida
    filters: {
      q: '',
      type: '',
      key: '',
    },
    pickerResults: [],
    pickerHighlight: -1,
    activeCifraType: 'text',
    editingCifra: null,
    viewingCifra: null,
    pendingConfirm: null,

    // Seção Separar (PDF / TXT)
    activeSplitTab: 'export',
    exportFormat: 'pdf',
    exportSelectedIds: new Set(),
    splitTextSongs: [],
    splitPdfFile: null,
    splitPdfPageCount: 0,
    splitPdfRanges: [],

    // Autenticação
    currentUser: null,
    authMode: 'login', // 'login' | 'setup'
  };

  // Referências de DOM
  const els = {
    authGate: document.getElementById('auth-gate'),
    appShell: document.getElementById('app-shell'),
    authBadgeText: document.getElementById('auth-badge-text'),
    authTitle: document.getElementById('auth-title'),
    authSubtitle: document.getElementById('auth-subtitle'),
    authError: document.getElementById('auth-error'),
    authForm: document.getElementById('auth-form'),
    authDisplayWrap: document.getElementById('auth-display-wrap'),
    authDisplayName: document.getElementById('auth-display-name'),
    authUsername: document.getElementById('auth-username'),
    authPassword: document.getElementById('auth-password'),
    authPassHint: document.getElementById('auth-pass-hint'),
    authRememberWrap: document.getElementById('auth-remember-wrap'),
    authRemember: document.getElementById('auth-remember'),
    btnTogglePass: document.getElementById('btn-toggle-pass'),
    btnAuthSubmit: document.getElementById('btn-auth-submit'),
    headerUserName: document.getElementById('header-user-name'),
    btnOpenAccount: document.getElementById('btn-open-account'),
    btnOpenAccountMobile: document.getElementById('btn-open-account-mobile'),
    btnLogout: document.getElementById('btn-logout'),
    btnLogoutMobile: document.getElementById('btn-logout-mobile'),

    // Modal Conta / Acessos
    modalAccount: document.getElementById('modal-account'),
    accountUserInfo: document.getElementById('account-user-info'),
    formChangePassword: document.getElementById('form-change-password'),
    accCurPass: document.getElementById('acc-cur-pass'),
    accNewPass: document.getElementById('acc-new-pass'),
    btnSavePassword: document.getElementById('btn-save-password'),
    adminUsersSection: document.getElementById('admin-users-section'),
    formCreateUser: document.getElementById('form-create-user'),
    newUserName: document.getElementById('new-user-name'),
    newUserLogin: document.getElementById('new-user-login'),
    newUserPass: document.getElementById('new-user-pass'),
    newUserRole: document.getElementById('new-user-role'),
    btnCreateUser: document.getElementById('btn-create-user'),
    usersList: document.getElementById('users-list'),

    menuToggle: document.getElementById('menu-toggle'),
    mobileNav: document.getElementById('mobile-nav'),
    siteHeader: document.getElementById('site-header'),
    scrollProgress: document.getElementById('scroll-progress'),
    bgVideo: document.getElementById('bg-video'),
    bgStage: document.querySelector('.bg-stage'),
    btnBgToggle: document.getElementById('btn-bg-toggle'),
    btnBackTop: document.getElementById('btn-back-top'),
    filenamePreview: document.getElementById('filename-preview'),
    statTotal: document.getElementById('stat-total'),
    statSplit: document.getElementById('stat-split'),
    statReps: document.getElementById('stat-reps'),

    // Repertório
    repForm: document.getElementById('repertorio-form'),
    repDate: document.getElementById('rep-date'),
    repTitle: document.getElementById('rep-title'),
    repNotes: document.getElementById('rep-notes'),
    repIncludeCover: document.getElementById('rep-include-cover'),
    filenameCode: document.getElementById('filename-code'),
    pickerInput: document.getElementById('cifra-picker-input'),
    pickerAddBtn: document.getElementById('btn-picker-add'),
    pickerList: document.getElementById('cifra-picker-list'),
    setlistList: document.getElementById('setlist-items'),
    setlistEmpty: document.getElementById('setlist-empty'),
    setlistSummary: document.getElementById('setlist-summary'),
    btnClearSetlist: document.getElementById('btn-clear-setlist'),
    btnGeneratePdf: document.getElementById('btn-generate-pdf'),
    btnPreviewPdf: document.getElementById('btn-preview-pdf'),

    // Biblioteca
    librarySearch: document.getElementById('library-search'),
    libraryKeyFilter: document.getElementById('library-key-filter'),
    libraryGrid: document.getElementById('library-grid'),
    libraryEmpty: document.getElementById('library-empty'),
    typeFilterBtns: Array.from(document.querySelectorAll('[data-type-filter]')),

    // Histórico
    historyList: document.getElementById('history-list'),
    historyEmpty: document.getElementById('history-empty'),

    // Separar (PDF / TXT)
    splitTabBtns: Array.from(document.querySelectorAll('[data-split-tab]')),
    splitPaneExport: document.getElementById('split-pane-export'),
    splitPaneText: document.getElementById('split-pane-text'),
    splitPanePdf: document.getElementById('split-pane-pdf'),
    exportFormatBtns: Array.from(document.querySelectorAll('[data-export-format]')),
    btnExportSelectAll: document.getElementById('btn-export-select-all'),
    btnExportClear: document.getElementById('btn-export-clear'),
    btnExportZip: document.getElementById('btn-export-zip'),
    exportList: document.getElementById('export-list'),
    exportEmpty: document.getElementById('export-empty'),
    splitTxtFile: document.getElementById('split-txt-file'),
    splitTextInput: document.getElementById('split-text-input'),
    btnAnalyzeTextSplit: document.getElementById('btn-analyze-text-split'),
    btnClearTextSplit: document.getElementById('btn-clear-text-split'),
    textSplitResults: document.getElementById('text-split-results'),
    textSplitCount: document.getElementById('text-split-count'),
    textSplitCards: document.getElementById('text-split-cards'),
    btnCommitTextSave: document.getElementById('btn-commit-text-save'),
    btnCommitTextZipPdf: document.getElementById('btn-commit-text-zip-pdf'),
    btnCommitTextZipTxt: document.getElementById('btn-commit-text-zip-txt'),
    splitPdfDropzone: document.getElementById('split-pdf-dropzone'),
    splitPdfFile: document.getElementById('split-pdf-file'),
    splitPdfTitle: document.getElementById('split-pdf-title'),
    splitPdfSubtitle: document.getElementById('split-pdf-subtitle'),
    pdfSplitBuilder: document.getElementById('pdf-split-builder'),
    pdfSplitSummary: document.getElementById('pdf-split-summary'),
    pdfRangeRows: document.getElementById('pdf-range-rows'),
    btnAddPdfRange: document.getElementById('btn-add-pdf-range'),
    btnCommitPdfSave: document.getElementById('btn-commit-pdf-save'),
    btnCommitPdfZip: document.getElementById('btn-commit-pdf-zip'),
    btnInsertTemplate: document.getElementById('btn-insert-template'),
    chartToolbarBtns: Array.from(document.querySelectorAll('.chart-toolbar [data-snippet]')),

    // Modal Cifra
    modalCifra: document.getElementById('modal-cifra'),
    modalCifraTitle: document.getElementById('modal-cifra-title'),
    cifraForm: document.getElementById('cifra-form'),
    cifraId: document.getElementById('cifra-id'),
    cifraName: document.getElementById('cifra-name'),
    cifraArtist: document.getElementById('cifra-artist'),
    cifraKey: document.getElementById('cifra-key'),
    cifraBpm: document.getElementById('cifra-bpm'),
    cifraNotes: document.getElementById('cifra-notes'),
    cifraContent: document.getElementById('cifra-content'),
    cifraPdfFile: document.getElementById('cifra-pdf-file'),
    paneText: document.getElementById('pane-text'),
    panePdf: document.getElementById('pane-pdf'),
    tabTypeText: document.getElementById('tab-type-text'),
    tabTypePdf: document.getElementById('tab-type-pdf'),
    pdfDropzone: document.getElementById('pdf-dropzone'),
    dropzoneTitle: document.getElementById('dropzone-title'),
    dropzoneSubtitle: document.getElementById('dropzone-subtitle'),
    existingPdfHint: document.getElementById('existing-pdf-hint'),
    btnSaveCifra: document.getElementById('btn-save-cifra'),

    // Modal View
    modalView: document.getElementById('modal-view'),
    viewTitle: document.getElementById('view-title'),
    viewMeta: document.getElementById('view-meta'),
    viewNotes: document.getElementById('view-notes'),
    viewTextBody: document.getElementById('view-text-body'),
    viewPdfBody: document.getElementById('view-pdf-body'),
    viewPdfSummary: document.getElementById('view-pdf-summary'),
    viewPdfOpen: document.getElementById('view-pdf-open'),
    viewPdfDownload: document.getElementById('view-pdf-download'),
    btnViewAddRep: document.getElementById('btn-view-add-rep'),
    btnViewDownloadTxt: document.getElementById('btn-view-download-txt'),
    btnViewDownloadPdf: document.getElementById('btn-view-download-pdf'),
    btnViewEdit: document.getElementById('btn-view-edit'),

    // Modal Confirm
    modalConfirm: document.getElementById('modal-confirm'),
    confirmTitle: document.getElementById('confirm-title'),
    confirmMessage: document.getElementById('confirm-message'),
    btnConfirmOk: document.getElementById('btn-confirm-ok'),

    // Toasts
    toastRegion: document.getElementById('toast-region'),
  };

  // ================= UTILITÁRIOS =================
  function normalizeText(value) {
    return String(value || '')
      .trim()
      .replace(/\s+/g, ' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function getLocalTodayIso() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function formatDateBr(isoDate) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
    if (!match) return String(isoDate || '');
    return `${match[3]}/${match[2]}/${match[1]}`;
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  function isChordLine(line) {
    const trimmed = line.trim();
    if (!trimmed || /^\[.*\]$/.test(trimmed)) return false;
    const cleaned = trimmed.replace(/[|()[\].,:;•\-–—]+/g, ' ').trim();
    if (!cleaned) return false;
    const tokens = cleaned.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return false;
    let matches = 0;
    for (const token of tokens) {
      if (CHORD_TOKEN_RE.test(token)) matches += 1;
    }
    return matches > 0 && matches / tokens.length >= 0.7;
  }

  function isSectionLine(line) {
    const trimmed = line.trim();
    return /^\[.+\]$/.test(trimmed) || CHART_SECTION_RE.test(trimmed);
  }

  function isBarLine(line) {
    const trimmed = String(line || '').trim();
    if (!trimmed) return false;
    return trimmed.startsWith('|') && (trimmed.match(/\|/g) || []).length >= 2;
  }

  function isBeatCountLine(line) {
    const trimmed = String(line || '').trim();
    return Boolean(trimmed) && /^[1-8](?:\s+[1-8]){0,15}$/.test(trimmed);
  }

  function isCentrCifrChart(content) {
    const lines = String(content || '').split(/\r?\n/);
    let bars = 0;
    let secs = 0;
    for (const l of lines) {
      if (isBarLine(l)) bars += 1;
      if (CHART_SECTION_RE.test(l.trim())) secs += 1;
    }
    return bars >= 1 || secs >= 2;
  }

  function getSectionColorClass(label) {
    const up = String(label || '').toUpperCase();
    if (/^(REFR|CORO)/.test(up)) return 'chart-hl-yellow';
    if (/^(ESTROFE|PR[ÉE]-?REFR|VERSO)/.test(up)) return 'chart-hl-green';
    return 'chart-hl-cyan';
  }

  function slugifyName(name) {
    return (
      normalizeText(name)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'cifra'
    );
  }

  function appendAnnotationNodes(parentEl, text) {
    const pattern = /(\([^)]+\)|[“"][^”"]+[”"])/g;
    let lastIdx = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIdx) {
        parentEl.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      const tok = match[0];
      if (tok.startsWith('(')) {
        parentEl.appendChild(createEl('span', 'chart-band-cue', tok));
      } else {
        parentEl.appendChild(createEl('span', 'chart-quote', tok));
      }
      lastIdx = match.index + tok.length;
    }
    if (lastIdx < text.length) {
      parentEl.appendChild(document.createTextNode(text.slice(lastIdx)));
    }
  }

  function appendBarNodes(parentEl, line) {
    const pattern = /(\|:|:\||\b(?:pausa|break|stop|para|tutti)\b)/gi;
    let lastIdx = 0;
    let match;
    while ((match = pattern.exec(line)) !== null) {
      if (match.index > lastIdx) {
        parentEl.appendChild(createEl('span', 'chart-bar-line', line.slice(lastIdx, match.index)));
      }
      const tok = match[0];
      if (tok === '|:' || tok === ':|') {
        parentEl.appendChild(createEl('span', 'chart-repeat', tok));
      } else {
        parentEl.appendChild(createEl('span', 'chart-pausa', tok));
      }
      lastIdx = match.index + tok.length;
    }
    if (lastIdx < line.length) {
      parentEl.appendChild(createEl('span', 'chart-bar-line', line.slice(lastIdx)));
    }
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function showToast(message, variant = 'info') {
    const toast = createEl('div', `toast${variant === 'error' ? ' is-error' : variant === 'success' ? ' is-success' : ''}`, message);
    els.toastRegion.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 4200);
  }

  function populateKeySelects() {
    for (const key of MUSICAL_KEYS) {
      const optFilter = document.createElement('option');
      optFilter.value = key;
      optFilter.textContent = `Tom: ${key}`;
      els.libraryKeyFilter.appendChild(optFilter);

      const optForm = document.createElement('option');
      optForm.value = key;
      optForm.textContent = key;
      els.cifraKey.appendChild(optForm);
    }
  }

  function updateFilenamePreview() {
    const dateVal = els.repDate.value || getLocalTodayIso();
    els.filenameCode.textContent = `repertorio-${dateVal}.pdf`;
  }

  function animateCounter(el, targetValue) {
    const target = Number(targetValue) || 0;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const current = Number(el.textContent) || 0;
    if (prefersReduced || current === target) {
      el.textContent = String(target);
      return;
    }
    const start = performance.now();
    const duration = 420;
    function step(now) {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      el.textContent = String(Math.round(current + (target - current) * eased));
      if (progress < 1) window.requestAnimationFrame(step);
    }
    window.requestAnimationFrame(step);
  }

  function updateStats(stats) {
    if (!stats) return;
    animateCounter(els.statTotal, stats.total_cifras ?? 0);
    els.statSplit.textContent = `${stats.text_cifras ?? 0} / ${stats.pdf_cifras ?? 0}`;
    animateCounter(els.statReps, stats.total_repertorios ?? 0);
  }

  function pulseFilenamePreview() {
    if (!els.filenamePreview) return;
    els.filenamePreview.classList.remove('is-pulse');
    void els.filenamePreview.offsetWidth;
    els.filenamePreview.classList.add('is-pulse');
  }

  // ================= DADOS DO SERVIDOR =================
  async function loadCifras() {
    const slowTimer = window.setTimeout(() => {
      showToast('Conectando ao servidor CentrCifr... aguarde alguns segundos.');
    }, 3500);
    try {
      const res = await apiFetch('/api/cifras');
      const data = await res.json();
      state.allCifras = Array.isArray(data.cifras) ? data.cifras : [];
      updateStats(data.stats);
      syncSetlistWithLatestCifras();
      applyLibraryFilters();
      renderSetlist();
      renderExportList();
    } catch (err) {
      showToast(err.message || 'Falha ao carregar o banco de cifras.', 'error');
    } finally {
      window.clearTimeout(slowTimer);
    }
  }

  async function loadRepertorios() {
    try {
      const res = await apiFetch('/api/repertorios');
      const data = await res.json();
      state.repertorios = Array.isArray(data.repertorios) ? data.repertorios : [];
      renderHistory();
    } catch (err) {
      showToast(err.message || 'Falha ao carregar o histórico.', 'error');
    }
  }

  function syncSetlistWithLatestCifras() {
    const byId = new Map(state.allCifras.map((c) => [c.id, c]));
    state.setlist = state.setlist
      .map((item) => byId.get(item.id))
      .filter(Boolean);
  }

  // ================= PICKER / AUTOCOMPLETE =================
  function computePickerMatches(query) {
    const norm = normalizeText(query);
    if (!norm) {
      return state.allCifras.slice(0, 10);
    }
    return state.allCifras
      .filter((c) => {
        const nameMatch = normalizeText(c.name).includes(norm);
        const artistMatch = normalizeText(c.artist).includes(norm);
        return nameMatch || artistMatch;
      })
      .slice(0, 12);
  }

  function closePickerDropdown() {
    els.pickerList.hidden = true;
    els.pickerInput.setAttribute('aria-expanded', 'false');
    state.pickerHighlight = -1;
  }

  function renderPickerDropdown() {
    const matches = computePickerMatches(els.pickerInput.value);
    state.pickerResults = matches;
    els.pickerList.textContent = '';

    if (matches.length === 0) {
      const emptyLi = createEl(
        'li',
        'picker-empty',
        state.allCifras.length === 0
          ? 'Nenhuma cifra cadastrada no banco ainda.'
          : 'Nenhuma cifra encontrada com esse nome.'
      );
      els.pickerList.appendChild(emptyLi);
      els.pickerList.hidden = false;
      els.pickerInput.setAttribute('aria-expanded', 'true');
      return;
    }

    if (state.pickerHighlight >= matches.length) {
      state.pickerHighlight = 0;
    }

    matches.forEach((cifra, idx) => {
      const li = createEl('li', `picker-option${idx === state.pickerHighlight ? ' is-highlighted' : ''}`);
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', idx === state.pickerHighlight ? 'true' : 'false');

      const main = createEl('div', 'picker-option-main');
      main.appendChild(createEl('span', 'picker-option-name', cifra.name));
      if (cifra.artist) {
        main.appendChild(createEl('span', 'picker-option-artist', cifra.artist));
      }

      const tags = createEl('div', 'picker-option-tags');
      if (cifra.musical_key) {
        tags.appendChild(createEl('span', 'badge badge-key', cifra.musical_key));
      }
      tags.appendChild(
        createEl(
          'span',
          `badge ${cifra.type === 'pdf' ? 'badge-pdf' : 'badge-text'}`,
          cifra.type === 'pdf' ? 'PDF' : 'Texto'
        )
      );

      li.appendChild(main);
      li.appendChild(tags);

      li.addEventListener('mousedown', (e) => {
        e.preventDefault();
        addCifraToSetlist(cifra);
        els.pickerInput.value = '';
        closePickerDropdown();
        els.pickerInput.focus();
      });

      els.pickerList.appendChild(li);
    });

    els.pickerList.hidden = false;
    els.pickerInput.setAttribute('aria-expanded', 'true');
  }

  // ================= FICHA DE REPERTÓRIO =================
  function addCifraToSetlist(cifra) {
    if (!cifra) return;
    if (state.setlist.length >= 60) {
      showToast('Limite máximo de 60 cifras por repertório atingido.', 'error');
      return;
    }
    state.setlist.push(cifra);
    renderSetlist();
    renderLibraryGrid();
    pulseFilenamePreview();
    showToast(`"${cifra.name}" adicionada à ficha do repertório.`, 'success');
  }

  function moveSetlistItem(index, delta) {
    const target = index + delta;
    if (target < 0 || target >= state.setlist.length) return;
    const copy = [...state.setlist];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    state.setlist = copy;
    renderSetlist();
  }

  function removeSetlistItem(index) {
    const removed = state.setlist[index];
    state.setlist.splice(index, 1);
    renderSetlist();
    renderLibraryGrid();
    if (removed) {
      showToast(`"${removed.name}" removida da ficha.`);
    }
  }

  function renderSetlist() {
    els.setlistList.textContent = '';
    const count = state.setlist.length;
    const hasItems = count > 0;

    els.setlistEmpty.hidden = hasItems;
    els.btnClearSetlist.disabled = !hasItems;
    els.btnGeneratePdf.disabled = !hasItems;
    els.btnPreviewPdf.disabled = !hasItems;

    if (!hasItems) {
      els.setlistSummary.textContent = 'Nenhuma cifra adicionada ainda';
      return;
    }

    const estimatedPages =
      state.setlist.reduce((sum, item) => sum + (Number(item.page_count) || 1), 0) +
      (els.repIncludeCover.checked ? 1 : 0);

    els.setlistSummary.textContent = `${count} ${count === 1 ? 'música' : 'músicas'} • ~${estimatedPages} ${estimatedPages === 1 ? 'página' : 'páginas'}`;

    state.setlist.forEach((cifra, idx) => {
      const li = createEl('li', 'setlist-item');

      const left = createEl('div', 'setlist-item-left');
      left.appendChild(createEl('span', 'track-num', String(idx + 1).padStart(2, '0')));

      const info = createEl('div', 'setlist-item-info');
      info.appendChild(createEl('span', 'setlist-item-name', cifra.name));

      const sub = createEl('div', 'setlist-item-sub');
      if (cifra.artist) sub.appendChild(createEl('span', '', cifra.artist));
      if (cifra.musical_key) sub.appendChild(createEl('span', 'badge badge-key', cifra.musical_key));
      sub.appendChild(
        createEl(
          'span',
          `badge ${cifra.type === 'pdf' ? 'badge-pdf' : 'badge-text'}`,
          cifra.type === 'pdf' ? `PDF · ${cifra.page_count || 1}p` : 'Texto'
        )
      );
      info.appendChild(sub);

      left.appendChild(info);

      const controls = createEl('div', 'setlist-item-controls');

      const btnUp = createEl('button', 'icon-btn', '↑');
      btnUp.type = 'button';
      btnUp.title = 'Mover para cima';
      btnUp.setAttribute('aria-label', `Mover ${cifra.name} para cima`);
      btnUp.disabled = idx === 0;
      btnUp.addEventListener('click', () => moveSetlistItem(idx, -1));

      const btnDown = createEl('button', 'icon-btn', '↓');
      btnDown.type = 'button';
      btnDown.title = 'Mover para baixo';
      btnDown.setAttribute('aria-label', `Mover ${cifra.name} para baixo`);
      btnDown.disabled = idx === count - 1;
      btnDown.addEventListener('click', () => moveSetlistItem(idx, 1));

      const btnRemove = createEl('button', 'icon-btn danger', '×');
      btnRemove.type = 'button';
      btnRemove.title = 'Remover da ficha';
      btnRemove.setAttribute('aria-label', `Remover ${cifra.name} da ficha`);
      btnRemove.addEventListener('click', () => removeSetlistItem(idx));

      controls.appendChild(btnUp);
      controls.appendChild(btnDown);
      controls.appendChild(btnRemove);

      li.appendChild(left);
      li.appendChild(controls);
      els.setlistList.appendChild(li);
    });
  }

  async function requestRepertorioPdf({ preview = false } = {}) {
    const playDate = els.repDate.value;
    if (!playDate) {
      showToast('Informe a data em que o repertório será tocado.', 'error');
      els.repDate.focus();
      return;
    }
    if (state.setlist.length === 0) {
      showToast('Adicione pelo menos uma cifra à ficha antes de gerar o PDF.', 'error');
      return;
    }

    const originalGenText = els.btnGeneratePdf.textContent;
    const originalPrevText = els.btnPreviewPdf.textContent;

    els.btnGeneratePdf.disabled = true;
    els.btnPreviewPdf.disabled = true;
    if (preview) {
      els.btnPreviewPdf.textContent = 'Gerando prévia...';
    } else {
      els.btnGeneratePdf.textContent = 'Gerando PDF...';
    }

    try {
      const response = await apiFetch('/api/repertorios/pdf', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          play_date: playDate,
          event_title: els.repTitle.value.trim(),
          notes: els.repNotes.value.trim(),
          include_cover: els.repIncludeCover.checked,
          save_history: !preview,
          cifra_ids: state.setlist.map((c) => c.id),
        }),
      });

      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const filename = `repertorio-${playDate}.pdf`;

      if (preview) {
        const opened = window.open(blobUrl, '_blank', 'noopener,noreferrer');
        if (!opened) {
          showToast('Permita pop-ups no navegador ou clique em "Gerar e Baixar PDF".', 'error');
        } else {
          showToast(`Prévia de ${filename} aberta em nova aba.`, 'success');
        }
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      } else {
        const link = document.createElement('a');
        link.href = blobUrl;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);

        showToast(`PDF "${filename}" gerado e baixado com sucesso!`, 'success');
        await Promise.all([loadRepertorios(), loadCifras()]);
      }
    } catch (err) {
      showToast(err.message || 'Erro ao gerar o PDF do repertório.', 'error');
    } finally {
      els.btnGeneratePdf.textContent = originalGenText;
      els.btnPreviewPdf.textContent = originalPrevText;
      const hasItems = state.setlist.length > 0;
      els.btnGeneratePdf.disabled = !hasItems;
      els.btnPreviewPdf.disabled = !hasItems;
    }
  }

  // ================= BIBLIOTECA =================
  function applyLibraryFilters() {
    const normQ = normalizeText(state.filters.q);
    state.filteredCifras = state.allCifras.filter((c) => {
      if (state.filters.type && c.type !== state.filters.type) return false;
      if (state.filters.key && c.musical_key !== state.filters.key) return false;
      if (normQ) {
        const haystack = `${normalizeText(c.name)} ${normalizeText(c.artist)} ${normalizeText(c.notes)}`;
        if (!haystack.includes(normQ)) return false;
      }
      return true;
    });
    renderLibraryGrid();
  }

  function renderLibraryGrid() {
    els.libraryGrid.textContent = '';
    const hasRows = state.filteredCifras.length > 0;
    els.libraryEmpty.hidden = hasRows;

    if (!hasRows) return;

    const setlistCounts = new Map();
    for (const item of state.setlist) {
      setlistCounts.set(item.id, (setlistCounts.get(item.id) || 0) + 1);
    }

    state.filteredCifras.forEach((cifra, cardIdx) => {
      const inCount = setlistCounts.get(cifra.id) || 0;
      const card = createEl('article', `cifra-card${inCount > 0 ? ' is-in-setlist' : ''}`);
      card.style.setProperty('--stagger', String(Math.min(cardIdx, 12)));
      card.addEventListener('pointermove', (e) => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - rect.left}px`);
        card.style.setProperty('--my', `${e.clientY - rect.top}px`);
      });

      const top = createEl('div', 'cifra-card-top');
      const head = createEl('div', 'cifra-card-head');
      head.appendChild(createEl('h3', 'cifra-card-title', cifra.name));

      const typeBadge = createEl(
        'span',
        `badge ${cifra.type === 'pdf' ? 'badge-pdf' : 'badge-text'}`,
        cifra.type === 'pdf' ? `PDF · ${cifra.page_count || 1}p` : 'Texto'
      );
      head.appendChild(typeBadge);
      top.appendChild(head);

      if (cifra.artist) {
        top.appendChild(createEl('p', 'cifra-card-artist', cifra.artist));
      }

      const badges = createEl('div', 'cifra-card-badges');
      if (cifra.musical_key) {
        badges.appendChild(createEl('span', 'badge badge-key', `Tom: ${cifra.musical_key}`));
      }
      if (cifra.bpm) {
        badges.appendChild(createEl('span', 'badge badge-bpm', `${cifra.bpm} BPM`));
      }
      if (cifra.type === 'pdf' && cifra.pdf_size) {
        badges.appendChild(createEl('span', 'badge badge-bpm', formatBytes(cifra.pdf_size)));
      }
      if (badges.childNodes.length > 0) {
        top.appendChild(badges);
      }

      if (cifra.notes) {
        top.appendChild(createEl('p', 'cifra-card-notes', cifra.notes));
      }

      const actions = createEl('div', 'cifra-card-actions');

      const btnAdd = createEl(
        'button',
        'btn btn-secondary btn-xs btn-add-rep',
        inCount > 0 ? `+ Repertório (${inCount})` : '+ Repertório'
      );
      btnAdd.type = 'button';
      btnAdd.addEventListener('click', () => addCifraToSetlist(cifra));

      const btnView = createEl('button', 'btn btn-ghost btn-xs', 'Ver');
      btnView.type = 'button';
      btnView.addEventListener('click', () => openViewModal(cifra.id));

      const btnEdit = createEl('a', 'btn btn-ghost btn-xs', 'Editar');
      btnEdit.href = `./nova-cifra.html?id=${cifra.id}`;

      const btnDelete = createEl('button', 'icon-btn danger', '×');
      btnDelete.type = 'button';
      btnDelete.title = 'Excluir cifra';
      btnDelete.setAttribute('aria-label', `Excluir ${cifra.name}`);
      btnDelete.addEventListener('click', () => {
        openConfirmModal(
          'Excluir cifra',
          `Tem certeza que deseja excluir "${cifra.name}" do banco de dados?`,
          async () => {
            await apiFetch(`/api/cifras/${cifra.id}`, { method: 'DELETE' });
            showToast(`"${cifra.name}" removida do banco de dados.`);
            await Promise.all([loadCifras(), loadRepertorios()]);
          }
        );
      });

      actions.appendChild(btnAdd);
      actions.appendChild(btnView);
      actions.appendChild(btnEdit);
      actions.appendChild(btnDelete);

      card.appendChild(top);
      card.appendChild(actions);
      els.libraryGrid.appendChild(card);
    });
  }

  // ================= HISTÓRICO =================
  function renderHistory() {
    els.historyList.textContent = '';
    const hasReps = state.repertorios.length > 0;
    els.historyEmpty.hidden = hasReps;
    if (!hasReps) return;

    for (const rep of state.repertorios) {
      const card = createEl('article', 'history-card');

      const info = createEl('div', 'history-info');
      const dateRow = createEl('div', 'history-date-row');
      dateRow.appendChild(createEl('span', 'history-date', formatDateBr(rep.play_date)));
      dateRow.appendChild(
        createEl('span', 'badge badge-text', `repertorio-${rep.play_date}.pdf`)
      );
      if (rep.event_title) {
        dateRow.appendChild(createEl('span', 'history-title', rep.event_title));
      }
      info.appendChild(dateRow);

      const songNames = (rep.items || []).map((item, idx) => `${idx + 1}. ${item.name}`).join('  •  ');
      info.appendChild(
        createEl(
          'p',
          'history-songs',
          songNames || 'Nenhuma cifra restante neste repertório.'
        )
      );

      const actions = createEl('div', 'history-actions');

      const btnDownload = createEl('button', 'btn btn-primary btn-xs', 'Baixar PDF');
      btnDownload.type = 'button';
      btnDownload.addEventListener('click', async () => {
        btnDownload.disabled = true;
        try {
          await Auth.downloadFile(`/api/repertorios/${rep.id}/pdf`, `repertorio-${rep.play_date}.pdf`);
          showToast(`PDF "repertorio-${rep.play_date}.pdf" baixado!`, 'success');
        } catch (err) {
          showToast(err.message || 'Erro ao baixar PDF.', 'error');
        } finally {
          btnDownload.disabled = false;
        }
      });

      const btnLoad = createEl('button', 'btn btn-secondary btn-xs', 'Carregar na Ficha');
      btnLoad.type = 'button';
      btnLoad.addEventListener('click', () => {
        const byId = new Map(state.allCifras.map((c) => [c.id, c]));
        const loadedItems = (rep.items || []).map((i) => byId.get(i.id)).filter(Boolean);
        els.repDate.value = rep.play_date;
        els.repTitle.value = rep.event_title || '';
        els.repNotes.value = rep.notes || '';
        els.repIncludeCover.checked = Boolean(rep.include_cover);
        state.setlist = loadedItems;
        updateFilenamePreview();
        renderSetlist();
        renderLibraryGrid();
        document.getElementById('repertorio').scrollIntoView({ behavior: 'smooth' });
        showToast(`Repertório de ${formatDateBr(rep.play_date)} carregado na ficha.`, 'success');
      });

      const btnDelete = createEl('button', 'icon-btn danger', '×');
      btnDelete.type = 'button';
      btnDelete.title = 'Excluir do histórico';
      btnDelete.setAttribute('aria-label', `Excluir repertório de ${formatDateBr(rep.play_date)}`);
      btnDelete.addEventListener('click', () => {
        openConfirmModal(
          'Excluir repertório do histórico',
          `Deseja remover o registro do repertório de ${formatDateBr(rep.play_date)}? As cifras individuais continuam salvas no banco.`,
          async () => {
            await apiFetch(`/api/repertorios/${rep.id}`, { method: 'DELETE' });
            showToast('Repertório removido do histórico.');
            await Promise.all([loadRepertorios(), loadCifras()]);
          }
        );
      });

      actions.appendChild(btnDownload);
      actions.appendChild(btnLoad);
      actions.appendChild(btnDelete);

      card.appendChild(info);
      card.appendChild(actions);
      els.historyList.appendChild(card);
    }
  }

  // ================= MODAIS =================
  function openModal(modalEl) {
    modalEl.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
    const anyOpen = [els.modalCifra, els.modalView, els.modalConfirm, els.modalAccount].some((m) => m && !m.hidden);
    if (!anyOpen) {
      document.body.style.overflow = '';
    }
  }

  function setCifraFormType(type) {
    state.activeCifraType = type === 'pdf' ? 'pdf' : 'text';
    const isPdf = state.activeCifraType === 'pdf';

    els.tabTypeText.classList.toggle('is-active', !isPdf);
    els.tabTypeText.setAttribute('aria-selected', String(!isPdf));
    els.tabTypePdf.classList.toggle('is-active', isPdf);
    els.tabTypePdf.setAttribute('aria-selected', String(isPdf));

    els.paneText.hidden = isPdf;
    els.panePdf.hidden = !isPdf;
  }

  function resetDropzoneLabel() {
    els.dropzoneTitle.textContent = 'Clique para selecionar ou arraste um PDF aqui';
    els.dropzoneSubtitle.textContent =
      'Apenas arquivos .pdf (até 10 MB). Todas as páginas serão mantidas no repertório final.';
  }

  function openNewCifraModal() {
    state.editingCifra = null;
    els.modalCifraTitle.textContent = 'Cadastrar Nova Cifra';
    els.btnSaveCifra.textContent = 'Salvar Cifra';
    els.cifraForm.reset();
    els.cifraId.value = '';
    els.existingPdfHint.hidden = true;
    els.existingPdfHint.textContent = '';
    resetDropzoneLabel();
    setCifraFormType('text');
    openModal(els.modalCifra);
    els.cifraName.focus();
  }

  async function openEditCifraModal(id) {
    try {
      const res = await apiFetch(`/api/cifras/${id}`);
      const { cifra } = await res.json();
      state.editingCifra = cifra;

      els.modalCifraTitle.textContent = 'Editar Cifra';
      els.btnSaveCifra.textContent = 'Salvar Alterações';
      els.cifraForm.reset();
      els.cifraId.value = String(cifra.id);
      els.cifraName.value = cifra.name || '';
      els.cifraArtist.value = cifra.artist || '';
      els.cifraKey.value = cifra.musical_key || '';
      els.cifraBpm.value = cifra.bpm ? String(cifra.bpm) : '';
      els.cifraNotes.value = cifra.notes || '';
      els.cifraContent.value = cifra.content || '';
      resetDropzoneLabel();

      if (cifra.type === 'pdf') {
        els.existingPdfHint.hidden = false;
        els.existingPdfHint.textContent = `PDF atual salvo: ${cifra.pdf_filename || 'arquivo.pdf'} (${cifra.page_count || 1} pág., ${formatBytes(cifra.pdf_size)}). Deixe o campo acima vazio para manter o arquivo atual.`;
      } else {
        els.existingPdfHint.hidden = true;
        els.existingPdfHint.textContent = '';
      }

      setCifraFormType(cifra.type);
      openModal(els.modalCifra);
      els.cifraName.focus();
    } catch (err) {
      showToast(err.message || 'Erro ao carregar cifra para edição.', 'error');
    }
  }

  async function handleSaveCifra(event) {
    event.preventDefault();

    const name = els.cifraName.value.trim();
    if (!name) {
      showToast('Informe o nome da música.', 'error');
      els.cifraName.focus();
      return;
    }

    const isEditing = Boolean(els.cifraId.value);
    const selectedFile = els.cifraPdfFile.files && els.cifraPdfFile.files[0];

    if (state.activeCifraType === 'text' && !els.cifraContent.value.trim()) {
      showToast('Digite ou cole o conteúdo da cifra em texto.', 'error');
      els.cifraContent.focus();
      return;
    }

    if (state.activeCifraType === 'pdf') {
      const hasExistingPdf = isEditing && state.editingCifra && state.editingCifra.type === 'pdf';
      if (!selectedFile && !hasExistingPdf) {
        showToast('Selecione um arquivo PDF para enviar.', 'error');
        return;
      }
      if (selectedFile && !selectedFile.name.toLowerCase().endsWith('.pdf') && selectedFile.type !== 'application/pdf') {
        showToast('Apenas arquivos com extensão .pdf são aceitos.', 'error');
        return;
      }
    }

    const formData = new FormData();
    formData.append('name', name);
    formData.append('artist', els.cifraArtist.value.trim());
    formData.append('musical_key', els.cifraKey.value);
    if (els.cifraBpm.value.trim()) formData.append('bpm', els.cifraBpm.value.trim());
    formData.append('notes', els.cifraNotes.value.trim());
    formData.append('type', state.activeCifraType);

    if (state.activeCifraType === 'text') {
      formData.append('content', els.cifraContent.value);
    } else if (selectedFile) {
      formData.append('pdf_file', selectedFile);
    }

    const originalLabel = els.btnSaveCifra.textContent;
    els.btnSaveCifra.disabled = true;
    els.btnSaveCifra.textContent = 'Salvando...';

    try {
      const endpoint = isEditing ? `/api/cifras/${els.cifraId.value}` : '/api/cifras';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await apiFetch(endpoint, { method, body: formData });
      const data = await res.json();

      closeModal(els.modalCifra);
      showToast(
        isEditing
          ? `Cifra "${data.cifra.name}" atualizada com sucesso!`
          : `Cifra "${data.cifra.name}" salva no banco de dados!`,
        'success'
      );
      await loadCifras();
    } catch (err) {
      showToast(err.message || 'Erro ao salvar cifra.', 'error');
    } finally {
      els.btnSaveCifra.disabled = false;
      els.btnSaveCifra.textContent = originalLabel;
    }
  }

  async function openViewModal(id) {
    try {
      const res = await apiFetch(`/api/cifras/${id}`);
      const { cifra } = await res.json();
      state.viewingCifra = cifra;

      els.viewTitle.textContent = cifra.name;
      const metaParts = [];
      if (cifra.artist) metaParts.push(cifra.artist);
      if (cifra.musical_key) metaParts.push(`Tom: ${cifra.musical_key}`);
      if (cifra.bpm) metaParts.push(`${cifra.bpm} BPM`);
      metaParts.push(cifra.type === 'pdf' ? `Arquivo PDF (${cifra.page_count || 1} pág.)` : 'Cifra em Texto');
      els.viewMeta.textContent = metaParts.join('  •  ');

      if (cifra.notes) {
        els.viewNotes.textContent = `Observação: ${cifra.notes}`;
        els.viewNotes.hidden = false;
      } else {
        els.viewNotes.hidden = true;
      }

      if (cifra.type === 'text') {
        els.viewPdfBody.hidden = true;
        els.viewTextBody.hidden = false;
        els.viewTextBody.textContent = '';
        els.btnViewDownloadTxt.hidden = false;

        const useChartStyle = isCentrCifrChart(cifra.content);
        els.viewTextBody.classList.toggle('is-chart-paper', useChartStyle);

        if (useChartStyle) {
          const headingText = cifra.musical_key
            ? `${cifra.name.toUpperCase()} - ${cifra.musical_key}`
            : cifra.name.toUpperCase();
          els.viewTextBody.appendChild(createEl('div', 'chart-paper-heading', headingText));

          const lines = String(cifra.content || '').split('\n');
          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed) {
              els.viewTextBody.appendChild(createEl('div', 'chart-line', ' '));
              continue;
            }
            if (isBarLine(line)) {
              const row = createEl('div', 'chart-line');
              appendBarNodes(row, trimmed);
              els.viewTextBody.appendChild(row);
              continue;
            }
            if (isBeatCountLine(line)) {
              els.viewTextBody.appendChild(createEl('div', 'chart-line chart-beat-count', line));
              continue;
            }
            const secMatch = CHART_SECTION_RE.exec(trimmed);
            if (secMatch) {
              const row = createEl('div', 'chart-line');
              const label = secMatch[1].toUpperCase();
              row.appendChild(createEl('span', `chart-hl ${getSectionColorClass(label)}`, label));
              const rest = trimmed.slice(secMatch[1].length);
              if (rest) appendAnnotationNodes(row, rest);
              els.viewTextBody.appendChild(row);
              continue;
            }
            if (/^(?:\([^)]+\)|[“"][^”"]+[”"])/.test(trimmed)) {
              const row = createEl('div', 'chart-line');
              appendAnnotationNodes(row, trimmed);
              els.viewTextBody.appendChild(row);
              continue;
            }
            els.viewTextBody.appendChild(createEl('div', 'chart-line', line));
          }
        } else {
          const lines = String(cifra.content || '').split('\n');
          for (const line of lines) {
            let cls = 'sheet-line';
            if (isSectionLine(line)) cls += ' is-section';
            else if (isChordLine(line)) cls += ' is-chord';
            els.viewTextBody.appendChild(createEl('div', cls, line || ' '));
          }
        }
      } else {
        els.viewTextBody.hidden = true;
        els.viewTextBody.classList.remove('is-chart-paper');
        els.viewPdfBody.hidden = false;
        els.btnViewDownloadTxt.hidden = true;
        els.viewPdfSummary.textContent = `Arquivo salvo no banco: ${cifra.pdf_filename || 'cifra.pdf'} — ${cifra.page_count || 1} ${cifra.page_count === 1 ? 'página' : 'páginas'} (${formatBytes(cifra.pdf_size)}).`;
      }

      openModal(els.modalView);
    } catch (err) {
      showToast(err.message || 'Erro ao abrir cifra.', 'error');
    }
  }

  function openConfirmModal(title, message, onConfirm) {
    els.confirmTitle.textContent = title;
    els.confirmMessage.textContent = message;
    state.pendingConfirm = onConfirm;
    openModal(els.modalConfirm);
  }

  // ================= SEÇÃO SEPARAR & EXPORTAR (PDF / TXT POR NOME) =================
  function setSplitTab(tabName) {
    state.activeSplitTab = tabName;
    els.splitTabBtns.forEach((btn) => {
      const active = btn.dataset.splitTab === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    els.splitPaneExport.hidden = tabName !== 'export';
    els.splitPaneText.hidden = tabName !== 'text';
    els.splitPanePdf.hidden = tabName !== 'pdf';
  }

  function getExportEligibleCifras() {
    if (state.exportFormat === 'txt') {
      return state.allCifras.filter((c) => c.type === 'text');
    }
    return state.allCifras;
  }

  function renderExportList() {
    els.exportList.textContent = '';
    const eligible = getExportEligibleCifras();
    const eligibleIds = new Set(eligible.map((c) => c.id));
    for (const id of Array.from(state.exportSelectedIds)) {
      if (!eligibleIds.has(id)) state.exportSelectedIds.delete(id);
    }

    els.exportEmpty.hidden = eligible.length > 0;
    els.btnExportZip.disabled = state.exportSelectedIds.size === 0;
    els.btnExportZip.textContent =
      state.exportSelectedIds.size > 0
        ? `Baixar ${state.exportSelectedIds.size} Separadas (.${state.exportFormat.toUpperCase()} ZIP)`
        : 'Baixar Separadas (ZIP)';

    const ext = state.exportFormat;
    for (const cifra of eligible) {
      const row = createEl('div', 'export-row');

      const left = createEl('label', 'export-row-left');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = state.exportSelectedIds.has(cifra.id);
      cb.addEventListener('change', () => {
        if (cb.checked) state.exportSelectedIds.add(cifra.id);
        else state.exportSelectedIds.delete(cifra.id);
        renderExportList();
      });

      const info = createEl('div', 'export-row-info');
      info.appendChild(
        createEl(
          'span',
          'export-row-name',
          cifra.musical_key ? `${cifra.name} — Tom ${cifra.musical_key}` : cifra.name
        )
      );
      info.appendChild(
        createEl('span', 'export-row-file', `Arquivo individual: ${slugifyName(cifra.name)}.${ext}`)
      );

      left.appendChild(cb);
      left.appendChild(info);

      const actions = createEl('div', 'export-row-actions');
      const downloadBtn = createEl(
        'button',
        'btn btn-secondary btn-xs',
        `Baixar .${ext.toUpperCase()}`
      );
      downloadBtn.type = 'button';
      downloadBtn.addEventListener('click', async () => {
        downloadBtn.disabled = true;
        try {
          const endpoint = ext === 'txt' ? `/api/cifras/${cifra.id}/txt` : `/api/cifras/${cifra.id}/pdf?download=1`;
          const filename = `${slugifyName(cifra.name)}.${ext}`;
          await Auth.downloadFile(endpoint, filename);
          showToast(`Arquivo "${filename}" baixado!`, 'success');
        } catch (err) {
          showToast(err.message || 'Erro ao baixar cifra.', 'error');
        } finally {
          downloadBtn.disabled = false;
        }
      });
      actions.appendChild(downloadBtn);

      row.appendChild(left);
      row.appendChild(actions);
      els.exportList.appendChild(row);
    }
  }

  async function handleExportZip() {
    const ids = Array.from(state.exportSelectedIds);
    if (ids.length === 0) return;

    const original = els.btnExportZip.textContent;
    els.btnExportZip.disabled = true;
    els.btnExportZip.textContent = 'Gerando ZIP...';

    try {
      const res = await apiFetch('/api/export/zip', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ format: state.exportFormat, cifra_ids: ids }),
      });
      const blob = await res.blob();
      const filename = `centrcifr-cifras-${state.exportFormat}.zip`;
      triggerBlobDownload(blob, filename);
      showToast(`Pacote "${filename}" com ${ids.length} cifras separadas por nome baixado!`, 'success');
    } catch (err) {
      showToast(err.message || 'Erro ao exportar cifras separadas.', 'error');
    } finally {
      els.btnExportZip.textContent = original;
      els.btnExportZip.disabled = state.exportSelectedIds.size === 0;
    }
  }

  function renderTextSplitCards() {
    els.textSplitCards.textContent = '';
    const list = state.splitTextSongs;
    els.textSplitResults.hidden = list.length === 0;
    els.textSplitCount.textContent = `${list.length} ${list.length === 1 ? 'cifra identificada' : 'cifras identificadas'} separadamente por nome`;

    list.forEach((song, idx) => {
      const card = createEl('div', 'split-card');
      const head = createEl('div', 'split-card-head');

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.value = song.name;
      nameInput.placeholder = 'Nome da música';
      nameInput.addEventListener('input', () => {
        state.splitTextSongs[idx].name = nameInput.value;
      });

      const keySelect = document.createElement('select');
      const emptyOpt = document.createElement('option');
      emptyOpt.value = '';
      emptyOpt.textContent = 'Tom';
      keySelect.appendChild(emptyOpt);
      for (const k of MUSICAL_KEYS) {
        const o = document.createElement('option');
        o.value = k;
        o.textContent = k;
        if (k === song.musical_key) o.selected = true;
        keySelect.appendChild(o);
      }
      keySelect.addEventListener('change', () => {
        state.splitTextSongs[idx].musical_key = keySelect.value;
      });

      const removeBtn = createEl('button', 'icon-btn danger', '×');
      removeBtn.type = 'button';
      removeBtn.title = 'Remover da separação';
      removeBtn.addEventListener('click', () => {
        state.splitTextSongs.splice(idx, 1);
        renderTextSplitCards();
      });

      head.appendChild(nameInput);
      head.appendChild(keySelect);
      head.appendChild(removeBtn);

      const preview = createEl('pre', 'split-card-preview', song.content);

      card.appendChild(head);
      card.appendChild(preview);
      els.textSplitCards.appendChild(card);
    });
  }

  async function handleAnalyzeTextSplit() {
    const raw = els.splitTextInput.value.trim();
    if (!raw) {
      showToast('Cole o texto do repertório ou selecione um arquivo .txt.', 'error');
      return;
    }

    const original = els.btnAnalyzeTextSplit.textContent;
    els.btnAnalyzeTextSplit.disabled = true;
    els.btnAnalyzeTextSplit.textContent = 'Analisando...';

    try {
      const fd = new FormData();
      fd.append('text', raw);
      const res = await apiFetch('/api/split/text', { method: 'POST', body: fd });
      const data = await res.json();
      state.splitTextSongs = Array.isArray(data.songs) ? data.songs : [];
      renderTextSplitCards();
      showToast(`${state.splitTextSongs.length} cifras separadas pelo nome!`, 'success');
    } catch (err) {
      showToast(err.message || 'Erro ao separar cifras do texto.', 'error');
    } finally {
      els.btnAnalyzeTextSplit.disabled = false;
      els.btnAnalyzeTextSplit.textContent = original;
    }
  }

  async function handleCommitTextSplit(mode) {
    if (state.splitTextSongs.length === 0) return;

    const btns = [els.btnCommitTextSave, els.btnCommitTextZipPdf, els.btnCommitTextZipTxt];
    btns.forEach((b) => { b.disabled = true; });

    try {
      const fd = new FormData();
      fd.append('mode', mode);
      fd.append('songs', JSON.stringify(state.splitTextSongs));

      const res = await apiFetch('/api/split/text/commit', { method: 'POST', body: fd });

      if (mode === 'save') {
        const data = await res.json();
        const createdCount = (data.created || []).length;
        const skippedCount = (data.skipped || []).length;
        showToast(
          `${createdCount} cifras salvas no banco${skippedCount > 0 ? ` (${skippedCount} já existiam e foram mantidas)` : ''}.`,
          'success'
        );
        await loadCifras();
      } else {
        const blob = await res.blob();
        const ext = mode === 'zip_txt' ? 'txt' : 'pdf';
        triggerBlobDownload(blob, `cifras-separadas-${ext}.zip`);
        showToast(`ZIP com cifras separadas em .${ext.toUpperCase()} baixado com sucesso!`, 'success');
      }
    } catch (err) {
      showToast(err.message || 'Erro ao processar cifras separadas.', 'error');
    } finally {
      btns.forEach((b) => { b.disabled = false; });
    }
  }

  function renderPdfRangeRows() {
    els.pdfRangeRows.textContent = '';
    const maxP = state.splitPdfPageCount || 1;

    state.splitPdfRanges.forEach((item, idx) => {
      const row = createEl('div', 'pdf-range-row');

      const nameField = createEl('div', 'field');
      nameField.appendChild(createEl('label', '', `Música ${idx + 1} (Nome)`));
      const nameIn = document.createElement('input');
      nameIn.type = 'text';
      nameIn.value = item.name;
      nameIn.placeholder = 'Ex: Desperta';
      nameIn.addEventListener('input', () => { state.splitPdfRanges[idx].name = nameIn.value; });
      nameField.appendChild(nameIn);

      const keyField = createEl('div', 'field');
      keyField.appendChild(createEl('label', '', 'Tom'));
      const keySel = document.createElement('select');
      const opt0 = document.createElement('option');
      opt0.value = '';
      opt0.textContent = '—';
      keySel.appendChild(opt0);
      for (const k of MUSICAL_KEYS) {
        const o = document.createElement('option');
        o.value = k;
        o.textContent = k;
        if (k === item.musical_key) o.selected = true;
        keySel.appendChild(o);
      }
      keySel.addEventListener('change', () => { state.splitPdfRanges[idx].musical_key = keySel.value; });
      keyField.appendChild(keySel);

      const startField = createEl('div', 'field');
      startField.appendChild(createEl('label', '', 'Pág. inicial'));
      const startIn = document.createElement('input');
      startIn.type = 'number';
      startIn.min = '1';
      startIn.max = String(maxP);
      startIn.value = String(item.startPage);
      startIn.addEventListener('input', () => { state.splitPdfRanges[idx].startPage = Number(startIn.value) || 1; });
      startField.appendChild(startIn);

      const endField = createEl('div', 'field');
      endField.appendChild(createEl('label', '', 'Pág. final'));
      const endIn = document.createElement('input');
      endIn.type = 'number';
      endIn.min = '1';
      endIn.max = String(maxP);
      endIn.value = String(item.endPage);
      endIn.addEventListener('input', () => { state.splitPdfRanges[idx].endPage = Number(endIn.value) || 1; });
      endField.appendChild(endIn);

      const delBtn = createEl('button', 'icon-btn danger', '×');
      delBtn.type = 'button';
      delBtn.title = 'Remover faixa';
      delBtn.disabled = state.splitPdfRanges.length <= 1;
      delBtn.addEventListener('click', () => {
        state.splitPdfRanges.splice(idx, 1);
        renderPdfRangeRows();
      });

      row.appendChild(nameField);
      row.appendChild(keyField);
      row.appendChild(startField);
      row.appendChild(endField);
      row.appendChild(delBtn);
      els.pdfRangeRows.appendChild(row);
    });
  }

  async function handleInspectSplitPdf(file) {
    if (!file) return;
    els.splitPdfTitle.textContent = `Analisando "${file.name}"...`;

    try {
      const fd = new FormData();
      fd.append('pdf_file', file);
      const res = await apiFetch('/api/split/pdf/inspect', { method: 'POST', body: fd });
      const data = await res.json();

      state.splitPdfFile = file;
      state.splitPdfPageCount = data.pageCount;
      els.splitPdfTitle.textContent = `${data.filename} — ${data.pageCount} ${data.pageCount === 1 ? 'página' : 'páginas'}`;
      els.splitPdfSubtitle.textContent = `${formatBytes(data.size)} • Defina abaixo os nomes e intervalos de páginas para separar.`;
      els.pdfSplitSummary.textContent = `Separar ${data.pageCount} páginas por nome`;

      // Pré-preenche 1 linha por página até 4 páginas para agilizar
      const initialCount = Math.min(data.pageCount, 4);
      state.splitPdfRanges = [];
      for (let p = 1; p <= initialCount; p += 1) {
        state.splitPdfRanges.push({
          name: `Música ${p}`,
          musical_key: '',
          startPage: p,
          endPage: p,
        });
      }

      els.pdfSplitBuilder.hidden = false;
      renderPdfRangeRows();
    } catch (err) {
      state.splitPdfFile = null;
      els.pdfSplitBuilder.hidden = true;
      els.splitPdfTitle.textContent = 'Clique para selecionar ou arraste o PDF do repertório';
      showToast(err.message || 'Erro ao analisar PDF.', 'error');
    }
  }

  async function handleCommitPdfSplit(mode) {
    if (!state.splitPdfFile || state.splitPdfRanges.length === 0) return;

    els.btnCommitPdfSave.disabled = true;
    els.btnCommitPdfZip.disabled = true;

    try {
      const fd = new FormData();
      fd.append('pdf_file', state.splitPdfFile);
      fd.append('mode', mode);
      fd.append('ranges', JSON.stringify(state.splitPdfRanges));

      const res = await apiFetch('/api/split/pdf', { method: 'POST', body: fd });
      if (mode === 'save') {
        const data = await res.json();
        const createdCount = (data.created || []).length;
        const skippedCount = (data.skipped || []).length;
        showToast(
          `${createdCount} PDFs individuais salvos no banco${skippedCount > 0 ? ` (${skippedCount} já existiam)` : ''}.`,
          'success'
        );
        await loadCifras();
      } else {
        const blob = await res.blob();
        triggerBlobDownload(blob, 'cifras-separadas-pdf.zip');
        showToast('ZIP com PDFs separados por nome baixado com sucesso!', 'success');
      }
    } catch (err) {
      showToast(err.message || 'Erro ao separar PDF.', 'error');
    } finally {
      els.btnCommitPdfSave.disabled = false;
      els.btnCommitPdfZip.disabled = false;
    }
  }

  function insertSnippetAtCursor(textarea, snippet) {
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const before = textarea.value.slice(0, start);
    const after = textarea.value.slice(end);
    textarea.value = `${before}${snippet}${after}`;
    const nextPos = start + snippet.length;
    textarea.focus();
    textarea.setSelectionRange(nextPos, nextPos);
  }

  // ================= EVENTOS =================
  function setupMobileMenu() {
    function setMenuOpen(open) {
      els.menuToggle.setAttribute('aria-expanded', String(open));
      els.mobileNav.hidden = !open;
    }

    els.menuToggle.addEventListener('click', () => {
      const isOpen = els.menuToggle.getAttribute('aria-expanded') === 'true';
      setMenuOpen(!isOpen);
    });

    els.mobileNav.querySelectorAll('a, button').forEach((item) => {
      item.addEventListener('click', () => setMenuOpen(false));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && els.menuToggle.getAttribute('aria-expanded') === 'true') {
        setMenuOpen(false);
        els.menuToggle.focus();
      }
    });
  }

  function setupEvents() {
    setupMobileMenu();

    // Fechar modais por botão, backdrop ou ESC
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.dataset.closeModal);
        if (target) closeModal(target);
      });
    });

    [els.modalCifra, els.modalView, els.modalConfirm, els.modalAccount].forEach((backdrop) => {
      if (!backdrop) return;
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) closeModal(backdrop);
      });
    });

    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (!els.modalConfirm.hidden) closeModal(els.modalConfirm);
      else if (els.modalAccount && !els.modalAccount.hidden) closeModal(els.modalAccount);
      else if (!els.modalView.hidden) closeModal(els.modalView);
      else if (!els.modalCifra.hidden) closeModal(els.modalCifra);
      else if (!els.pickerList.hidden) closePickerDropdown();
    });

    // Data e opções da ficha
    els.repDate.addEventListener('change', updateFilenamePreview);
    els.repIncludeCover.addEventListener('change', renderSetlist);

    // Picker de cifras pelo nome
    els.pickerInput.addEventListener('focus', () => {
      state.pickerHighlight = 0;
      renderPickerDropdown();
    });

    els.pickerInput.addEventListener('input', () => {
      state.pickerHighlight = 0;
      renderPickerDropdown();
    });

    els.pickerInput.addEventListener('blur', () => {
      window.setTimeout(closePickerDropdown, 140);
    });

    els.pickerInput.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (els.pickerList.hidden) {
          state.pickerHighlight = 0;
          renderPickerDropdown();
        } else if (state.pickerResults.length > 0) {
          state.pickerHighlight = (state.pickerHighlight + 1) % state.pickerResults.length;
          renderPickerDropdown();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (state.pickerResults.length > 0) {
          state.pickerHighlight =
            (state.pickerHighlight - 1 + state.pickerResults.length) % state.pickerResults.length;
          renderPickerDropdown();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const chosen =
          state.pickerResults[state.pickerHighlight >= 0 ? state.pickerHighlight : 0] ||
          computePickerMatches(els.pickerInput.value)[0];
        if (chosen) {
          addCifraToSetlist(chosen);
          els.pickerInput.value = '';
          closePickerDropdown();
        } else {
          showToast('Nenhuma cifra com esse nome foi encontrada no banco.', 'error');
        }
      }
    });

    els.pickerAddBtn.addEventListener('click', () => {
      const chosen = computePickerMatches(els.pickerInput.value)[0];
      if (!chosen) {
        showToast('Digite o nome de uma cifra cadastrada no banco.', 'error');
        els.pickerInput.focus();
        return;
      }
      addCifraToSetlist(chosen);
      els.pickerInput.value = '';
      closePickerDropdown();
      els.pickerInput.focus();
    });

    els.btnClearSetlist.addEventListener('click', () => {
      state.setlist = [];
      renderSetlist();
      renderLibraryGrid();
      showToast('Ficha de repertório limpa.');
    });

    els.repForm.addEventListener('submit', (e) => {
      e.preventDefault();
      requestRepertorioPdf({ preview: false });
    });

    els.btnPreviewPdf.addEventListener('click', () => {
      requestRepertorioPdf({ preview: true });
    });

    // Filtros da biblioteca
    els.librarySearch.addEventListener('input', () => {
      state.filters.q = els.librarySearch.value;
      applyLibraryFilters();
    });

    els.typeFilterBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        els.typeFilterBtns.forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        state.filters.type = btn.dataset.typeFilter || '';
        applyLibraryFilters();
      });
    });

    els.libraryKeyFilter.addEventListener('change', () => {
      state.filters.key = els.libraryKeyFilter.value;
      applyLibraryFilters();
    });

    // Tabs do modal de cifra
    els.tabTypeText.addEventListener('click', () => setCifraFormType('text'));
    els.tabTypePdf.addEventListener('click', () => setCifraFormType('pdf'));

    // Dropzone PDF
    els.cifraPdfFile.addEventListener('change', () => {
      const file = els.cifraPdfFile.files && els.cifraPdfFile.files[0];
      if (file) {
        els.dropzoneTitle.textContent = file.name;
        els.dropzoneSubtitle.textContent = `${formatBytes(file.size)} — pronto para envio`;
      } else {
        resetDropzoneLabel();
      }
    });

    ['dragenter', 'dragover'].forEach((ev) => {
      els.pdfDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        els.pdfDropzone.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach((ev) => {
      els.pdfDropzone.addEventListener(ev, () => {
        els.pdfDropzone.classList.remove('is-dragover');
      });
    });

    els.cifraForm.addEventListener('submit', handleSaveCifra);

    // Ações do modal de visualização
    els.btnViewAddRep.addEventListener('click', () => {
      if (state.viewingCifra) {
        addCifraToSetlist(state.viewingCifra);
      }
    });

    els.btnViewDownloadTxt.addEventListener('click', async () => {
      if (!state.viewingCifra || state.viewingCifra.type !== 'text') return;
      try {
        await Auth.downloadFile(`/api/cifras/${state.viewingCifra.id}/txt`, `${slugifyName(state.viewingCifra.name)}.txt`);
      } catch (err) {
        showToast(err.message || 'Erro ao baixar TXT.', 'error');
      }
    });

    els.btnViewDownloadPdf.addEventListener('click', async () => {
      if (!state.viewingCifra) return;
      try {
        await Auth.downloadFile(`/api/cifras/${state.viewingCifra.id}/pdf?download=1`, `${slugifyName(state.viewingCifra.name)}.pdf`);
      } catch (err) {
        showToast(err.message || 'Erro ao baixar PDF.', 'error');
      }
    });

    els.viewPdfOpen.addEventListener('click', async () => {
      if (!state.viewingCifra) return;
      try {
        const ok = await Auth.openPdfInNewTab(`/api/cifras/${state.viewingCifra.id}/pdf`);
        if (!ok) showToast('Permita pop-ups no navegador para abrir a prévia.', 'error');
      } catch (err) {
        showToast(err.message || 'Erro ao abrir PDF.', 'error');
      }
    });

    els.viewPdfDownload.addEventListener('click', async () => {
      if (!state.viewingCifra) return;
      try {
        await Auth.downloadFile(`/api/cifras/${state.viewingCifra.id}/pdf?download=1`, `${slugifyName(state.viewingCifra.name)}.pdf`);
      } catch (err) {
        showToast(err.message || 'Erro ao baixar PDF.', 'error');
      }
    });

    els.btnViewEdit.addEventListener('click', () => {
      if (state.viewingCifra) {
        window.location.href = `./nova-cifra.html?id=${state.viewingCifra.id}`;
      }
    });

    // Atalhos do padrão CentrCifr no editor
    if (els.btnInsertTemplate) {
      els.btnInsertTemplate.addEventListener('click', () => {
        if (!els.cifraContent.value.trim()) {
          els.cifraContent.value = CHART_TEMPLATE;
        } else {
          insertSnippetAtCursor(els.cifraContent, `\n\n${CHART_TEMPLATE}`);
        }
        els.cifraContent.focus();
      });
    }

    els.chartToolbarBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        insertSnippetAtCursor(els.cifraContent, btn.dataset.snippet || '');
      });
    });

    // Eventos da Seção Separar (PDF / TXT)
    els.splitTabBtns.forEach((btn) => {
      btn.addEventListener('click', () => setSplitTab(btn.dataset.splitTab));
    });

    els.exportFormatBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        els.exportFormatBtns.forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        state.exportFormat = btn.dataset.exportFormat === 'txt' ? 'txt' : 'pdf';
        renderExportList();
      });
    });

    els.btnExportSelectAll.addEventListener('click', () => {
      for (const c of getExportEligibleCifras()) state.exportSelectedIds.add(c.id);
      renderExportList();
    });

    els.btnExportClear.addEventListener('click', () => {
      state.exportSelectedIds.clear();
      renderExportList();
    });

    els.btnExportZip.addEventListener('click', handleExportZip);

    els.splitTxtFile.addEventListener('change', async () => {
      const file = els.splitTxtFile.files && els.splitTxtFile.files[0];
      if (!file) return;
      try {
        els.splitTextInput.value = await file.text();
        await handleAnalyzeTextSplit();
      } catch (_err) {
        showToast('Não foi possível ler o arquivo .txt selecionado.', 'error');
      }
    });

    els.btnAnalyzeTextSplit.addEventListener('click', handleAnalyzeTextSplit);
    els.btnClearTextSplit.addEventListener('click', () => {
      els.splitTextInput.value = '';
      els.splitTxtFile.value = '';
      state.splitTextSongs = [];
      renderTextSplitCards();
    });

    els.btnCommitTextSave.addEventListener('click', () => handleCommitTextSplit('save'));
    els.btnCommitTextZipPdf.addEventListener('click', () => handleCommitTextSplit('zip_pdf'));
    els.btnCommitTextZipTxt.addEventListener('click', () => handleCommitTextSplit('zip_txt'));

    els.splitPdfFile.addEventListener('change', () => {
      const file = els.splitPdfFile.files && els.splitPdfFile.files[0];
      if (file) handleInspectSplitPdf(file);
    });

    ['dragenter', 'dragover'].forEach((ev) => {
      els.splitPdfDropzone.addEventListener(ev, (e) => {
        e.preventDefault();
        els.splitPdfDropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach((ev) => {
      els.splitPdfDropzone.addEventListener(ev, () => {
        els.splitPdfDropzone.classList.remove('is-dragover');
      });
    });

    els.btnAddPdfRange.addEventListener('click', () => {
      const last = state.splitPdfRanges[state.splitPdfRanges.length - 1];
      const nextP = Math.min(state.splitPdfPageCount || 1, (last ? last.endPage : 0) + 1);
      state.splitPdfRanges.push({
        name: `Música ${state.splitPdfRanges.length + 1}`,
        musical_key: '',
        startPage: nextP,
        endPage: nextP,
      });
      renderPdfRangeRows();
    });

    els.btnCommitPdfSave.addEventListener('click', () => handleCommitPdfSplit('save'));
    els.btnCommitPdfZip.addEventListener('click', () => handleCommitPdfSplit('zip'));

    // Confirmação de exclusão
    els.btnConfirmOk.addEventListener('click', async () => {
      if (typeof state.pendingConfirm !== 'function') return;
      const action = state.pendingConfirm;
      const original = els.btnConfirmOk.textContent;
      els.btnConfirmOk.disabled = true;
      els.btnConfirmOk.textContent = 'Excluindo...';
      try {
        await action();
        closeModal(els.modalConfirm);
      } catch (err) {
        showToast(err.message || 'Erro ao excluir item.', 'error');
      } finally {
        els.btnConfirmOk.disabled = false;
        els.btnConfirmOk.textContent = original;
        state.pendingConfirm = null;
      }
    });
  }

  // ================= AUTENTICAÇÃO & CONTA =================
  function setAuthMode(mode) {
    state.authMode = mode === 'setup' ? 'setup' : 'login';
    const isSetup = state.authMode === 'setup';
    els.authDisplayWrap.hidden = !isSetup;
    els.authPassHint.hidden = !isSetup;
    els.authRememberWrap.hidden = isSetup;
    els.authBadgeText.textContent = isSetup ? 'Configuração Única Inicial' : 'Acesso Restrito da Equipe';
    els.authTitle.textContent = isSetup ? 'Criar Acesso do Administrador' : 'Entrar no CentrCifr';
    els.authSubtitle.textContent = isSetup
      ? 'Crie o primeiro acesso de administrador. Após esta etapa, o cadastro público fica fechado.'
      : 'Faça login com sua conta autorizada para acessar o banco de cifras e gerar repertórios.';
    els.btnAuthSubmit.textContent = isSetup ? 'Criar Acesso e Entrar' : 'Entrar';
    els.authPassword.setAttribute('autocomplete', isSetup ? 'new-password' : 'current-password');
  }

  function showAuthError(msg) {
    if (!msg) {
      els.authError.hidden = true;
      els.authError.textContent = '';
      return;
    }
    els.authError.textContent = msg;
    els.authError.hidden = false;
  }

  function showLockedScreen() {
    state.currentUser = null;
    els.appShell.hidden = true;
    els.authGate.hidden = false;
    els.authPassword.value = '';
  }

  function showAuthenticatedApp(user) {
    state.currentUser = user;
    els.authGate.hidden = true;
    els.appShell.hidden = false;
    if (els.headerUserName) {
      els.headerUserName.textContent = user.display_name || user.username;
    }
    loadCifras();
    loadRepertorios();
  }

  async function bootstrapAuth() {
    Auth.setUnauthorizedHandler(() => {
      showLockedScreen();
      showAuthError('Sua sessão expirou. Faça login novamente.');
    });

    const existingToken = Auth.getToken();
    if (existingToken) {
      try {
        const res = await apiFetch('/api/auth/me', { skipAuthRedirect: true });
        const data = await res.json();
        if (data && data.user) {
          showAuthenticatedApp(data.user);
          return;
        }
      } catch (_err) {
        Auth.clearSession();
      }
    }

    showLockedScreen();
    try {
      const res = await apiFetch('/api/auth/status', { skipAuthRedirect: true });
      const data = await res.json();
      setAuthMode(data && data.initialized === false ? 'setup' : 'login');
    } catch (_err) {
      setAuthMode('login');
      showAuthError('Conectando ao servidor... se for a primeira abertura, aguarde alguns segundos e tente entrar.');
    }
  }

  async function handleAuthSubmit(e) {
    e.preventDefault();
    showAuthError('');

    const username = els.authUsername.value.trim().toLowerCase();
    const password = els.authPassword.value;
    if (!username || !password) {
      showAuthError('Informe usuário e senha.');
      return;
    }

    const isSetup = state.authMode === 'setup';
    const original = els.btnAuthSubmit.textContent;
    els.btnAuthSubmit.disabled = true;
    els.btnAuthSubmit.textContent = isSetup ? 'Criando acesso...' : 'Entrando...';

    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const payload = isSetup
        ? { username, display_name: els.authDisplayName.value.trim(), password }
        : { username, password, remember: els.authRemember.checked };

      const res = await apiFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        skipAuthRedirect: true,
      });
      const data = await res.json();
      Auth.setSession(data.token, data.user, { remember: isSetup || els.authRemember.checked });
      els.authForm.reset();
      showAuthenticatedApp(data.user);
      showToast(`Bem-vindo, ${data.user.display_name || data.user.username}!`, 'success');
    } catch (err) {
      showAuthError(err.message || 'Não foi possível entrar.');
    } finally {
      els.btnAuthSubmit.disabled = false;
      els.btnAuthSubmit.textContent = original;
    }
  }

  async function loadTeamUsers() {
    if (!state.currentUser || state.currentUser.role !== 'admin') return;
    try {
      const res = await apiFetch('/api/auth/users');
      const { users } = await res.json();
      els.usersList.textContent = '';

      for (const u of users || []) {
        const row = createEl('div', 'user-row');
        const info = createEl('div', 'user-row-info');
        info.appendChild(createEl('strong', '', u.display_name || u.username));
        info.appendChild(
          createEl('span', 'user-row-meta', `@${u.username} • ${u.role === 'admin' ? 'Administrador' : 'Músico'}`)
        );
        row.appendChild(info);

        if (u.id !== state.currentUser.id) {
          const delBtn = createEl('button', 'btn btn-ghost btn-xs', 'Remover');
          delBtn.type = 'button';
          delBtn.addEventListener('click', async () => {
            delBtn.disabled = true;
            try {
              await apiFetch(`/api/auth/users/${u.id}`, { method: 'DELETE' });
              showToast(`Acesso de "${u.username}" removido.`);
              await loadTeamUsers();
            } catch (err) {
              showToast(err.message || 'Erro ao remover acesso.', 'error');
              delBtn.disabled = false;
            }
          });
          row.appendChild(delBtn);
        } else {
          row.appendChild(createEl('span', 'badge badge-key', 'Você'));
        }

        els.usersList.appendChild(row);
      }
    } catch (err) {
      showToast(err.message || 'Erro ao carregar acessos.', 'error');
    }
  }

  function openAccountModal() {
    if (!state.currentUser) return;
    els.accountUserInfo.textContent = `Conectado como ${state.currentUser.display_name || state.currentUser.username} (@${state.currentUser.username}) — ${state.currentUser.role === 'admin' ? 'Administrador' : 'Músico'}`;
    els.formChangePassword.reset();
    const isAdmin = state.currentUser.role === 'admin';
    els.adminUsersSection.hidden = !isAdmin;
    if (isAdmin) {
      els.formCreateUser.reset();
      loadTeamUsers();
    }
    openModal(els.modalAccount);
  }

  function setupAuthEvents() {
    els.authForm.addEventListener('submit', handleAuthSubmit);

    els.btnTogglePass.addEventListener('click', () => {
      const showing = els.authPassword.type === 'text';
      els.authPassword.type = showing ? 'password' : 'text';
      els.btnTogglePass.textContent = showing ? 'Ver' : 'Ocultar';
    });

    const doLogout = () => {
      Auth.clearSession();
      showLockedScreen();
      setAuthMode('login');
      showToast('Você saiu da sua conta.');
    };
    if (els.btnLogout) els.btnLogout.addEventListener('click', doLogout);
    if (els.btnLogoutMobile) els.btnLogoutMobile.addEventListener('click', doLogout);
    if (els.btnOpenAccount) els.btnOpenAccount.addEventListener('click', openAccountModal);
    if (els.btnOpenAccountMobile) els.btnOpenAccountMobile.addEventListener('click', openAccountModal);

    els.formChangePassword.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.btnSavePassword.disabled = true;
      try {
        await apiFetch('/api/auth/password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            current_password: els.accCurPass.value,
            new_password: els.accNewPass.value,
          }),
        });
        els.formChangePassword.reset();
        showToast('Senha atualizada com sucesso!', 'success');
      } catch (err) {
        showToast(err.message || 'Erro ao alterar senha.', 'error');
      } finally {
        els.btnSavePassword.disabled = false;
      }
    });

    els.formCreateUser.addEventListener('submit', async (e) => {
      e.preventDefault();
      els.btnCreateUser.disabled = true;
      try {
        await apiFetch('/api/auth/users', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            display_name: els.newUserName.value.trim(),
            username: els.newUserLogin.value.trim().toLowerCase(),
            password: els.newUserPass.value,
            role: els.newUserRole.value,
          }),
        });
        els.formCreateUser.reset();
        showToast('Novo acesso criado com sucesso!', 'success');
        await loadTeamUsers();
      } catch (err) {
        showToast(err.message || 'Erro ao criar usuário.', 'error');
      } finally {
        els.btnCreateUser.disabled = false;
      }
    });
  }

  // ================= INICIALIZAÇÃO =================
  function init() {
    populateKeySelects();
    els.repDate.value = getLocalTodayIso();
    updateFilenamePreview();
    setupEvents();
    setupAuthEvents();
    Auth.setupBackgroundAndScroll({ sectionIds: ['repertorio', 'biblioteca', 'separar', 'historico'] });
    bootstrapAuth();
  }

  init();
})();
