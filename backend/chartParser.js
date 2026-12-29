/**
 * Parser estruturado para o padrão CentrCifr de mapas de cifras por compasso.
 *
 * Regras aprendidas do padrão oficial:
 * 1. Cabeçalho da música: "NOME DA MÚSICA - TOM" (ex: "DESPERTA - G", "TUDO É PERDA - Db")
 * 2. Seções com marca-texto:
 *    - ciano:   INTRO, INSTRUMENTAL, SOLO, PONTE, INTERLÚDIO, FINAL, OUTRO
 *    - verde:   ESTROFE, PRÉ-REFRÃO, PRE-REFRÃO, PRE-REFRAO, VERSO
 *    - amarelo: REFRÃO, REFRAO, CORO (aceita multiplicador ex: "REFRÃO 2x")
 * 3. Indicações de instrumento/dinâmica em vermelho negrito: (GUIT), (TECL), (+ BAT), pausa
 * 4. Frases-guia (deixas de letra) entre aspas em verde oliva negrito: “Sopra em mim...”
 * 5. Compassos com barras | ... | em negrito sublinhado, com ritornelos |: e :| em laranja
 * 6. Contagem de tempos sob os compassos em azul negrito: "1 2", "1 2 3 4"
 */

const SECTION_REGEX =
  /^((?:PR[ÉE]-?REFR[ÃA]O|REFR[ÃA]O|ESTROFE|INTRO(?:DU[ÇC][ÃA]O)?|INSTRUMENTAL|SOLO|PONTE|INTERL[ÚU]DIO|VERSO|CORO|FINAL|OUTRO|BRIDGE)(?:\s+\d+x?)?(?:\s+\d+)?)(?=\s|$|[“"(\[:])/i;

const SECTION_COLORS = {
  cyan: /^(INTRO|INSTRUMENTAL|SOLO|PONTE|INTERL|FINAL|OUTRO|BRIDGE)/i,
  green: /^(ESTROFE|PR[ÉE]-?REFR|VERSO)/i,
  yellow: /^(REFR|CORO)/i,
};

const SONG_HEADER_REGEX =
  /^([A-ZÀ-Ú0-9][A-ZÀ-Ú0-9\s'’.,!?()\/&\-]{1,100}?)\s*[-–—]\s*([A-G](?:#|b)?m?)$/;

const CHORD_TOKEN_RE =
  /^[A-G](#|b)?(m|maj|min|dim|aug|sus|add|M)?\d*(\([^)]+\))?(\/[A-G](#|b)?)?$/;

function getSectionColor(label) {
  const upper = String(label || '').trim().toUpperCase();
  if (SECTION_COLORS.yellow.test(upper)) return 'yellow';
  if (SECTION_COLORS.green.test(upper)) return 'green';
  if (SECTION_COLORS.cyan.test(upper)) return 'cyan';
  return 'cyan';
}

function isBarLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return false;
  const pipeCount = (trimmed.match(/\|/g) || []).length;
  return pipeCount >= 2 && trimmed.startsWith('|');
}

function isBeatCountLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed) return false;
  return /^[1-8](?:\s+[1-8]){0,15}$/.test(trimmed);
}

function isTraditionalChordLine(line) {
  const trimmed = String(line || '').trim();
  if (!trimmed || /^\[.*\]$/.test(trimmed)) return false;
  const cleaned = trimmed.replace(/[|()[\].,:;•\-–—]+/g, ' ').trim();
  if (!cleaned) return false;
  const tokens = cleaned.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return false;
  let chordCount = 0;
  for (const token of tokens) {
    if (CHORD_TOKEN_RE.test(token)) chordCount += 1;
  }
  return chordCount > 0 && chordCount / tokens.length >= 0.7;
}

/**
 * Tokeniza o restante de uma linha de seção / deixa / banda em segmentos estilizados:
 * - bandCue:  (GUIT), (TECL), (+ BAT), etc. -> vermelho negrito
 * - quote:    "Sopra em mim..." ou “Sopra em mim...” -> verde oliva negrito
 * - plain:    texto normal
 */
function tokenizeAnnotationRemainder(text) {
  const segments = [];
  const pattern = /(\([^)]+\)|[“"][^”"]+[”"])/g;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'plain', text: text.slice(lastIndex, match.index) });
    }
    const token = match[0];
    if (token.startsWith('(')) {
      segments.push({ kind: 'bandCue', text: token });
    } else {
      segments.push({ kind: 'quote', text: token });
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    segments.push({ kind: 'plain', text: text.slice(lastIndex) });
  }

  return segments;
}

/**
 * Tokeniza uma linha de compasso (| ... |) em segmentos estilizados:
 * - repeat:  |: ou :| -> laranja negrito sublinhado
 * - pausa:   pausa / break / stop / tutti -> vermelho negrito sublinhado
 * - bar:     acordes, barras |, %, - -> preto negrito sublinhado
 */
function tokenizeBarLine(line) {
  const segments = [];
  const pattern = /(\|:|:\||\b(?:pausa|break|stop|para|tutti)\b)/gi;
  let lastIndex = 0;
  let match;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'bar', text: line.slice(lastIndex, match.index) });
    }
    const tok = match[0];
    if (tok === '|:' || tok === ':|') {
      segments.push({ kind: 'repeat', text: tok });
    } else {
      segments.push({ kind: 'pausa', text: tok });
    }
    lastIndex = match.index + tok.length;
  }

  if (lastIndex < line.length) {
    segments.push({ kind: 'bar', text: line.slice(lastIndex) });
  }

  return segments;
}

/**
 * Classifica uma linha única da cifra para renderização fiel (PDF e tela).
 */
function parseChartLine(rawLine) {
  const line = String(rawLine || '');
  const trimmed = line.trim();

  if (!trimmed) {
    return { kind: 'blank', raw: '' };
  }

  // 1. Linha de compasso com barras (ex: ||: Em | C | G | % :||)
  if (isBarLine(line)) {
    return {
      kind: 'barLine',
      raw: line,
      segments: tokenizeBarLine(line),
    };
  }

  // 2. Linha de contagem de tempos (ex: "       1 2" ou "                1 2 3 4")
  if (isBeatCountLine(line)) {
    return {
      kind: 'beatCount',
      raw: line,
    };
  }

  // 3. Linha de seção com marca-texto (ex: "ESTROFE (TECL) “Tudo é perda...”")
  const secMatch = SECTION_REGEX.exec(trimmed);
  if (secMatch) {
    const label = secMatch[1].toUpperCase().replace(/(\d)X\b/g, '$1x');
    const rest = trimmed.slice(secMatch[1].length);
    return {
      kind: 'sectionLine',
      label,
      color: getSectionColor(label),
      restSegments: rest ? tokenizeAnnotationRemainder(rest) : [],
      raw: line,
    };
  }

  // 4. Linha começando com indicação de banda ou deixa entre aspas (ex: '(+ BAT) “Tua presença...”' ou '“Eu viverei...”')
  if (/^(?:\([^)]+\)|[“"][^”"]+[”"])/.test(trimmed)) {
    return {
      kind: 'annotationLine',
      segments: tokenizeAnnotationRemainder(trimmed),
      raw: line,
    };
  }

  // 5. Marcador entre colchetes estilo tradicional (ex: [Intro], [Refrão])
  if (/^\[.+\]$/.test(trimmed)) {
    const inner = trimmed.slice(1, -1).trim();
    const color = getSectionColor(inner);
    return {
      kind: 'sectionLine',
      label: inner.toUpperCase(),
      color,
      restSegments: [],
      raw: line,
    };
  }

  // 6. Linha tradicional de acordes soltos (compatibilidade com cifras convencionais)
  if (isTraditionalChordLine(line)) {
    return {
      kind: 'chordLine',
      raw: line,
    };
  }

  return {
    kind: 'lyricLine',
    raw: line,
  };
}

/**
 * Detecta se o conteúdo usa o padrão de mapa de compassos CentrCifr.
 */
function isCentrCifrChart(content) {
  const lines = String(content || '').split(/\r?\n/);
  let barCount = 0;
  let sectionCount = 0;
  for (const l of lines) {
    if (isBarLine(l)) barCount += 1;
    if (SECTION_REGEX.test(l.trim())) sectionCount += 1;
  }
  return barCount >= 1 || sectionCount >= 2;
}

/**
 * Separa um texto de repertório contendo várias cifras em cifras individuais por nome e tom.
 * Reconhece cabeçalhos no padrão "NOME DA MÚSICA - TOM" (ex: "DESPERTA - G", "TUDO É PERDA - Db")
 * ou separadores manuais "---" / "===".
 */
function splitRepertoireText(rawText) {
  const lines = String(rawText || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const songs = [];
  let current = null;

  function pushCurrent() {
    if (!current) return;
    const body = current.lines.join('\n').trim();
    if (body || current.name) {
      songs.push({
        name: current.name,
        musical_key: current.musical_key,
        content: body,
      });
    }
    current = null;
  }

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const trimmed = raw.trim();

    // Ignora separadores puros
    if (/^[-=]{3,}$/.test(trimmed)) {
      continue;
    }

    // Detecta cabeçalho "NOME DA MÚSICA - TOM" (não confunde com linhas de compasso ou seções)
    if (
      trimmed &&
      !isBarLine(trimmed) &&
      !SECTION_REGEX.test(trimmed) &&
      !/^[“"(]/.test(trimmed)
    ) {
      const headerMatch = SONG_HEADER_REGEX.exec(trimmed);
      if (headerMatch) {
        const candidateName = headerMatch[1].trim();
        const candidateKey = headerMatch[2].trim();
        // Confirma que tem letras (não é só número) e não é uma seção como "PRÉ-REFRÃO"
        if (/[A-ZÀ-Ú]/i.test(candidateName) && !SECTION_REGEX.test(candidateName)) {
          pushCurrent();
          current = {
            name: candidateName,
            musical_key: candidateKey,
            lines: [],
          };
          continue;
        }
      }
    }

    if (!current) {
      if (!trimmed) continue;
      // Primeira linha sem tom explícito: trata como nome se parecer título em maiúsculas
      if (trimmed === trimmed.toUpperCase() && trimmed.length <= 80 && !SECTION_REGEX.test(trimmed) && !isBarLine(trimmed)) {
        current = {
          name: trimmed,
          musical_key: '',
          lines: [],
        };
        continue;
      }
      current = {
        name: 'Cifra 1',
        musical_key: '',
        lines: [raw],
      };
    } else {
      current.lines.push(raw);
    }
  }

  pushCurrent();
  return songs;
}

/**
 * Formata uma cifra em texto (.txt) pronta para exportação individual no padrão CentrCifr.
 */
function formatCifraAsTxt(cifra) {
  const header = cifra.musical_key
    ? `${String(cifra.name || '').toUpperCase()} - ${cifra.musical_key}`
    : String(cifra.name || '').toUpperCase();

  const metaLines = [];
  if (cifra.artist) metaLines.push(`Artista: ${cifra.artist}`);
  if (cifra.bpm) metaLines.push(`BPM: ${cifra.bpm}`);
  if (cifra.notes) metaLines.push(`Obs: ${cifra.notes}`);

  const parts = [header];
  if (metaLines.length > 0) parts.push(metaLines.join(' | '));
  parts.push('');
  parts.push(String(cifra.content || '').trim());
  parts.push('');

  return parts.join('\n');
}

module.exports = {
  SECTION_REGEX,
  SONG_HEADER_REGEX,
  getSectionColor,
  isBarLine,
  isBeatCountLine,
  isTraditionalChordLine,
  isCentrCifrChart,
  parseChartLine,
  splitRepertoireText,
  formatCifraAsTxt,
};
