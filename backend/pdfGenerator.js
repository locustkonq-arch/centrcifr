const fs = require('node:fs');
const path = require('node:path');
const { PDFDocument, StandardFonts, rgb, PageSizes } = require('pdf-lib');
const { parseChartLine, isCentrCifrChart } = require('./chartParser');

const LOGO_PNG_PATH = path.resolve(__dirname, '../frontend/logo.png');

const A4_WIDTH = PageSizes.A4[0];
const A4_HEIGHT = PageSizes.A4[1];
const MARGIN_X = 64;
const MARGIN_TOP = 46;
const MARGIN_BOTTOM = 44;

// Paleta oficial de impressão CentrCifr + Padrão de Mapa de Cifras
const COLORS = {
  ink: rgb(0.05, 0.05, 0.07),
  muted: rgb(0.36, 0.38, 0.42),
  chord: rgb(0.82, 0.08, 0.08),
  accent: rgb(0.86, 0.08, 0.08),
  rule: rgb(0.84, 0.85, 0.88),
  badgeBg: rgb(0.96, 0.96, 0.97),
  headerDark: rgb(0.05, 0.05, 0.07),
  white: rgb(1, 1, 1),
  sectionTag: rgb(0.06, 0.06, 0.08),

  // Cores exatas do padrão aprendido de cifras
  hlCyan: rgb(0.0, 0.96, 1.0),
  hlGreen: rgb(0.16, 0.95, 0.08),
  hlYellow: rgb(1.0, 0.96, 0.0),
  bandRed: rgb(0.85, 0.06, 0.06),
  lyricOlive: rgb(0.32, 0.49, 0.14),
  repeatOrange: rgb(0.92, 0.46, 0.0),
  beatBlue: rgb(0.0, 0.44, 0.76),
};

const WEEKDAYS_PT = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];

const MONTHS_PT = [
  'janeiro',
  'fevereiro',
  'março',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
];

/**
 * Converte texto UTF-8 para caracteres 100% compatíveis com fontes padrão WinAnsi do PDF.
 */
function sanitizeWinAnsi(input) {
  const normalized = String(input || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[\u266F]/g, '#')
    .replace(/[\u266D]/g, 'b')
    .replace(/[\u266E]/g, '')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2022/g, '|')
    .replace(/\u00A0/g, ' ');

  let out = '';
  for (let i = 0; i < normalized.length; i += 1) {
    const code = normalized.charCodeAt(i);
    if (code === 10 || (code >= 32 && code <= 126) || (code >= 160 && code <= 255)) {
      out += normalized[i];
    } else {
      out += ' ';
    }
  }
  return out;
}

function formatDateBr(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  if (!match) return String(isoDate || '');
  return `${match[3]}/${match[2]}/${match[1]}`;
}

function formatDateLongPt(isoDate) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || ''));
  if (!match) return String(isoDate || '');
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);
  const dateObj = new Date(Date.UTC(year, monthIdx, day, 12, 0, 0));
  const weekday = WEEKDAYS_PT[dateObj.getUTCDay()] || '';
  const month = MONTHS_PT[monthIdx] || '';
  return `${weekday}, ${day} de ${month} de ${year}`;
}

function truncateToWidth(text, font, fontSize, maxWidth) {
  const clean = sanitizeWinAnsi(text);
  if (font.widthOfTextAtSize(clean, fontSize) <= maxWidth) return clean;
  let result = clean;
  while (result.length > 3 && font.widthOfTextAtSize(`${result}...`, fontSize) > maxWidth) {
    result = result.slice(0, -1);
  }
  return `${result}...`;
}

function wrapPlainText(text, font, fontSize, maxWidth) {
  const clean = sanitizeWinAnsi(text);
  const paragraphs = clean.split('\n');
  const lines = [];

  for (const para of paragraphs) {
    if (!para.trim()) {
      lines.push('');
      continue;
    }
    const words = para.split(/\s+/);
    let current = '';
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Valida se um buffer é um PDF legível e retorna a quantidade de páginas.
 */
async function inspectPdfBuffer(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5) {
    return { valid: false, error: 'Arquivo vazio ou inválido.' };
  }

  const header = buffer.subarray(0, 5).toString('ascii');
  if (header !== '%PDF-') {
    return { valid: false, error: 'O arquivo enviado não é um PDF válido.' };
  }

  try {
    const doc = await PDFDocument.load(buffer, { ignoreEncryption: false });
    const pageCount = doc.getPageCount();
    if (pageCount < 1) {
      return { valid: false, error: 'O PDF enviado não contém páginas.' };
    }
    return { valid: true, pageCount };
  } catch (_err) {
    return {
      valid: false,
      error: 'Não foi possível ler este PDF (verifique se não está corrompido ou protegido por senha).',
    };
  }
}

/**
 * Recorta um PDF multipágina em PDFs individuais segundo os intervalos informados.
 * @param {Buffer} sourceBuffer
 * @param {Array<{ name: string, startPage: number, endPage: number }>} ranges
 */
async function splitPdfByRanges(sourceBuffer, ranges) {
  const sourceDoc = await PDFDocument.load(sourceBuffer, { ignoreEncryption: true });
  const totalPages = sourceDoc.getPageCount();
  const outputs = [];

  for (const range of ranges) {
    const start = Number(range.startPage);
    const end = Number(range.endPage);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > totalPages || start > end) {
      throw new Error(
        `Intervalo de páginas inválido (${range.startPage}–${range.endPage}) para "${range.name}". O PDF possui ${totalPages} páginas.`
      );
    }

    const outDoc = await PDFDocument.create();
    const pageIndices = [];
    for (let p = start - 1; p <= end - 1; p += 1) {
      pageIndices.push(p);
    }
    const copied = await outDoc.copyPages(sourceDoc, pageIndices);
    for (const page of copied) {
      outDoc.addPage(page);
    }
    outDoc.setTitle(sanitizeWinAnsi(range.name));
    outDoc.setCreator('CentrCifr');

    const bytes = await outDoc.save();
    outputs.push({
      ...range,
      pageCount: pageIndices.length,
      buffer: Buffer.from(bytes),
    });
  }

  return outputs;
}

function getHighlightRgb(colorKey) {
  if (colorKey === 'green') return COLORS.hlGreen;
  if (colorKey === 'yellow') return COLORS.hlYellow;
  return COLORS.hlCyan;
}

/**
 * Renderiza uma cifra no Padrão CentrCifr (Mapa de Compassos) com marca-texto nas seções,
 * deixas em verde oliva, indicações de banda em vermelho, compassos sublinhados com ritornelo
 * em laranja e contagens de tempo em azul.
 */
async function renderChartCifraToPdfDoc(cifra, trackIndex, playDate) {
  const doc = await PDFDocument.create();
  const fontSans = await doc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await doc.embedFont(StandardFonts.CourierBold);

  const usableWidth = A4_WIDTH - MARGIN_X * 2;
  const rawLines = sanitizeWinAnsi(cifra.content || '').split('\n');
  const parsedLines = rawLines.map((l) => parseChartLine(l));

  const bodySize = 11.2;
  const lineGap = 16.0;
  const dateBr = formatDateBr(playDate);
  const trackLabel = String(trackIndex).padStart(2, '0');

  const songHeading = cifra.musical_key
    ? `${String(cifra.name || '').toUpperCase()} - ${cifra.musical_key}`
    : String(cifra.name || '').toUpperCase();

  function addPage(isContinuation) {
    const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    let cursorY = A4_HEIGHT - 38;

    if (!isContinuation) {
      // Cabeçalho centralizado no padrão exato: "DESPERTA - G"
      const safeHeading = truncateToWidth(songHeading, fontSansBold, 13.5, usableWidth);
      const headingW = fontSansBold.widthOfTextAtSize(safeHeading, 13.5);
      page.drawText(safeHeading, {
        x: (A4_WIDTH - headingW) / 2,
        y: cursorY - 6,
        size: 13.5,
        font: fontSansBold,
        color: COLORS.ink,
      });
      cursorY -= 20;

      // Metadados discretos centralizados se existirem (artista / BPM / obs)
      const metaParts = [];
      if (cifra.artist) metaParts.push(cifra.artist);
      if (cifra.bpm) metaParts.push(`${cifra.bpm} BPM`);
      if (cifra.notes) metaParts.push(cifra.notes);
      if (metaParts.length > 0) {
        const metaStr = truncateToWidth(metaParts.join('  •  '), fontSans, 8.8, usableWidth);
        const metaW = fontSans.widthOfTextAtSize(metaStr, 8.8);
        page.drawText(metaStr, {
          x: (A4_WIDTH - metaW) / 2,
          y: cursorY,
          size: 8.8,
          font: fontSans,
          color: COLORS.muted,
        });
        cursorY -= 14;
      }

      cursorY -= 8;
    } else {
      const cont = truncateToWidth(`${songHeading} (cont.)`, fontSansBold, 10, usableWidth);
      const contW = fontSansBold.widthOfTextAtSize(cont, 10);
      page.drawText(cont, {
        x: (A4_WIDTH - contW) / 2,
        y: cursorY - 4,
        size: 10,
        font: fontSansBold,
        color: COLORS.muted,
      });
      cursorY -= 22;
    }

    // Rodapé discreto
    const footerLeft = truncateToWidth(`${trackLabel}. ${cifra.name}`, fontSans, 7.8, usableWidth - 110);
    page.drawText(footerLeft, {
      x: MARGIN_X,
      y: MARGIN_BOTTOM - 22,
      size: 7.8,
      font: fontSans,
      color: COLORS.muted,
    });
    const footerRight = sanitizeWinAnsi(`CentrCifr • ${dateBr}`);
    const frW = fontSans.widthOfTextAtSize(footerRight, 7.8);
    page.drawText(footerRight, {
      x: A4_WIDTH - MARGIN_X - frW,
      y: MARGIN_BOTTOM - 22,
      size: 7.8,
      font: fontSans,
      color: COLORS.muted,
    });

    return { page, cursorY };
  }

  function drawAnnotationSegments(page, startX, y, segments, fontSize) {
    let x = startX;
    for (const seg of segments) {
      const txt = sanitizeWinAnsi(seg.text);
      if (!txt) continue;
      let color = COLORS.ink;
      let font = fontSansBold;
      if (seg.kind === 'bandCue') {
        color = COLORS.bandRed;
      } else if (seg.kind === 'quote') {
        color = COLORS.lyricOlive;
      } else {
        font = fontSans;
      }
      const maxRemaining = Math.max(20, A4_WIDTH - MARGIN_X - x);
      const safe = truncateToWidth(txt, font, fontSize, maxRemaining);
      page.drawText(safe, { x, y, size: fontSize, font, color });
      x += font.widthOfTextAtSize(safe, fontSize);
    }
  }

  let { page, cursorY } = addPage(false);
  let lastBarRaw = '';

  for (let i = 0; i < parsedLines.length; i += 1) {
    const item = parsedLines[i];

    if (item.kind === 'blank') {
      cursorY -= 8.5;
      lastBarRaw = '';
      continue;
    }

    if (cursorY < MARGIN_BOTTOM + 14) {
      ({ page, cursorY } = addPage(true));
      lastBarRaw = '';
    }

    if (item.kind === 'sectionLine') {
      const labelTxt = sanitizeWinAnsi(item.label);
      const labelW = fontSansBold.widthOfTextAtSize(labelTxt, bodySize);
      const padX = 2.5;
      const boxH = bodySize + 4.5;

      // Marca-texto colorido exato (Ciano / Verde / Amarelo)
      page.drawRectangle({
        x: MARGIN_X - padX,
        y: cursorY - 3,
        width: labelW + padX * 2,
        height: boxH,
        color: getHighlightRgb(item.color),
      });

      page.drawText(labelTxt, {
        x: MARGIN_X,
        y: cursorY,
        size: bodySize,
        font: fontSansBold,
        color: COLORS.ink,
      });

      if (item.restSegments && item.restSegments.length > 0) {
        drawAnnotationSegments(page, MARGIN_X + labelW + 4, cursorY, item.restSegments, bodySize);
      }

      cursorY -= lineGap;
      lastBarRaw = '';
      continue;
    }

    if (item.kind === 'annotationLine') {
      drawAnnotationSegments(page, MARGIN_X, cursorY, item.segments, bodySize);
      cursorY -= lineGap;
      lastBarRaw = '';
      continue;
    }

    if (item.kind === 'barLine') {
      // Ajusta o tamanho se a linha de compassos for muito extensa
      const fullBarText = sanitizeWinAnsi(item.raw.trim());
      let barSize = bodySize;
      const fullW = fontSansBold.widthOfTextAtSize(fullBarText, barSize);
      if (fullW > usableWidth) {
        barSize = Math.max(8.5, (usableWidth / fullW) * barSize);
      }

      let x = MARGIN_X;
      const trimmedSegs = item.segments;
      for (const seg of trimmedSegs) {
        const txt = sanitizeWinAnsi(seg.text);
        if (!txt) continue;
        let color = COLORS.ink;
        let underlineColor = COLORS.ink;
        if (seg.kind === 'repeat') {
          color = COLORS.repeatOrange;
          underlineColor = COLORS.ink;
        } else if (seg.kind === 'pausa') {
          color = COLORS.bandRed;
          underlineColor = COLORS.bandRed;
        }

        const segW = fontSansBold.widthOfTextAtSize(txt, barSize);
        page.drawText(txt, {
          x,
          y: cursorY,
          size: barSize,
          font: fontSansBold,
          color,
        });

        // Sublinhado contínuo característico dos compassos
        page.drawLine({
          start: { x, y: cursorY - 2.2 },
          end: { x: x + segW, y: cursorY - 2.2 },
          thickness: 1.05,
          color: underlineColor,
        });

        x += segW;
      }

      lastBarRaw = item.raw;
      // Se a próxima linha for contagem de tempos (1 2 / 1 2 3 4), aproxima verticalmente
      const nextItem = parsedLines[i + 1];
      cursorY -= nextItem && nextItem.kind === 'beatCount' ? 12.5 : lineGap;
      continue;
    }

    if (item.kind === 'beatCount') {
      const leadMatch = /^(\s*)/.exec(item.raw);
      const leadSpaces = leadMatch ? leadMatch[1].length : 0;
      let startX = MARGIN_X;

      // Alinha a contagem exatamente sob a coluna correspondente na linha de compasso acima
      if (lastBarRaw && leadSpaces > 0) {
        const prefix = sanitizeWinAnsi(lastBarRaw.slice(0, Math.min(leadSpaces, lastBarRaw.length)));
        startX = MARGIN_X + fontSansBold.widthOfTextAtSize(prefix, bodySize);
      } else if (leadSpaces > 0) {
        startX = MARGIN_X + leadSpaces * 5.5;
      }

      const beatText = sanitizeWinAnsi(item.raw.trim());
      page.drawText(beatText, {
        x: Math.min(startX, A4_WIDTH - MARGIN_X - 40),
        y: cursorY,
        size: 8.8,
        font: fontSansBold,
        color: COLORS.beatBlue,
      });

      cursorY -= 13;
      lastBarRaw = '';
      continue;
    }

    // Fallback para linhas convencionais (cifra tradicional com acordes sobre letra)
    const isChord = item.kind === 'chordLine';
    const font = isChord ? fontMonoBold : fontMono;
    const color = isChord ? COLORS.chord : COLORS.ink;
    const printable = truncateToWidth(item.raw, font, 10, usableWidth);
    page.drawText(printable, {
      x: MARGIN_X,
      y: cursorY,
      size: 10,
      font,
      color,
    });
    cursorY -= 14.5;
    lastBarRaw = '';
  }

  return doc;
}

/**
 * Renderiza uma cifra em texto tradicional (acordes em cima da letra) preservando alinhamento monoespaçado.
 */
async function renderTraditionalTextCifraToPdfDoc(cifra, trackIndex, playDate) {
  const doc = await PDFDocument.create();
  const fontSans = await doc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontMono = await doc.embedFont(StandardFonts.Courier);
  const fontMonoBold = await doc.embedFont(StandardFonts.CourierBold);

  const marginX = 44;
  const usableWidth = A4_WIDTH - marginX * 2;
  const rawLines = sanitizeWinAnsi(cifra.content || '').split('\n');
  const maxLineChars = rawLines.reduce((acc, l) => Math.max(acc, l.length), 0);

  let monoSize = 10.5;
  if (maxLineChars > 92) monoSize = 8.2;
  else if (maxLineChars > 82) monoSize = 9.0;
  else if (maxLineChars > 74) monoSize = 9.8;
  const lineHeight = monoSize * 1.42;

  const dateBr = formatDateBr(playDate);
  const trackLabel = String(trackIndex).padStart(2, '0');

  function addPageWithHeader(isContinuation) {
    const page = doc.addPage([A4_WIDTH, A4_HEIGHT]);
    let cursorY = A4_HEIGHT - MARGIN_TOP;

    if (!isContinuation) {
      const badgeW = 28;
      const badgeH = 22;
      page.drawRectangle({
        x: marginX,
        y: cursorY - badgeH + 4,
        width: badgeW,
        height: badgeH,
        color: COLORS.headerDark,
      });
      const numW = fontSansBold.widthOfTextAtSize(trackLabel, 11);
      page.drawText(trackLabel, {
        x: marginX + (badgeW - numW) / 2,
        y: cursorY - 12,
        size: 11,
        font: fontSansBold,
        color: COLORS.white,
      });

      const titleMaxW = usableWidth - badgeW - 10;
      const safeTitle = truncateToWidth(cifra.name, fontSansBold, 16, titleMaxW);
      page.drawText(safeTitle, {
        x: marginX + badgeW + 10,
        y: cursorY - 13,
        size: 16,
        font: fontSansBold,
        color: COLORS.ink,
      });
      cursorY -= 26;

      const metaParts = [];
      if (cifra.artist) metaParts.push(cifra.artist);
      if (cifra.musical_key) metaParts.push(`Tom: ${cifra.musical_key}`);
      if (cifra.bpm) metaParts.push(`${cifra.bpm} BPM`);

      if (metaParts.length > 0) {
        page.drawText(truncateToWidth(metaParts.join('   |   '), fontSansBold, 10, usableWidth), {
          x: marginX,
          y: cursorY,
          size: 10,
          font: fontSansBold,
          color: COLORS.chord,
        });
        cursorY -= 14;
      }

      if (cifra.notes) {
        page.drawText(truncateToWidth(`Obs: ${cifra.notes}`, fontSans, 9, usableWidth), {
          x: marginX,
          y: cursorY,
          size: 9,
          font: fontSans,
          color: COLORS.muted,
        });
        cursorY -= 13;
      }

      page.drawLine({
        start: { x: marginX, y: cursorY },
        end: { x: A4_WIDTH - marginX, y: cursorY },
        thickness: 1.2,
        color: COLORS.accent,
      });
      cursorY -= 18;
    } else {
      const contTitle = `${trackLabel}. ${cifra.name} (continuação)${cifra.musical_key ? ` — Tom: ${cifra.musical_key}` : ''}`;
      page.drawText(truncateToWidth(contTitle, fontSansBold, 10.5, usableWidth), {
        x: marginX,
        y: cursorY - 8,
        size: 10.5,
        font: fontSansBold,
        color: COLORS.muted,
      });
      cursorY -= 16;
      page.drawLine({
        start: { x: marginX, y: cursorY },
        end: { x: A4_WIDTH - marginX, y: cursorY },
        thickness: 0.75,
        color: COLORS.rule,
      });
      cursorY -= 18;
    }

    page.drawLine({
      start: { x: marginX, y: MARGIN_BOTTOM - 8 },
      end: { x: A4_WIDTH - marginX, y: MARGIN_BOTTOM - 8 },
      thickness: 0.5,
      color: COLORS.rule,
    });
    page.drawText(truncateToWidth(`${trackLabel}. ${cifra.name}`, fontSans, 8, usableWidth - 110), {
      x: marginX,
      y: MARGIN_BOTTOM - 20,
      size: 8,
      font: fontSans,
      color: COLORS.muted,
    });
    const footerRight = sanitizeWinAnsi(`CentrCifr • ${dateBr}`);
    const frWidth = fontSans.widthOfTextAtSize(footerRight, 8);
    page.drawText(footerRight, {
      x: A4_WIDTH - marginX - frWidth,
      y: MARGIN_BOTTOM - 20,
      size: 8,
      font: fontSans,
      color: COLORS.muted,
    });

    return { page, cursorY };
  }

  let { page, cursorY } = addPageWithHeader(false);

  for (const line of rawLines) {
    if (cursorY < MARGIN_BOTTOM + 8) {
      ({ page, cursorY } = addPageWithHeader(true));
    }

    if (line.trim().length === 0) {
      cursorY -= lineHeight * 0.65;
      continue;
    }

    const parsed = parseChartLine(line);
    let font = fontMono;
    let color = COLORS.ink;
    if (parsed.kind === 'sectionLine') {
      font = fontSansBold;
      color = COLORS.sectionTag;
    } else if (parsed.kind === 'chordLine') {
      font = fontMonoBold;
      color = COLORS.chord;
    }

    page.drawText(truncateToWidth(line, font, monoSize, usableWidth), {
      x: marginX,
      y: cursorY,
      size: monoSize,
      font,
      color,
    });
    cursorY -= lineHeight;
  }

  return doc;
}

/**
 * Escolhe automaticamente o renderizador ideal: Padrão CentrCifr (compassos/marca-texto)
 * ou cifra tradicional (acordes sobre letra).
 */
async function renderTextCifraToPdfDoc(cifra, trackIndex, playDate) {
  if (isCentrCifrChart(cifra.content)) {
    return renderChartCifraToPdfDoc(cifra, trackIndex, playDate);
  }
  return renderTraditionalTextCifraToPdfDoc(cifra, trackIndex, playDate);
}

/**
 * Desenha a página de Capa / Índice do Repertório com a ordem das músicas e número exato da página.
 */
async function appendCoverPages(finalDoc, { playDate, eventTitle, notes, entries, totalPages }) {
  const fontSans = await finalDoc.embedFont(StandardFonts.Helvetica);
  const fontSansBold = await finalDoc.embedFont(StandardFonts.HelveticaBold);
  const marginX = 44;
  const usableWidth = A4_WIDTH - marginX * 2;

  const dateBr = formatDateBr(playDate);
  const dateLong = formatDateLongPt(playDate);

  let page = finalDoc.addPage([A4_WIDTH, A4_HEIGHT]);
  let cursorY = A4_HEIGHT - MARGIN_TOP;

  // Faixa superior estilizada CentrCifr (Preto + Vermelho + Branco)
  page.drawRectangle({
    x: marginX,
    y: cursorY - 76,
    width: usableWidth,
    height: 80,
    color: COLORS.headerDark,
  });
  page.drawRectangle({
    x: marginX,
    y: cursorY - 76,
    width: 6,
    height: 80,
    color: COLORS.accent,
  });

  let textOffsetX = marginX + 20;
  try {
    if (fs.existsSync(LOGO_PNG_PATH)) {
      const logoImg = await finalDoc.embedPng(fs.readFileSync(LOGO_PNG_PATH));
      page.drawImage(logoImg, {
        x: marginX + 18,
        y: cursorY - 58,
        width: 44,
        height: 44,
      });
      textOffsetX = marginX + 74;
    }
  } catch (_err) {
    // Segue sem logo caso o arquivo não esteja disponível
  }

  page.drawText(sanitizeWinAnsi('CENTRCIFR  •  REPERTÓRIO MUSICAL'), {
    x: textOffsetX,
    y: cursorY - 22,
    size: 9.5,
    font: fontSansBold,
    color: COLORS.accent,
  });

  const mainHeading = eventTitle ? `${eventTitle}` : `Repertório — ${dateBr}`;
  page.drawText(truncateToWidth(mainHeading, fontSansBold, 20, usableWidth - (textOffsetX - marginX) - 18), {
    x: textOffsetX,
    y: cursorY - 46,
    size: 20,
    font: fontSansBold,
    color: COLORS.white,
  });

  page.drawText(truncateToWidth(`${dateLong}  (${dateBr})`, fontSans, 10.5, usableWidth - (textOffsetX - marginX) - 18), {
    x: textOffsetX,
    y: cursorY - 64,
    size: 10.5,
    font: fontSans,
    color: rgb(0.84, 0.85, 0.88),
  });

  cursorY -= 98;

  const summaryText = sanitizeWinAnsi(
    `${entries.length} ${entries.length === 1 ? 'música' : 'músicas'}   •   ${totalPages} ${totalPages === 1 ? 'página no total' : 'páginas no total'}`
  );
  page.drawText(summaryText, {
    x: marginX,
    y: cursorY,
    size: 10,
    font: fontSansBold,
    color: COLORS.muted,
  });
  cursorY -= 18;

  if (notes && notes.trim()) {
    const noteLines = wrapPlainText(`Observações: ${notes.trim()}`, fontSans, 9.5, usableWidth - 16);
    const boxHeight = noteLines.length * 14 + 14;
    page.drawRectangle({
      x: marginX,
      y: cursorY - boxHeight + 10,
      width: usableWidth,
      height: boxHeight,
      color: COLORS.badgeBg,
    });
    let noteY = cursorY - 2;
    for (const nl of noteLines) {
      page.drawText(nl, {
        x: marginX + 10,
        y: noteY,
        size: 9.5,
        font: fontSans,
        color: COLORS.ink,
      });
      noteY -= 14;
    }
    cursorY -= boxHeight + 14;
  } else {
    cursorY -= 8;
  }

  function drawTableHeader(targetPage, y) {
    targetPage.drawText('#', { x: marginX + 4, y, size: 9, font: fontSansBold, color: COLORS.muted });
    targetPage.drawText(sanitizeWinAnsi('MÚSICA / ARTISTA'), { x: marginX + 30, y, size: 9, font: fontSansBold, color: COLORS.muted });
    targetPage.drawText('TOM', { x: A4_WIDTH - marginX - 122, y, size: 9, font: fontSansBold, color: COLORS.muted });
    targetPage.drawText('TIPO', { x: A4_WIDTH - marginX - 78, y, size: 9, font: fontSansBold, color: COLORS.muted });
    targetPage.drawText(sanitizeWinAnsi('PÁG.'), { x: A4_WIDTH - marginX - 32, y, size: 9, font: fontSansBold, color: COLORS.muted });
    targetPage.drawLine({
      start: { x: marginX, y: y - 6 },
      end: { x: A4_WIDTH - marginX, y: y - 6 },
      thickness: 1,
      color: COLORS.headerDark,
    });
    return y - 22;
  }

  cursorY = drawTableHeader(page, cursorY);

  for (let i = 0; i < entries.length; i += 1) {
    const item = entries[i];
    if (cursorY < MARGIN_BOTTOM + 24) {
      page = finalDoc.addPage([A4_WIDTH, A4_HEIGHT]);
      cursorY = A4_HEIGHT - MARGIN_TOP;
      cursorY = drawTableHeader(page, cursorY);
    }

    const rowIndex = String(i + 1).padStart(2, '0');
    const hasArtist = Boolean(item.cifra.artist);
    const titleMaxW = usableWidth - 165;

    page.drawText(rowIndex, {
      x: marginX + 4,
      y: cursorY,
      size: 10.5,
      font: fontSansBold,
      color: COLORS.accent,
    });

    page.drawText(truncateToWidth(item.cifra.name, fontSansBold, 11, titleMaxW), {
      x: marginX + 30,
      y: cursorY,
      size: 11,
      font: fontSansBold,
      color: COLORS.ink,
    });

    page.drawText(sanitizeWinAnsi(item.cifra.musical_key || '—'), {
      x: A4_WIDTH - marginX - 122,
      y: cursorY,
      size: 10,
      font: fontSansBold,
      color: COLORS.chord,
    });

    page.drawText(item.cifra.type === 'pdf' ? 'PDF' : 'Texto', {
      x: A4_WIDTH - marginX - 78,
      y: cursorY,
      size: 9,
      font: fontSans,
      color: COLORS.muted,
    });

    page.drawText(String(item.startPage), {
      x: A4_WIDTH - marginX - 30,
      y: cursorY,
      size: 10,
      font: fontSansBold,
      color: COLORS.ink,
    });

    if (hasArtist) {
      cursorY -= 13;
      page.drawText(truncateToWidth(item.cifra.artist, fontSans, 8.8, titleMaxW), {
        x: marginX + 30,
        y: cursorY,
        size: 8.8,
        font: fontSans,
        color: COLORS.muted,
      });
    }

    cursorY -= 10;
    page.drawLine({
      start: { x: marginX, y: cursorY },
      end: { x: A4_WIDTH - marginX, y: cursorY },
      thickness: 0.5,
      color: COLORS.rule,
    });
    cursorY -= 16;
  }

  page.drawText(sanitizeWinAnsi('Gerado por CentrCifr — Organização de Cifras & Repertórios'), {
    x: marginX,
    y: MARGIN_BOTTOM - 16,
    size: 8,
    font: fontSans,
    color: COLORS.muted,
  });
}

/**
 * Gera um PDF único combinando todas as cifras solicitadas na ordem exata do repertório.
 */
async function generateRepertorioPdf({ playDate, eventTitle = '', notes = '', includeCover = true, cifras = [] }) {
  if (!Array.isArray(cifras) || cifras.length === 0) {
    throw new Error('Nenhuma cifra selecionada para o repertório.');
  }

  const renderedEntries = [];
  for (let i = 0; i < cifras.length; i += 1) {
    const cifra = cifras[i];
    let sourceDoc;

    if (cifra.type === 'pdf') {
      if (!cifra.pdf_data) {
        throw new Error(`A cifra em PDF "${cifra.name}" está sem arquivo armazenado.`);
      }
      sourceDoc = await PDFDocument.load(cifra.pdf_data, { ignoreEncryption: true });
    } else {
      sourceDoc = await renderTextCifraToPdfDoc(cifra, i + 1, playDate);
    }

    renderedEntries.push({
      cifra,
      doc: sourceDoc,
      pageCount: sourceDoc.getPageCount(),
      startPage: 1,
    });
  }

  const finalDoc = await PDFDocument.create();
  const dateBr = formatDateBr(playDate);
  finalDoc.setTitle(sanitizeWinAnsi(eventTitle ? `Repertório ${dateBr} - ${eventTitle}` : `Repertório ${dateBr}`));
  finalDoc.setSubject(sanitizeWinAnsi(`Repertório musical para ${dateBr}`));
  finalDoc.setCreator('CentrCifr');

  const coverPageCount = includeCover ? Math.max(1, Math.ceil(renderedEntries.length / 19)) : 0;
  let runningPage = coverPageCount + 1;
  for (const entry of renderedEntries) {
    entry.startPage = runningPage;
    runningPage += entry.pageCount;
  }
  const totalPages = runningPage - 1;

  if (includeCover) {
    await appendCoverPages(finalDoc, {
      playDate,
      eventTitle,
      notes,
      entries: renderedEntries,
      totalPages,
    });
  }

  for (const entry of renderedEntries) {
    const indices = entry.doc.getPageIndices();
    const copiedPages = await finalDoc.copyPages(entry.doc, indices);
    for (const p of copiedPages) {
      finalDoc.addPage(p);
    }
  }

  const bytes = await finalDoc.save();
  return Buffer.from(bytes);
}

/**
 * Gera um PDF individual para visualização/download de uma única cifra em texto ou PDF.
 */
async function generateSingleCifraPdf(cifra) {
  if (cifra.type === 'pdf' && cifra.pdf_data) {
    return Buffer.from(cifra.pdf_data);
  }
  const today = new Date().toISOString().slice(0, 10);
  const doc = await renderTextCifraToPdfDoc(cifra, 1, today);
  doc.setTitle(sanitizeWinAnsi(cifra.musical_key ? `${cifra.name} - ${cifra.musical_key}` : cifra.name));
  doc.setCreator('CentrCifr');
  return Buffer.from(await doc.save());
}

module.exports = {
  sanitizeWinAnsi,
  formatDateBr,
  inspectPdfBuffer,
  splitPdfByRanges,
  generateRepertorioPdf,
  generateSingleCifraPdf,
};
