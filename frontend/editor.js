(() => {
  'use strict';

  const Auth = window.CentrCifrAuth;
  const DRAFT_KEY = 'centrcifr_studio_draft_v1';

  const MUSICAL_KEYS = [
    'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
    'Cm', 'C#m', 'Dbm', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gbm', 'Gm', 'G#m', 'Abm', 'Am', 'A#m', 'Bbm', 'Bm',
  ];

  const SHARP_SCALE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  const FLAT_SCALE = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const NOTE_TO_INDEX = {
    C: 0, 'B#': 0,
    'C#': 1, Db: 1,
    D: 2,
    'D#': 3, Eb: 3,
    E: 4, Fb: 4,
    F: 5, 'E#': 5,
    'F#': 6, Gb: 6,
    G: 7,
    'G#': 8, Ab: 8,
    A: 9,
    'A#': 10, Bb: 10,
    B: 11, Cb: 11,
  };

  const CHORD_TOKEN_RE =
    /^([A-G](?:#|b)?)((?:m|maj|min|dim|aug|sus|add|M)?\d*(?:\([^)]+\))?)(?:\/([A-G](?:#|b)?))?$/;

  const CHART_SECTION_RE =
    /^((?:PR[ÉE]-?REFR[ÃA]O|REFR[ÃA]O|ESTROFE|INTRO(?:DU[ÇC][ÃA]O)?|INSTRUMENTAL|SOLO|PONTE|INTERL[ÚU]DIO|VERSO|CORO|FINAL|OUTRO|BRIDGE)(?:\s+\d+x?)?(?:\s+\d+)?)(?=\s|$|[“"(\[:])/i;

  const FULL_TEMPLATE = `INTRO (TECL)
||: Em | C | G | % :||

ESTROFE “Primeira frase da estrofe...”
||: Em | C | G | % :||
“Segunda frase...”
||: Em | C | G | % :||

PRÉ-REFRÃO “Frase do pré-refrão...”
||: C | D | Em | G :||

REFRÃO “Frase do refrão...”
||: Em | C | G | D :||
“Frase do refrão...”
||: Em | C | G | D :||

INSTRUMENTAL
| Em | % | % | % |

PONTE (+ BAT) “Frase da ponte...”
||: C | D | Em | G :||
| C | D | Em | G   pausa |
                   1 2 3 4

REFRÃO 2x “Frase do refrão...”
||: Em | C | G | D :|| Em |`;

  const state = {
    editingId: null,
    existingCifra: null,
    activeType: 'text',
    preferFlats: false,
    zoom: 1,
    undoStack: [],
    redoStack: [],
    lastSnapshot: '',
    draftTimer: null,
  };

  const els = {
    loading: document.getElementById('studio-loading'),
    shell: document.getElementById('studio-shell'),
    heading: document.getElementById('studio-heading'),
    desc: document.getElementById('studio-desc'),
    draftStatus: document.getElementById('draft-status'),
    btnTestPdfTop: document.getElementById('btn-test-pdf'),
    btnTestPdfBottom: document.getElementById('btn-test-pdf-bottom'),
    btnSaveTop: document.getElementById('btn-studio-save-top'),
    btnSaveBottom: document.getElementById('btn-studio-save'),
    tabText: document.getElementById('studio-tab-text'),
    tabPdf: document.getElementById('studio-tab-pdf'),
    paneText: document.getElementById('studio-pane-text'),
    panePdf: document.getElementById('studio-pane-pdf'),
    form: document.getElementById('studio-form'),
    cifraId: document.getElementById('studio-cifra-id'),
    name: document.getElementById('st-name'),
    artist: document.getElementById('st-artist'),
    key: document.getElementById('st-key'),
    bpm: document.getElementById('st-bpm'),
    notes: document.getElementById('st-notes'),
    content: document.getElementById('st-content'),
    lineNumbers: document.getElementById('line-numbers'),
    livePreview: document.getElementById('studio-live-preview'),
    metrics: document.getElementById('studio-metrics'),
    split: document.getElementById('studio-split'),
    layoutBtns: Array.from(document.querySelectorAll('[data-studio-layout]')),
    snippetBtns: Array.from(document.querySelectorAll('[data-snippet]')),
    btnUndo: document.getElementById('btn-undo'),
    btnRedo: document.getElementById('btn-redo'),
    btnDupLine: document.getElementById('btn-dup-line'),
    btnWrapQuote: document.getElementById('btn-wrap-quote'),
    btnAutoFormat: document.getElementById('btn-auto-format'),
    btnTransposeDown: document.getElementById('btn-transpose-down'),
    btnTransposeUp: document.getElementById('btn-transpose-up'),
    transposeKeyLabel: document.getElementById('transpose-key-label'),
    btnToggleFind: document.getElementById('btn-toggle-find'),
    findBar: document.getElementById('find-replace-bar'),
    findInput: document.getElementById('find-input'),
    replaceInput: document.getElementById('replace-input'),
    btnReplaceOne: document.getElementById('btn-replace-one'),
    btnReplaceAll: document.getElementById('btn-replace-all'),
    btnCloseFind: document.getElementById('btn-close-find'),
    importTxt: document.getElementById('st-import-txt'),
    btnTemplate: document.getElementById('btn-st-template'),
    btnClear: document.getElementById('btn-st-clear'),
    btnZoomOut: document.getElementById('btn-zoom-out'),
    btnZoomIn: document.getElementById('btn-zoom-in'),
    zoomLabel: document.getElementById('zoom-label'),
    pdfDropzone: document.getElementById('st-pdf-dropzone'),
    pdfFile: document.getElementById('st-pdf-file'),
    dropTitle: document.getElementById('st-dropzone-title'),
    dropSub: document.getElementById('st-dropzone-subtitle'),
    existingPdfHint: document.getElementById('st-existing-pdf-hint'),
    toastRegion: document.getElementById('toast-region'),
  };

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function showToast(message, variant = 'info') {
    const toast = createEl(
      'div',
      `toast${variant === 'error' ? ' is-error' : variant === 'success' ? ' is-success' : ''}`,
      message
    );
    els.toastRegion.appendChild(toast);
    window.setTimeout(() => toast.remove(), 4200);
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 KB';
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }

  // ================= UNDO / REDO =================
  function pushUndoSnapshot(val) {
    if (val === state.lastSnapshot) return;
    if (state.lastSnapshot !== '') {
      state.undoStack.push(state.lastSnapshot);
      if (state.undoStack.length > 60) state.undoStack.shift();
    }
    state.lastSnapshot = val;
    state.redoStack = [];
    updateUndoButtons();
  }

  function updateUndoButtons() {
    els.btnUndo.disabled = state.undoStack.length === 0;
    els.btnRedo.disabled = state.redoStack.length === 0;
  }

  function doUndo() {
    if (state.undoStack.length === 0) return;
    state.redoStack.push(els.content.value);
    const prev = state.undoStack.pop();
    els.content.value = prev;
    state.lastSnapshot = prev;
    updateUndoButtons();
    refreshEditorUI();
    scheduleDraftSave();
  }

  function doRedo() {
    if (state.redoStack.length === 0) return;
    state.undoStack.push(els.content.value);
    const next = state.redoStack.pop();
    els.content.value = next;
    state.lastSnapshot = next;
    updateUndoButtons();
    refreshEditorUI();
    scheduleDraftSave();
  }

  // ================= UTILITÁRIOS MUSICAIS =================
  function isBarLine(line) {
    const t = String(line || '').trim();
    return Boolean(t) && t.startsWith('|') && (t.match(/\|/g) || []).length >= 2;
  }

  function isBeatCountLine(line) {
    const t = String(line || '').trim();
    return Boolean(t) && /^[1-8](?:\s+[1-8]){0,15}$/.test(t);
  }

  function isTraditionalChordLine(line) {
    const t = String(line || '').trim();
    if (!t || /^\[.*\]$/.test(t) || CHART_SECTION_RE.test(t) || /^[“"(]/.test(t)) return false;
    const tokens = t.replace(/[|()[\].,:;•\-–—]+/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return false;
    const chordCount = tokens.filter((tok) => CHORD_TOKEN_RE.test(tok)).length;
    return chordCount > 0 && chordCount / tokens.length >= 0.7;
  }

  function isCentrCifrChart(text) {
    const lines = String(text || '').split(/\r?\n/);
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

  function transposeNote(note, semitones, preferFlats) {
    const idx = NOTE_TO_INDEX[note];
    if (idx === undefined) return note;
    const nextIdx = ((idx + semitones) % 12 + 12) % 12;
    return preferFlats ? FLAT_SCALE[nextIdx] : SHARP_SCALE[nextIdx];
  }

  function transposeChordToken(token, semitones, preferFlats) {
    const match = CHORD_TOKEN_RE.exec(token);
    if (!match) return token;
    const [, root, quality, bass] = match;
    const newRoot = transposeNote(root, semitones, preferFlats);
    const newBass = bass ? `/${transposeNote(bass, semitones, preferFlats)}` : '';
    return `${newRoot}${quality || ''}${newBass}`;
  }

  function transposeAll(semitones) {
    const currentText = els.content.value;
    pushUndoSnapshot(currentText);

    if (els.key.value) {
      const isMinor = els.key.value.endsWith('m');
      const root = isMinor ? els.key.value.slice(0, -1) : els.key.value;
      const targetIdx = ((NOTE_TO_INDEX[root] + semitones) % 12 + 12) % 12;
      // Escolhe sustenido ou bemol naturalmente conforme armadura de clave comum
      const flatIndices = new Set([1, 3, 5, 8, 10]); // Db, Eb, F, Ab, Bb
      state.preferFlats = flatIndices.has(targetIdx);
      const newRoot = transposeNote(root, semitones, state.preferFlats);
      const candidate = isMinor ? `${newRoot}m` : newRoot;
      if (MUSICAL_KEYS.includes(candidate)) {
        els.key.value = candidate;
      }
    }

    const lines = currentText.split('\n');
    const out = lines.map((line) => {
      if (isBarLine(line) || isTraditionalChordLine(line)) {
        return line.replace(
          /\b([A-G](?:#|b)?(?:(?:m|maj|min|dim|aug|sus|add|M)?\d*(?:\([^)]+\))?)(?:\/[A-G](?:#|b)?)?)(?=\s|\||-|\]|\)|$)/g,
          (tok) => {
            if (/^(pausa|break|stop|para|tutti)$/i.test(tok)) return tok;
            return transposeChordToken(tok, semitones, state.preferFlats);
          }
        );
      }
      return line;
    });

    els.content.value = out.join('\n');
    state.lastSnapshot = els.content.value;
    updateKeyLabel();
    refreshEditorUI();
    scheduleDraftSave();
    showToast(
      semitones > 0
        ? `Transposto +1 semitom${els.key.value ? ` (Tom: ${els.key.value})` : ''}.`
        : `Transposto -1 semitom${els.key.value ? ` (Tom: ${els.key.value})` : ''}.`,
      'success'
    );
  }

  // ================= AUTO-PADRONIZAÇÃO =================
  function autoFormatChart() {
    const raw = els.content.value;
    if (!raw.trim()) return;
    pushUndoSnapshot(raw);

    const lines = raw.replace(/\r\n/g, '\n').split('\n');
    const formatted = [];
    let prevBlank = false;

    for (const rawLine of lines) {
      if (isBeatCountLine(rawLine)) {
        formatted.push(rawLine.replace(/\s+$/, ''));
        prevBlank = false;
        continue;
      }

      const trimmed = rawLine.trim();
      if (!trimmed) {
        if (!prevBlank && formatted.length > 0) {
          formatted.push('');
          prevBlank = true;
        }
        continue;
      }
      prevBlank = false;

      if (isBarLine(trimmed)) {
        let bar = trimmed
          .replace(/\|\|\s*:/g, '||:')
          .replace(/:\s*\|\|/g, ':||')
          .replace(/\s*\|\s*/g, ' | ')
          .replace(/\|\s*\|\s*:/g, '||: ')
          .replace(/:\s*\|\s*\|/g, ' :||')
          .replace(/\s+-\s+/g, ' - ')
          .replace(/\s{2,}/g, ' ')
          .trim();
        bar = bar.replace(/\s+(pausa)\b/gi, '   $1');
        formatted.push(bar);
        continue;
      }

      let clean = trimmed.replace(/"([^"]+)"/g, '“$1”');
      const secMatch = CHART_SECTION_RE.exec(clean);
      if (secMatch) {
        const label = secMatch[1].toUpperCase().replace(/(\d)X\b/g, '$1x');
        const rest = clean.slice(secMatch[1].length);
        if (formatted.length > 0 && formatted[formatted.length - 1] !== '') {
          formatted.push('');
        }
        clean = `${label}${rest}`;
      }

      formatted.push(clean);
    }

    els.content.value = formatted.join('\n').trim();
    state.lastSnapshot = els.content.value;
    refreshEditorUI();
    scheduleDraftSave();
    showToast('Cifra padronizada no formato oficial CentrCifr!', 'success');
  }

  // ================= RENDERIZADOR DA FOLHA AO VIVO =================
  function appendAnnotationNodes(parentEl, text) {
    const pattern = /(\([^)]+\)|[“"][^”"]+[”"])/g;
    let lastIdx = 0;
    let match;
    while ((match = pattern.exec(text)) !== null) {
      if (match.index > lastIdx) {
        parentEl.appendChild(document.createTextNode(text.slice(lastIdx, match.index)));
      }
      const tok = match[0];
      parentEl.appendChild(createEl('span', tok.startsWith('(') ? 'chart-band-cue' : 'chart-quote', tok));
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
      parentEl.appendChild(
        createEl('span', tok === '|:' || tok === ':|' ? 'chart-repeat' : 'chart-pausa', tok)
      );
      lastIdx = match.index + tok.length;
    }
    if (lastIdx < line.length) {
      parentEl.appendChild(createEl('span', 'chart-bar-line', line.slice(lastIdx)));
    }
  }

  function updateLineNumbers() {
    const lineCount = Math.max(1, (els.content.value || '').split('\n').length);
    const nums = [];
    for (let i = 1; i <= lineCount; i += 1) nums.push(String(i));
    els.lineNumbers.textContent = nums.join('\n');
    els.lineNumbers.scrollTop = els.content.scrollTop;
  }

  function renderLivePreview() {
    const text = els.content.value || '';
    const lines = text.split('\n');
    const barLines = lines.filter((l) => isBarLine(l)).length;
    const estPages = Math.max(1, Math.ceil(lines.length / 44));
    els.metrics.textContent = `${lines.length} ${lines.length === 1 ? 'linha' : 'linhas'} • ${barLines} ${barLines === 1 ? 'linha de compasso' : 'linhas de compasso'} • ~${estPages} ${estPages === 1 ? 'página' : 'páginas'}`;

    els.livePreview.textContent = '';
    els.livePreview.style.fontSize = `${(0.95 * state.zoom).toFixed(2)}rem`;

    const songName = (els.name.value.trim() || 'NOME DA MÚSICA').toUpperCase();
    const songKey = els.key.value;
    const heading = songKey ? `${songName} - ${songKey}` : songName;

    const useChart = isCentrCifrChart(text) || !text.trim();
    els.livePreview.classList.toggle('is-chart-paper', useChart);

    if (useChart) {
      els.livePreview.appendChild(createEl('div', 'chart-paper-heading', heading));
      const metaParts = [];
      if (els.artist.value.trim()) metaParts.push(els.artist.value.trim());
      if (els.bpm.value.trim()) metaParts.push(`${els.bpm.value.trim()} BPM`);
      if (els.notes.value.trim()) metaParts.push(els.notes.value.trim());
      if (metaParts.length > 0) {
        els.livePreview.appendChild(createEl('div', 'chart-paper-meta', metaParts.join('  •  ')));
      }

      if (!text.trim()) {
        els.livePreview.appendChild(
          createEl(
            'p',
            'preview-placeholder',
            'Digite sua cifra ao lado ou clique nos botões de seção e compassos acima para acompanhar a folha final ao vivo.'
          )
        );
        return;
      }

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          els.livePreview.appendChild(createEl('div', 'chart-line', ' '));
          continue;
        }
        if (isBarLine(line)) {
          const row = createEl('div', 'chart-line');
          appendBarNodes(row, trimmed);
          els.livePreview.appendChild(row);
          continue;
        }
        if (isBeatCountLine(line)) {
          els.livePreview.appendChild(createEl('div', 'chart-line chart-beat-count', line));
          continue;
        }
        const secMatch = CHART_SECTION_RE.exec(trimmed);
        if (secMatch) {
          const row = createEl('div', 'chart-line');
          const label = secMatch[1].toUpperCase().replace(/(\d)X\b/g, '$1x');
          row.appendChild(createEl('span', `chart-hl ${getSectionColorClass(label)}`, label));
          const rest = trimmed.slice(secMatch[1].length);
          if (rest) appendAnnotationNodes(row, rest);
          els.livePreview.appendChild(row);
          continue;
        }
        if (/^(?:\([^)]+\)|[“"][^”"]+[”"])/.test(trimmed)) {
          const row = createEl('div', 'chart-line');
          appendAnnotationNodes(row, trimmed);
          els.livePreview.appendChild(row);
          continue;
        }
        els.livePreview.appendChild(createEl('div', 'chart-line', line));
      }
    } else {
      for (const line of lines) {
        let cls = 'sheet-line';
        if (/^\[.+\]$/.test(line.trim())) cls += ' is-section';
        else if (isTraditionalChordLine(line)) cls += ' is-chord';
        els.livePreview.appendChild(createEl('div', cls, line || ' '));
      }
    }
  }

  function refreshEditorUI() {
    updateLineNumbers();
    renderLivePreview();
  }

  // ================= AÇÕES DO EDITOR =================
  function insertSnippet(snippet) {
    pushUndoSnapshot(els.content.value);
    const ta = els.content;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    ta.value = `${ta.value.slice(0, start)}${snippet}${ta.value.slice(end)}`;
    const nextPos = start + snippet.length;
    ta.focus();
    ta.setSelectionRange(nextPos, nextPos);
    state.lastSnapshot = ta.value;
    refreshEditorUI();
    scheduleDraftSave();
  }

  function wrapQuote() {
    pushUndoSnapshot(els.content.value);
    const ta = els.content;
    const start = ta.selectionStart ?? ta.value.length;
    const end = ta.selectionEnd ?? ta.value.length;
    const selected = ta.value.slice(start, end) || 'Frase de deixa...';
    const wrapped = `“${selected.replace(/^[“"]|[”"]$/g, '')}”`;
    ta.value = `${ta.value.slice(0, start)}${wrapped}${ta.value.slice(end)}`;
    ta.focus();
    ta.setSelectionRange(start + 1, start + wrapped.length - 1);
    state.lastSnapshot = ta.value;
    refreshEditorUI();
    scheduleDraftSave();
  }

  function duplicateLine() {
    pushUndoSnapshot(els.content.value);
    const ta = els.content;
    const pos = ta.selectionStart ?? 0;
    const val = ta.value;
    const lineStart = val.lastIndexOf('\n', pos - 1) + 1;
    let lineEnd = val.indexOf('\n', pos);
    if (lineEnd === -1) lineEnd = val.length;
    const lineText = val.slice(lineStart, lineEnd);
    ta.value = `${val.slice(0, lineEnd)}\n${lineText}${val.slice(lineEnd)}`;
    const nextPos = lineEnd + 1 + lineText.length;
    ta.focus();
    ta.setSelectionRange(nextPos, nextPos);
    state.lastSnapshot = ta.value;
    refreshEditorUI();
    scheduleDraftSave();
  }

  function updateKeyLabel() {
    els.transposeKeyLabel.textContent = els.key.value || '—';
  }

  function setMode(type) {
    state.activeType = type === 'pdf' ? 'pdf' : 'text';
    const isPdf = state.activeType === 'pdf';
    els.tabText.classList.toggle('is-active', !isPdf);
    els.tabText.setAttribute('aria-selected', String(!isPdf));
    els.tabPdf.classList.toggle('is-active', isPdf);
    els.tabPdf.setAttribute('aria-selected', String(isPdf));
    els.paneText.hidden = isPdf;
    els.panePdf.hidden = !isPdf;
    els.btnTestPdfTop.hidden = isPdf;
    els.btnTestPdfBottom.hidden = isPdf;
  }

  // ================= RASCUNHO AUTOMÁTICO =================
  function scheduleDraftSave() {
    if (state.editingId) return;
    if (state.draftTimer) window.clearTimeout(state.draftTimer);
    els.draftStatus.textContent = 'Editando...';
    state.draftTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({
            name: els.name.value,
            artist: els.artist.value,
            musical_key: els.key.value,
            bpm: els.bpm.value,
            notes: els.notes.value,
            content: els.content.value,
          })
        );
        els.draftStatus.textContent = 'Rascunho salvo';
      } catch (_err) {
        // ignora
      }
    }, 500);
  }

  function restoreDraft() {
    if (state.editingId) return;
    try {
      const raw = localStorage.getItem(DRAFT_KEY);
      if (!raw) return;
      const d = JSON.parse(raw);
      if (!d || (!d.name && !d.content)) return;
      els.name.value = d.name || '';
      els.artist.value = d.artist || '';
      els.key.value = d.musical_key || '';
      els.bpm.value = d.bpm || '';
      els.notes.value = d.notes || '';
      els.content.value = d.content || '';
      state.lastSnapshot = els.content.value;
      els.draftStatus.textContent = 'Rascunho restaurado';
    } catch (_err) {
      // ignora
    }
  }

  // ================= SALVAR & PRÉ-VISUALIZAR PDF =================
  async function handleSave() {
    const name = els.name.value.trim();
    if (!name) {
      showToast('Informe o nome da música.', 'error');
      els.name.focus();
      return;
    }

    const selectedFile = els.pdfFile.files && els.pdfFile.files[0];
    if (state.activeType === 'text' && !els.content.value.trim()) {
      showToast('Digite ou cole o conteúdo da cifra.', 'error');
      els.content.focus();
      return;
    }

    if (state.activeType === 'pdf') {
      const hasExistingPdf = Boolean(state.editingId && state.existingCifra && state.existingCifra.type === 'pdf');
      if (!selectedFile && !hasExistingPdf) {
        showToast('Selecione um arquivo PDF para enviar.', 'error');
        return;
      }
    }

    const fd = new FormData();
    fd.append('name', name);
    fd.append('artist', els.artist.value.trim());
    fd.append('musical_key', els.key.value);
    if (els.bpm.value.trim()) fd.append('bpm', els.bpm.value.trim());
    fd.append('notes', els.notes.value.trim());
    fd.append('type', state.activeType);

    if (state.activeType === 'text') {
      fd.append('content', els.content.value);
    } else if (selectedFile) {
      fd.append('pdf_file', selectedFile);
    }

    const origBottom = els.btnSaveBottom.textContent;
    const origTop = els.btnSaveTop.textContent;
    els.btnSaveBottom.disabled = true;
    els.btnSaveTop.disabled = true;
    els.btnSaveBottom.textContent = 'Salvando...';
    els.btnSaveTop.textContent = 'Salvando...';

    try {
      const endpoint = state.editingId ? `/api/cifras/${state.editingId}` : '/api/cifras';
      const method = state.editingId ? 'PUT' : 'POST';
      const res = await Auth.apiFetch(endpoint, { method, body: fd });
      const data = await res.json();

      localStorage.removeItem(DRAFT_KEY);
      showToast(
        state.editingId
          ? `Cifra "${data.cifra.name}" atualizada com sucesso!`
          : `Cifra "${data.cifra.name}" cadastrada no banco de dados!`,
        'success'
      );

      window.setTimeout(() => {
        window.location.href = './index.html#biblioteca';
      }, 650);
    } catch (err) {
      showToast(err.message || 'Erro ao salvar cifra.', 'error');
    } finally {
      els.btnSaveBottom.disabled = false;
      els.btnSaveTop.disabled = false;
      els.btnSaveBottom.textContent = origBottom;
      els.btnSaveTop.textContent = origTop;
    }
  }

  async function handlePreviewPdf() {
    if (state.activeType !== 'text') return;
    if (!els.content.value.trim()) {
      showToast('Escreva a cifra antes de pré-visualizar o PDF.', 'error');
      return;
    }

    els.btnTestPdfTop.disabled = true;
    els.btnTestPdfBottom.disabled = true;
    try {
      const fd = new FormData();
      fd.append('name', els.name.value.trim() || 'Prévia da Cifra');
      fd.append('artist', els.artist.value.trim());
      fd.append('musical_key', els.key.value);
      if (els.bpm.value.trim()) fd.append('bpm', els.bpm.value.trim());
      fd.append('notes', els.notes.value.trim());
      fd.append('content', els.content.value);

      const opened = await Auth.openPdfInNewTab('/api/cifras/preview-pdf', {
        method: 'POST',
        body: fd,
      });
      if (!opened) {
        showToast('Permita pop-ups no navegador para abrir a prévia em PDF.', 'error');
      }
    } catch (err) {
      showToast(err.message || 'Erro ao gerar prévia em PDF.', 'error');
    } finally {
      els.btnTestPdfTop.disabled = false;
      els.btnTestPdfBottom.disabled = false;
    }
  }

  async function loadExistingOrDraft() {
    const params = new URLSearchParams(window.location.search);
    const idParam = Number(params.get('id'));
    if (!Number.isInteger(idParam) || idParam <= 0) {
      restoreDraft();
      updateKeyLabel();
      refreshEditorUI();
      return;
    }

    try {
      const res = await Auth.apiFetch(`/api/cifras/${idParam}`);
      const { cifra } = await res.json();
      state.editingId = cifra.id;
      state.existingCifra = cifra;

      els.heading.textContent = `Editar: ${cifra.name}`;
      els.desc.textContent = 'Edite com transposição de tom, ferramentas de texto e prévia ao vivo no padrão CentrCifr.';
      els.btnSaveTop.textContent = 'Salvar Alterações';
      els.btnSaveBottom.textContent = 'Salvar Alterações';
      els.draftStatus.textContent = 'Modo edição';

      els.cifraId.value = String(cifra.id);
      els.name.value = cifra.name || '';
      els.artist.value = cifra.artist || '';
      els.key.value = cifra.musical_key || '';
      els.bpm.value = cifra.bpm ? String(cifra.bpm) : '';
      els.notes.value = cifra.notes || '';
      els.content.value = cifra.content || '';
      state.lastSnapshot = els.content.value;

      if (cifra.type === 'pdf') {
        els.existingPdfHint.hidden = false;
        els.existingPdfHint.textContent = `PDF atual salvo: ${cifra.pdf_filename || 'cifra.pdf'} (${cifra.page_count || 1} pág., ${formatBytes(cifra.pdf_size)}). Deixe vazio para manter o arquivo atual.`;
      }

      setMode(cifra.type);
      updateKeyLabel();
      refreshEditorUI();
    } catch (err) {
      showToast(err.message || 'Não foi possível carregar esta cifra.', 'error');
    }
  }

  function setupEvents() {
    els.tabText.addEventListener('click', () => setMode('text'));
    els.tabPdf.addEventListener('click', () => setMode('pdf'));

    els.name.addEventListener('input', () => { renderLivePreview(); scheduleDraftSave(); });
    els.artist.addEventListener('input', () => { renderLivePreview(); scheduleDraftSave(); });
    els.bpm.addEventListener('input', () => { renderLivePreview(); scheduleDraftSave(); });
    els.notes.addEventListener('input', () => { renderLivePreview(); scheduleDraftSave(); });
    els.key.addEventListener('change', () => { updateKeyLabel(); renderLivePreview(); scheduleDraftSave(); });

    els.content.addEventListener('scroll', () => {
      els.lineNumbers.scrollTop = els.content.scrollTop;
    });

    let snapTimer = null;
    els.content.addEventListener('input', () => {
      refreshEditorUI();
      scheduleDraftSave();
      if (snapTimer) window.clearTimeout(snapTimer);
      snapTimer = window.setTimeout(() => pushUndoSnapshot(els.content.value), 550);
    });

    els.content.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        insertSnippet('  ');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        duplicateLine();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        if (state.undoStack.length > 0) {
          e.preventDefault();
          doUndo();
        }
      } else if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.shiftKey && e.key.toLowerCase() === 'z'))) {
        if (state.redoStack.length > 0) {
          e.preventDefault();
          doRedo();
        }
      }
    });

    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    });

    els.btnUndo.addEventListener('click', doUndo);
    els.btnRedo.addEventListener('click', doRedo);
    els.btnDupLine.addEventListener('click', duplicateLine);
    els.btnWrapQuote.addEventListener('click', wrapQuote);
    els.btnAutoFormat.addEventListener('click', autoFormatChart);
    els.btnTransposeDown.addEventListener('click', () => transposeAll(-1));
    els.btnTransposeUp.addEventListener('click', () => transposeAll(1));

    els.snippetBtns.forEach((btn) => {
      btn.addEventListener('click', () => insertSnippet(btn.dataset.snippet || ''));
    });

    els.btnToggleFind.addEventListener('click', () => {
      els.findBar.hidden = !els.findBar.hidden;
      if (!els.findBar.hidden) els.findInput.focus();
    });
    els.btnCloseFind.addEventListener('click', () => { els.findBar.hidden = true; });

    els.btnReplaceOne.addEventListener('click', () => {
      const needle = els.findInput.value;
      if (!needle) return;
      const cur = els.content.value;
      const idx = cur.indexOf(needle);
      if (idx === -1) {
        showToast(`"${needle}" não encontrado.`, 'error');
        return;
      }
      pushUndoSnapshot(cur);
      els.content.value = `${cur.slice(0, idx)}${els.replaceInput.value}${cur.slice(idx + needle.length)}`;
      state.lastSnapshot = els.content.value;
      refreshEditorUI();
      scheduleDraftSave();
      showToast('1 ocorrência substituída.', 'success');
    });

    els.btnReplaceAll.addEventListener('click', () => {
      const needle = els.findInput.value;
      if (!needle) return;
      const cur = els.content.value;
      const parts = cur.split(needle);
      if (parts.length <= 1) {
        showToast(`"${needle}" não encontrado.`, 'error');
        return;
      }
      pushUndoSnapshot(cur);
      els.content.value = parts.join(els.replaceInput.value);
      state.lastSnapshot = els.content.value;
      refreshEditorUI();
      scheduleDraftSave();
      showToast(`${parts.length - 1} ocorrências substituídas!`, 'success');
    });

    els.importTxt.addEventListener('change', async () => {
      const file = els.importTxt.files && els.importTxt.files[0];
      if (!file) return;
      try {
        const text = await file.text();
        pushUndoSnapshot(els.content.value);
        els.content.value = text.replace(/\r\n/g, '\n');
        state.lastSnapshot = els.content.value;
        if (!els.name.value.trim()) {
          els.name.value = file.name.replace(/\.txt$/i, '').replace(/[-_]+/g, ' ').trim();
        }
        refreshEditorUI();
        scheduleDraftSave();
        showToast(`Arquivo "${file.name}" importado para o editor!`, 'success');
      } catch (_err) {
        showToast('Erro ao ler o arquivo .txt.', 'error');
      } finally {
        els.importTxt.value = '';
      }
    });

    els.btnTemplate.addEventListener('click', () => {
      pushUndoSnapshot(els.content.value);
      els.content.value = els.content.value.trim()
        ? `${els.content.value.trim()}\n\n${FULL_TEMPLATE}`
        : FULL_TEMPLATE;
      state.lastSnapshot = els.content.value;
      refreshEditorUI();
      scheduleDraftSave();
    });

    els.btnClear.addEventListener('click', () => {
      if (!els.content.value.trim()) return;
      pushUndoSnapshot(els.content.value);
      els.content.value = '';
      state.lastSnapshot = '';
      refreshEditorUI();
      scheduleDraftSave();
      showToast('Editor limpo (clique em Desfazer se quiser recuperar).');
    });

    els.layoutBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.studioLayout;
        els.layoutBtns.forEach((b) => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        els.split.classList.remove('is-editor-only', 'is-preview-only');
        if (mode === 'editor') els.split.classList.add('is-editor-only');
        else if (mode === 'preview') els.split.classList.add('is-preview-only');
      });
    });

    els.btnZoomOut.addEventListener('click', () => {
      state.zoom = Math.max(0.75, +(state.zoom - 0.1).toFixed(2));
      els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
      renderLivePreview();
    });
    els.btnZoomIn.addEventListener('click', () => {
      state.zoom = Math.min(1.4, +(state.zoom + 0.1).toFixed(2));
      els.zoomLabel.textContent = `${Math.round(state.zoom * 100)}%`;
      renderLivePreview();
    });

    els.pdfFile.addEventListener('change', () => {
      const f = els.pdfFile.files && els.pdfFile.files[0];
      if (f) {
        els.dropTitle.textContent = f.name;
        els.dropSub.textContent = `${formatBytes(f.size)} — pronto para salvar`;
      } else {
        els.dropTitle.textContent = 'Clique para selecionar ou arraste um PDF aqui';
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

    els.btnTestPdfTop.addEventListener('click', handlePreviewPdf);
    els.btnTestPdfBottom.addEventListener('click', handlePreviewPdf);
    els.btnSaveTop.addEventListener('click', handleSave);
    els.form.addEventListener('submit', (e) => {
      e.preventDefault();
      handleSave();
    });
  }

  async function init() {
    for (const k of MUSICAL_KEYS) {
      const opt = document.createElement('option');
      opt.value = k;
      opt.textContent = k;
      els.key.appendChild(opt);
    }

    Auth.setupBackgroundAndScroll();
    Auth.setUnauthorizedHandler(() => {
      window.location.href = './index.html';
    });

    if (!Auth.getToken()) {
      window.location.href = './index.html';
      return;
    }

    try {
      await Auth.apiFetch('/api/auth/me', { skipAuthRedirect: true });
    } catch (_err) {
      Auth.clearSession();
      window.location.href = './index.html';
      return;
    }

    els.loading.hidden = true;
    els.shell.hidden = false;
    setupEvents();
    await loadExistingOrDraft();
  }

  init();
})();
