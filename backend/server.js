require('dotenv').config();

const path = require('node:path');
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');

const db = require('./database');
const auth = require('./auth');
const { splitRepertoireText, formatCifraAsTxt } = require('./chartParser');
const { createZipBuffer } = require('./zipBuilder');
const {
  inspectPdfBuffer,
  splitPdfByRanges,
  generateRepertorioPdf,
  generateSingleCifraPdf,
} = require('./pdfGenerator');

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const MAX_PDF_MB = Math.min(Math.max(Number(process.env.MAX_PDF_MB) || 10, 1), 25);
const MAX_PDF_BYTES = MAX_PDF_MB * 1024 * 1024;

// Suporte correto a proxies HTTPS (Render, Railway, Cloudflare, etc.)
app.set('trust proxy', 1);

// Segurança de cabeçalhos HTTP (CSP restrito a 'self' e Google Fonts)
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com', 'https://api.fontshare.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'https://cdn.fontshare.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: null,
      },
    },
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

// CORS restrito às origens configuradas em ALLOWED_ORIGIN (+ mesma origem em produção)
const allowedOrigins = (
  process.env.ALLOWED_ORIGIN ||
  `http://localhost:${PORT},http://127.0.0.1:${PORT},http://localhost:5500,http://127.0.0.1:5500`
)
  .split(',')
  .map((item) => item.trim().replace(/\/+$/, ''))
  .filter(Boolean);

if (process.env.RENDER_EXTERNAL_URL) {
  allowedOrigins.push(process.env.RENDER_EXTERNAL_URL.trim().replace(/\/+$/, ''));
}
if (process.env.RAILWAY_PUBLIC_DOMAIN) {
  allowedOrigins.push(`https://${process.env.RAILWAY_PUBLIC_DOMAIN.trim()}`);
}

app.use(
  cors((req, callback) => {
    const origin = req.headers.origin;
    const baseOpts = { exposedHeaders: ['Content-Disposition', 'X-Repertorio-Id'] };

    if (!origin) return callback(null, { ...baseOpts, origin: true });

    const cleanOrigin = origin.replace(/\/+$/, '');
    const sameOrigin = `${req.protocol}://${req.get('host')}`;
    if (cleanOrigin === sameOrigin || allowedOrigins.includes(cleanOrigin)) {
      return callback(null, { ...baseOpts, origin: true });
    }
    return callback(new Error('Origem não autorizada pelo CORS.'));
  })
);

// Limite estrito de payload JSON (conforme padrão de segurança)
app.use(express.json({ limit: '10kb' }));

// Rate limiter para rotas de escrita e geração de PDF
const writeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Muitas requisições em sequência. Aguarde alguns minutos e tente novamente.',
  },
});

// Rate limiter rigoroso para tentativas de login / setup (proteção contra força bruta)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 12,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: {
    error: 'Muitas tentativas de acesso. Aguarde 15 minutos e tente novamente.',
  },
});

// Middleware de autenticação obrigatória por Bearer Token assinado (HMAC-SHA256 + timingSafeEqual)
async function requireAuth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const match = /^Bearer\s+(.+)$/i.exec(header.trim());
    if (!match) {
      return res.status(401).json({ error: 'Autenticação necessária para acessar o CentrCifr.' });
    }

    const session = auth.verifySessionToken(match[1]);
    if (!session) {
      return res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
    }

    const dbUser = await db.getUserById(session.id);
    if (!dbUser) {
      return res.status(401).json({ error: 'Usuário não encontrado. Faça login novamente.' });
    }

    req.user = dbUser;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Apenas administradores podem realizar esta ação.' });
  }
  return next();
}

function isValidUsername(value) {
  return typeof value === 'string' && /^[a-z0-9._-]{3,32}$/.test(value.trim().toLowerCase());
}

// Upload em memória com limites estritos para PDFs individuais e textos grandes
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_PDF_BYTES,
    files: 1,
    fields: 20,
    fieldSize: 256 * 1024,
  },
  fileFilter(_req, file, cb) {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    const isTxtMime = file.mimetype === 'text/plain';
    if (!isPdfMime && ext !== '.pdf' && !isTxtMime && ext !== '.txt') {
      return cb(new Error('Apenas arquivos PDF (.pdf) ou TXT (.txt) são aceitos.'));
    }
    return cb(null, true);
  },
});

// Utilitários de validação
function parsePositiveInt(value) {
  const num = Number(value);
  return Number.isInteger(num) && num > 0 ? num : null;
}

function isValidIsoDate(value) {
  if (typeof value !== 'string') return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const dateObj = new Date(Date.UTC(year, month - 1, day));
  return (
    dateObj.getUTCFullYear() === year &&
    dateObj.getUTCMonth() === month - 1 &&
    dateObj.getUTCDate() === day
  );
}

function slugifyFilename(name) {
  return (
    String(name || 'cifra')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'cifra'
  );
}

function validateCifraFields(body, { isUpdate = false, existingType = null } = {}) {
  const name = typeof body.name === 'string' ? body.name.trim().replace(/\s+/g, ' ') : '';
  if (name.length < 1 || name.length > 120) {
    return { error: 'Informe o nome da música (entre 1 e 120 caracteres).' };
  }

  const artist = typeof body.artist === 'string' ? body.artist.trim().replace(/\s+/g, ' ') : '';
  if (artist.length > 100) {
    return { error: 'O campo Artista/Ministério deve ter no máximo 100 caracteres.' };
  }

  const musical_key = typeof body.musical_key === 'string' ? body.musical_key.trim() : '';
  if (!db.ALLOWED_KEYS.has(musical_key)) {
    return { error: 'Tom musical inválido.' };
  }

  let bpm = null;
  if (body.bpm !== undefined && body.bpm !== null && String(body.bpm).trim() !== '') {
    const parsedBpm = Number(body.bpm);
    if (!Number.isInteger(parsedBpm) || parsedBpm < 30 || parsedBpm > 300) {
      return { error: 'O andamento (BPM) deve ser um número inteiro entre 30 e 300.' };
    }
    bpm = parsedBpm;
  }

  const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
  if (notes.length > 300) {
    return { error: 'As observações devem ter no máximo 300 caracteres.' };
  }

  const rawType = typeof body.type === 'string' ? body.type.trim().toLowerCase() : existingType || 'text';
  if (rawType !== 'text' && rawType !== 'pdf') {
    return { error: 'Tipo de cifra inválido. Escolha "text" ou "pdf".' };
  }

  const content = typeof body.content === 'string' ? body.content.replace(/\r\n/g, '\n') : '';
  if (rawType === 'text') {
    if (content.trim().length < 1) {
      return { error: 'Cole ou digite o conteúdo da cifra em texto.' };
    }
    if (content.length > 60000) {
      return { error: 'O conteúdo da cifra excede o limite de 60.000 caracteres.' };
    }
  }

  // Estima páginas de texto com base na quantidade de linhas
  const estimatedTextPages =
    rawType === 'text' ? Math.max(1, Math.ceil(content.split('\n').length / 44)) : 1;

  return {
    data: {
      name,
      artist,
      musical_key,
      bpm,
      notes,
      type: rawType,
      content: rawType === 'text' ? content : '',
      page_count: estimatedTextPages,
    },
    isUpdate,
  };
}

// Middleware condicional para aceitar tanto multipart/form-data quanto JSON
function handleCifraUpload(req, res, next) {
  const contentType = req.headers['content-type'] || '';
  if (contentType.includes('multipart/form-data')) {
    return upload.single('pdf_file')(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
          return res.status(413).json({
            error: `O arquivo PDF excede o limite máximo de ${MAX_PDF_MB} MB.`,
          });
        }
        return res.status(400).json({ error: err.message || 'Erro ao processar arquivo enviado.' });
      }
      return next();
    });
  }
  return next();
}

// ============================================================================
// ROTAS PÚBLICAS (SAÚDE E AUTENTICAÇÃO)
// ============================================================================

app.get('/api/health', async (_req, res, next) => {
  try {
    await db.initDb();
    return res.json({
      ok: true,
      service: 'CentrCifr API',
      database: db.isPostgres ? 'postgresql' : 'sqlite',
      auth_required: true,
    });
  } catch (err) {
    return next(err);
  }
});

// Informa ao front se já existe pelo menos 1 usuário cadastrado (sem expor dados privados)
app.get('/api/auth/status', async (_req, res, next) => {
  try {
    const totalUsers = await db.countUsers();
    return res.json({ initialized: totalUsers > 0 });
  } catch (err) {
    return next(err);
  }
});

// Setup único do primeiro administrador (fecha permanentemente após o 1º cadastro)
app.post('/api/auth/setup', authLimiter, async (req, res, next) => {
  try {
    const totalUsers = await db.countUsers();
    if (totalUsers > 0) {
      return res.status(403).json({
        error: 'O acesso inicial já foi configurado. Faça login com suas credenciais.',
      });
    }

    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const displayName = typeof body.display_name === 'string' ? body.display_name.trim().slice(0, 60) : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!isValidUsername(username)) {
      return res.status(400).json({
        error: 'Usuário inválido (use 3 a 32 caracteres: letras minúsculas, números, ponto, traço ou sublinhado).',
      });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: 'A senha deve ter entre 8 e 128 caracteres.',
      });
    }

    const created = await db.createUser({
      username,
      display_name: displayName || username,
      password_hash: auth.hashPassword(password),
      role: 'admin',
    });

    const session = auth.issueSessionToken(created, { remember: true });
    return res.status(201).json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: created,
    });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/auth/login', authLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const remember = Boolean(body.remember);

    if (!username || !password) {
      return res.status(400).json({ error: 'Informe usuário e senha.' });
    }

    const user = await db.getUserByUsername(username);
    if (!user || !auth.verifyPassword(password, user.password_hash)) {
      return res.status(401).json({ error: 'Usuário ou senha incorretos.' });
    }

    const safeUser = {
      id: user.id,
      username: user.username,
      display_name: user.display_name,
      role: user.role,
      created_at: user.created_at,
    };

    const session = auth.issueSessionToken(safeUser, { remember });
    return res.json({
      token: session.token,
      expiresAt: session.expiresAt,
      user: safeUser,
    });
  } catch (err) {
    return next(err);
  }
});

// ============================================================================
// BARREIRA DE AUTENTICAÇÃO — TODAS AS ROTAS ABAIXO EXIGEM LOGIN VÁLIDO
// ============================================================================
app.use('/api', requireAuth);

app.get('/api/auth/me', (req, res) => {
  return res.json({ user: req.user });
});

app.post('/api/auth/password', writeLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const currentPassword = typeof body.current_password === 'string' ? body.current_password : '';
    const newPassword = typeof body.new_password === 'string' ? body.new_password : '';

    if (newPassword.length < 8 || newPassword.length > 128) {
      return res.status(400).json({ error: 'A nova senha deve ter entre 8 e 128 caracteres.' });
    }

    const fullUser = await db.getUserByUsername(req.user.username);
    if (!fullUser || !auth.verifyPassword(currentPassword, fullUser.password_hash)) {
      return res.status(401).json({ error: 'A senha atual está incorreta.' });
    }

    await db.updateUserPassword(req.user.id, auth.hashPassword(newPassword));
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

app.get('/api/auth/users', requireAdmin, async (_req, res, next) => {
  try {
    const users = await db.listUsers();
    return res.json({ users });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/auth/users', requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : '';
    const displayName = typeof body.display_name === 'string' ? body.display_name.trim().slice(0, 60) : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const role = body.role === 'admin' ? 'admin' : 'member';

    if (!isValidUsername(username)) {
      return res.status(400).json({
        error: 'Usuário inválido (3 a 32 caracteres: letras minúsculas, números, ponto, traço ou sublinhado).',
      });
    }
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'A senha deve ter entre 8 e 128 caracteres.' });
    }

    const existing = await db.getUserByUsername(username);
    if (existing) {
      return res.status(409).json({ error: `O usuário "${username}" já existe.` });
    }

    const created = await db.createUser({
      username,
      display_name: displayName || username,
      password_hash: auth.hashPassword(password),
      role,
    });
    return res.status(201).json({ user: created });
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/auth/users/:id', requireAdmin, writeLimiter, async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de usuário inválido.' });
    if (id === req.user.id) {
      return res.status(400).json({ error: 'Você não pode excluir seu próprio usuário logado.' });
    }
    const deleted = await db.deleteUser(id);
    if (!deleted) return res.status(404).json({ error: 'Usuário não encontrado.' });
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

// Pré-visualização de PDF de uma cifra em edição antes mesmo de salvar
app.post('/api/cifras/preview-pdf', writeLimiter, handleCifraUpload, async (req, res, next) => {
  try {
    const validation = validateCifraFields({
      ...(req.body || {}),
      type: 'text',
    });
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }
    const pdfBuffer = await generateSingleCifraPdf(validation.data);
    const filename = `${slugifyFilename(validation.data.name)}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
});

app.get('/api/cifras', async (req, res, next) => {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 120) : '';
    const type = req.query.type === 'text' || req.query.type === 'pdf' ? req.query.type : '';
    const key = typeof req.query.key === 'string' && db.ALLOWED_KEYS.has(req.query.key) ? req.query.key : '';

    const [cifras, stats] = await Promise.all([db.listCifras({ q, type, key }), db.getStats()]);
    return res.json({ cifras, stats });
  } catch (err) {
    return next(err);
  }
});

app.get('/api/cifras/:id', async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cifra inválido.' });

    const cifra = await db.getCifraById(id, { includeBinary: false });
    if (!cifra) return res.status(404).json({ error: 'Cifra não encontrada.' });

    return res.json({ cifra });
  } catch (err) {
    return next(err);
  }
});

app.get('/api/cifras/:id/pdf', async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cifra inválido.' });

    const cifra = await db.getCifraById(id, { includeBinary: true });
    if (!cifra) return res.status(404).json({ error: 'Cifra não encontrada.' });

    const pdfBuffer = await generateSingleCifraPdf(cifra);
    const filename = `${slugifyFilename(cifra.name)}.pdf`;
    const disposition = req.query.download === '1' ? 'attachment' : 'inline';

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
});

app.get('/api/cifras/:id/txt', async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cifra inválido.' });

    const cifra = await db.getCifraById(id, { includeBinary: false });
    if (!cifra) return res.status(404).json({ error: 'Cifra não encontrada.' });

    if (cifra.type !== 'text') {
      return res.status(400).json({
        error: 'Esta cifra foi enviada como PDF binário. Baixe no formato PDF.',
      });
    }

    const txtContent = formatCifraAsTxt(cifra);
    const filename = `${slugifyFilename(cifra.name)}.txt`;

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(txtContent);
  } catch (err) {
    return next(err);
  }
});

// Exporta múltiplas cifras separadas por nome em um pacote ZIP (.pdf ou .txt)
app.post('/api/export/zip', writeLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const format = body.format === 'txt' ? 'txt' : body.format === 'pdf' ? 'pdf' : '';
    if (!format) {
      return res.status(400).json({ error: 'Escolha o formato de exportação ("pdf" ou "txt").' });
    }

    if (!Array.isArray(body.cifra_ids) || body.cifra_ids.length === 0) {
      return res.status(400).json({ error: 'Selecione pelo menos uma cifra para exportar.' });
    }
    if (body.cifra_ids.length > 100) {
      return res.status(400).json({ error: 'Limite de 100 cifras por exportação ZIP.' });
    }

    const parsedIds = body.cifra_ids.map((id) => parsePositiveInt(id));
    if (parsedIds.some((id) => id === null)) {
      return res.status(400).json({ error: 'Lista de cifras inválida.' });
    }

    const cifras = await db.getCifrasByIds(parsedIds);
    if (cifras.length === 0) {
      return res.status(404).json({ error: 'Nenhuma cifra encontrada para exportação.' });
    }

    const entries = [];
    for (const cifra of cifras) {
      const baseName = slugifyFilename(cifra.name);
      if (format === 'txt') {
        if (cifra.type !== 'text') continue;
        entries.push({
          name: `${baseName}.txt`,
          data: Buffer.from(formatCifraAsTxt(cifra), 'utf8'),
        });
      } else {
        const pdfBuf = await generateSingleCifraPdf(cifra);
        entries.push({
          name: `${baseName}.pdf`,
          data: pdfBuf,
        });
      }
    }

    if (entries.length === 0) {
      return res.status(400).json({
        error: 'Nenhuma das cifras selecionadas possui conteúdo em texto para exportar em TXT.',
      });
    }

    const zipBuf = createZipBuffer(entries);
    const filename = `centrcifr-cifras-${format}.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zipBuf);
  } catch (err) {
    return next(err);
  }
});

// Analisa um texto ou arquivo .txt com várias cifras juntas e separa por nome + tom
app.post('/api/split/text', writeLimiter, handleCifraUpload, (req, res) => {
  let rawText = '';
  if (req.file && req.file.buffer) {
    rawText = req.file.buffer.toString('utf8');
  } else if (req.body && typeof req.body.text === 'string') {
    rawText = req.body.text;
  }

  if (!rawText || !rawText.trim()) {
    return res.status(400).json({ error: 'Cole o texto do repertório ou envie um arquivo .txt.' });
  }
  if (rawText.length > 250000) {
    return res.status(413).json({ error: 'O texto excede o limite de 250.000 caracteres.' });
  }

  const songs = splitRepertoireText(rawText);
  if (songs.length === 0) {
    return res.status(400).json({
      error: 'Não foi possível identificar cifras no texto. Use cabeçalhos no padrão "NOME DA MÚSICA - TOM".',
    });
  }

  return res.json({ songs });
});

// Salva em lote cifras separadas por texto no banco de dados (ou exporta ZIP separado em PDF/TXT)
app.post('/api/split/text/commit', writeLimiter, handleCifraUpload, async (req, res, next) => {
  try {
    let songs = [];
    if (req.body && typeof req.body.songs === 'string') {
      try {
        songs = JSON.parse(req.body.songs);
      } catch (_err) {
        return res.status(400).json({ error: 'Formato de lista de cifras inválido.' });
      }
    } else if (req.body && Array.isArray(req.body.songs)) {
      songs = req.body.songs;
    }

    if (!Array.isArray(songs) || songs.length === 0 || songs.length > 60) {
      return res.status(400).json({ error: 'Envie entre 1 e 60 cifras separadas.' });
    }

    const mode = req.body && typeof req.body.mode === 'string' ? req.body.mode : 'save';
    if (!['save', 'zip_pdf', 'zip_txt'].includes(mode)) {
      return res.status(400).json({ error: 'Modo inválido.' });
    }

    const validated = [];
    for (const item of songs) {
      const check = validateCifraFields({
        name: item.name,
        artist: item.artist || '',
        musical_key: item.musical_key || '',
        bpm: item.bpm || '',
        notes: item.notes || '',
        type: 'text',
        content: item.content,
      });
      if (check.error) {
        return res.status(400).json({ error: `Erro em "${item.name || 'cifra'}": ${check.error}` });
      }
      validated.push(check.data);
    }

    if (mode === 'save') {
      const created = [];
      const skipped = [];
      for (const item of validated) {
        const dup = await db.findCifraByNormalizedName(item.name);
        if (dup) {
          skipped.push(item.name);
          continue;
        }
        created.push(await db.createCifra(item));
      }
      return res.status(201).json({ created, skipped, stats: await db.getStats() });
    }

    const entries = [];
    for (const item of validated) {
      const baseName = slugifyFilename(item.name);
      if (mode === 'zip_txt') {
        entries.push({
          name: `${baseName}.txt`,
          data: Buffer.from(formatCifraAsTxt(item), 'utf8'),
        });
      } else {
        const pdfBuf = await generateSingleCifraPdf(item);
        entries.push({
          name: `${baseName}.pdf`,
          data: pdfBuf,
        });
      }
    }

    const zipBuf = createZipBuffer(entries);
    const ext = mode === 'zip_txt' ? 'txt' : 'pdf';
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="cifras-separadas-${ext}.zip"`);
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zipBuf);
  } catch (err) {
    return next(err);
  }
});

// Inspeciona um PDF multipágina para informar quantas páginas ele tem antes de separar
app.post('/api/split/pdf/inspect', writeLimiter, handleCifraUpload, async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Envie um arquivo PDF para analisar.' });
    }
    const inspection = await inspectPdfBuffer(req.file.buffer);
    if (!inspection.valid) {
      return res.status(400).json({ error: inspection.error });
    }
    return res.json({
      valid: true,
      pageCount: inspection.pageCount,
      filename: path.basename(req.file.originalname || 'repertorio.pdf').slice(0, 140),
      size: req.file.buffer.length,
    });
  } catch (err) {
    return next(err);
  }
});

// Recorta um PDF multipágina em cifras individuais por nome (salva no banco ou entrega ZIP)
app.post('/api/split/pdf', writeLimiter, handleCifraUpload, async (req, res, next) => {
  try {
    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Envie o arquivo PDF multipágina.' });
    }
    const inspection = await inspectPdfBuffer(req.file.buffer);
    if (!inspection.valid) {
      return res.status(400).json({ error: inspection.error });
    }

    let ranges = [];
    try {
      ranges = JSON.parse(String(req.body.ranges || '[]'));
    } catch (_err) {
      return res.status(400).json({ error: 'Intervalos de separação inválidos.' });
    }

    if (!Array.isArray(ranges) || ranges.length === 0 || ranges.length > 60) {
      return res.status(400).json({ error: 'Defina entre 1 e 60 músicas para separar do PDF.' });
    }

    const sanitizedRanges = [];
    for (const r of ranges) {
      const name = typeof r.name === 'string' ? r.name.trim().replace(/\s+/g, ' ') : '';
      if (name.length < 1 || name.length > 120) {
        return res.status(400).json({ error: 'Informe um nome válido para cada cifra do PDF.' });
      }
      const musical_key = typeof r.musical_key === 'string' ? r.musical_key.trim() : '';
      if (!db.ALLOWED_KEYS.has(musical_key)) {
        return res.status(400).json({ error: `Tom inválido para "${name}".` });
      }
      const artist = typeof r.artist === 'string' ? r.artist.trim().slice(0, 100) : '';
      const startPage = parsePositiveInt(r.startPage);
      const endPage = parsePositiveInt(r.endPage);
      if (!startPage || !endPage || startPage > endPage || endPage > inspection.pageCount) {
        return res.status(400).json({
          error: `Páginas inválidas para "${name}" (use entre 1 e ${inspection.pageCount}).`,
        });
      }
      sanitizedRanges.push({ name, artist, musical_key, startPage, endPage });
    }

    const sliced = await splitPdfByRanges(req.file.buffer, sanitizedRanges);
    const mode = req.body && req.body.mode === 'zip' ? 'zip' : 'save';

    if (mode === 'save') {
      const created = [];
      const skipped = [];
      for (const item of sliced) {
        const dup = await db.findCifraByNormalizedName(item.name);
        if (dup) {
          skipped.push(item.name);
          continue;
        }
        created.push(
          await db.createCifra({
            name: item.name,
            artist: item.artist,
            musical_key: item.musical_key,
            bpm: null,
            type: 'pdf',
            content: '',
            pdf_data: item.buffer,
            pdf_filename: `${slugifyFilename(item.name)}.pdf`,
            pdf_size: item.buffer.length,
            page_count: item.pageCount,
            notes: `Separado de PDF (págs. ${item.startPage}–${item.endPage})`,
          })
        );
      }
      return res.status(201).json({ created, skipped, stats: await db.getStats() });
    }

    const entries = sliced.map((item) => ({
      name: `${slugifyFilename(item.name)}.pdf`,
      data: item.buffer,
    }));
    const zipBuf = createZipBuffer(entries);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="cifras-separadas-pdf.zip"');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(zipBuf);
  } catch (err) {
    return next(err);
  }
});

app.post('/api/cifras', writeLimiter, handleCifraUpload, async (req, res, next) => {
  try {
    const validation = validateCifraFields(req.body || {});
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const payload = { ...validation.data };

    const duplicate = await db.findCifraByNormalizedName(payload.name);
    if (duplicate) {
      return res.status(409).json({
        error: `Já existe uma cifra cadastrada com o nome "${duplicate.name}".`,
      });
    }

    if (payload.type === 'pdf') {
      if (!req.file || !req.file.buffer) {
        return res.status(400).json({ error: 'Envie um arquivo PDF para cadastrar uma cifra em PDF.' });
      }
      const inspection = await inspectPdfBuffer(req.file.buffer);
      if (!inspection.valid) {
        return res.status(400).json({ error: inspection.error });
      }
      payload.pdf_data = req.file.buffer;
      payload.pdf_filename = path.basename(req.file.originalname || 'cifra.pdf').slice(0, 140);
      payload.pdf_size = req.file.buffer.length;
      payload.page_count = inspection.pageCount;
    }

    const created = await db.createCifra(payload);
    return res.status(201).json({ cifra: created, stats: await db.getStats() });
  } catch (err) {
    return next(err);
  }
});

app.put('/api/cifras/:id', writeLimiter, handleCifraUpload, async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cifra inválido.' });

    const existing = await db.getCifraById(id, { includeBinary: true });
    if (!existing) return res.status(404).json({ error: 'Cifra não encontrada.' });

    const validation = validateCifraFields(req.body || {}, {
      isUpdate: true,
      existingType: existing.type,
    });
    if (validation.error) {
      return res.status(400).json({ error: validation.error });
    }

    const payload = { ...validation.data };

    const duplicate = await db.findCifraByNormalizedName(payload.name, id);
    if (duplicate) {
      return res.status(409).json({
        error: `Já existe outra cifra cadastrada com o nome "${duplicate.name}".`,
      });
    }

    if (payload.type === 'pdf') {
      if (req.file && req.file.buffer) {
        const inspection = await inspectPdfBuffer(req.file.buffer);
        if (!inspection.valid) {
          return res.status(400).json({ error: inspection.error });
        }
        payload.pdf_data = req.file.buffer;
        payload.pdf_filename = path.basename(req.file.originalname || 'cifra.pdf').slice(0, 140);
        payload.pdf_size = req.file.buffer.length;
        payload.page_count = inspection.pageCount;
      } else if (existing.type !== 'pdf' || !existing.pdf_data) {
        return res.status(400).json({
          error: 'Envie um arquivo PDF ao converter esta cifra para o formato PDF.',
        });
      }
    }

    const updated = await db.updateCifra(id, payload);
    return res.json({ cifra: updated, stats: await db.getStats() });
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/cifras/:id', writeLimiter, async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de cifra inválido.' });

    const deleted = await db.deleteCifra(id);
    if (!deleted) return res.status(404).json({ error: 'Cifra não encontrada.' });

    return res.json({ ok: true, stats: await db.getStats() });
  } catch (err) {
    return next(err);
  }
});

app.get('/api/repertorios', async (_req, res, next) => {
  try {
    const repertorios = await db.listRepertorios(40);
    return res.json({ repertorios });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/repertorios/pdf', writeLimiter, async (req, res, next) => {
  try {
    const body = req.body || {};
    const playDate = typeof body.play_date === 'string' ? body.play_date.trim() : '';
    if (!isValidIsoDate(playDate)) {
      return res.status(400).json({
        error: 'Informe uma data válida para o repertório (formato AAAA-MM-DD).',
      });
    }

    const eventTitle =
      typeof body.event_title === 'string' ? body.event_title.trim().replace(/\s+/g, ' ') : '';
    if (eventTitle.length > 120) {
      return res.status(400).json({ error: 'O título do evento deve ter no máximo 120 caracteres.' });
    }

    const notes = typeof body.notes === 'string' ? body.notes.trim() : '';
    if (notes.length > 400) {
      return res.status(400).json({ error: 'As observações do repertório devem ter no máximo 400 caracteres.' });
    }

    const includeCover = body.include_cover !== false;
    const saveHistory = body.save_history !== false;

    if (!Array.isArray(body.cifra_ids) || body.cifra_ids.length === 0) {
      return res.status(400).json({ error: 'Adicione pelo menos uma cifra à ficha do repertório.' });
    }
    if (body.cifra_ids.length > 60) {
      return res.status(400).json({ error: 'O repertório suporta no máximo 60 cifras por PDF.' });
    }

    const parsedIds = body.cifra_ids.map((id) => parsePositiveInt(id));
    if (parsedIds.some((id) => id === null)) {
      return res.status(400).json({ error: 'A lista de cifras contém identificadores inválidos.' });
    }

    const orderedCifras = await db.getCifrasByIds(parsedIds);
    if (orderedCifras.length !== parsedIds.length) {
      return res.status(404).json({
        error: 'Uma ou mais cifras selecionadas não foram encontradas no banco de dados.',
      });
    }

    const pdfBuffer = await generateRepertorioPdf({
      playDate,
      eventTitle,
      notes,
      includeCover,
      cifras: orderedCifras,
    });

    let savedRepertorio = null;
    if (saveHistory) {
      savedRepertorio = await db.saveRepertorio({
        play_date: playDate,
        event_title: eventTitle,
        notes,
        include_cover: includeCover,
        cifra_ids: parsedIds,
      });
    }

    const filename = `repertorio-${playDate}.pdf`;
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    if (savedRepertorio) {
      res.setHeader('X-Repertorio-Id', String(savedRepertorio.id));
    }

    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
});

app.get('/api/repertorios/:id/pdf', writeLimiter, async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de repertório inválido.' });

    const rep = await db.getRepertorioById(id);
    if (!rep) return res.status(404).json({ error: 'Repertório não encontrado.' });

    if (!rep.items || rep.items.length === 0) {
      return res.status(400).json({
        error: 'As cifras deste repertório foram removidas do banco de dados.',
      });
    }

    const orderedCifras = await db.getCifrasByIds(rep.items.map((i) => i.id));
    const pdfBuffer = await generateRepertorioPdf({
      playDate: rep.play_date,
      eventTitle: rep.event_title,
      notes: rep.notes,
      includeCover: rep.include_cover,
      cifras: orderedCifras,
    });

    const filename = `repertorio-${rep.play_date}.pdf`;
    const disposition = req.query.inline === '1' ? 'inline' : 'attachment';
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `${disposition}; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');

    return res.send(pdfBuffer);
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/repertorios/:id', writeLimiter, async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return res.status(400).json({ error: 'ID de repertório inválido.' });

    const deleted = await db.deleteRepertorio(id);
    if (!deleted) return res.status(404).json({ error: 'Repertório não encontrado.' });

    return res.json({ ok: true, stats: await db.getStats() });
  } catch (err) {
    return next(err);
  }
});

// Serve o front-end estático localmente (opcional quando hospedado em servidor único)
const frontendDir = path.resolve(__dirname, '../frontend');
app.use(express.static(frontendDir));

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ error: 'Rota da API não encontrada.' });
  }
  return res.sendFile(path.join(frontendDir, 'index.html'), (err) => {
    if (err) next();
  });
});

// Tratamento centralizado de erros sem expor stack trace ao cliente
app.use((err, _req, res, _next) => {
  if (err && err.message === 'Origem não autorizada pelo CORS.') {
    return res.status(403).json({ error: err.message });
  }
  if (err && err.type === 'entity.too.large') {
    return res.status(413).json({ error: 'Payload muito grande para esta rota.' });
  }
  console.error('[CentrCifr Error]', err);
  return res.status(500).json({
    error: 'Erro interno ao processar a solicitação. Tente novamente.',
  });
});

// Inicializa o banco (PostgreSQL quando DATABASE_URL existir; caso contrário SQLite local)
const readyPromise = db.initDb().catch((err) => {
  console.error('[CentrCifr DB Init Error]', err);
  if (require.main === module) process.exit(1);
});

if (require.main === module) {
  readyPromise.then(() => {
    app.listen(PORT, () => {
      const mode = db.isPostgres ? 'PostgreSQL' : 'SQLite local';
      console.log(`CentrCifr rodando em http://localhost:${PORT} (Banco: ${mode})`);
    });
  });
}

module.exports = app;
