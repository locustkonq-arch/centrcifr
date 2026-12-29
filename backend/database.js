const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');
const { hashPassword } = require('./auth');

const ALLOWED_KEYS = new Set([
  '',
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
  'Cm', 'C#m', 'Dbm', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gbm', 'Gm', 'G#m', 'Abm', 'Am', 'A#m', 'Bbm', 'Bm',
]);

const INITIAL_SAMPLES = [
  {
    name: 'Desperta',
    artist: 'Padrão CentrCifr',
    musical_key: 'G',
    bpm: null,
    notes: 'Mapa de compassos no padrão oficial',
    content: `INTRO
||: Em | C | G | % :||

ESTROFE “Sopra em mim...”
||: Em | C | G | % :||
“Eu viverei...”
||: Em | C | G | % :||

REFRÃO “Desperta...”
||: Em | C | G | D :||
“Desperta...”
||: Em | C | G | D :||

INSTRUMENTAL
| Em | % | % | % |

ESTROFE “Fala comigo...”
||: Em | C | G | % :||
“Eu viverei...”
||: Em | C | G | % :||

REFRÃO “Desperta...”
||: Em | C | G | D :||
“Desperta...”
||: Em | C | G | D :||

SOLO
||: Em | C | G | D :||

ESTROFE “Fala comigo...”
||: Em | C | G | % :||
“Eu viverei...”
||: Em | C | G | % :||

REFRÃO “Desperta...”
||: Em | C | G | D :||
“Desperta...”
||: Em | C | G | D :|| Em |`,
  },
  {
    name: 'Teu Santo Nome',
    artist: 'Padrão CentrCifr',
    musical_key: 'F',
    bpm: null,
    notes: 'Mapa de compassos no padrão oficial',
    content: `INTRO
| Bb | % | F | C |

ESTROFE “Todo ser que vive...”
| Gm | Dm | Bb | F - C |
| Gm | Dm | Bb | F |

PRÉ-REFRÃO “E mesmo sendo pó...”
||: Gm | Bb | F | C :||

REFRÃO “Todo joelho dobrará...”
||: Dm | Bb | F | C :||

ESTROFE “Todo ser que vive...”
| Gm | Dm | Bb | F - C |
| Gm | Dm | Bb | F |

PRÉ-REFRÃO “E mesmo sendo pó...”
||: Gm | Bb | F | C :||

REFRÃO “Todo joelho dobrará...”
||: Dm | Bb | F | C :||
“Todo joelho dobrará...”
||: Dm | Bb | F | C :||
“Todo joelho dobrará...”
||: Dm | Bb | F | C :|| F |`,
  },
  {
    name: 'Tudo é Perda',
    artist: 'Padrão CentrCifr',
    musical_key: 'Db',
    bpm: null,
    notes: 'Com entradas de banda (GUIT), (TECL), (+ BAT) e pausa',
    content: `INTRO (GUIT)
| Db | Bbm | Ab | Gb |

ESTROFE (TECL) “Tudo é perda...”
||: Db | Bbm | Ab | Gb :||

PRÉ-REFRÃO “Do que adianta...”
||: Gb | Ab | Fm | Gb :||

REFRÃO “Se eu não tenho a Ti...”
||: Ebm - Db | Ab | Db | Gb :|| Gb |

PRÉ-REFRÃO (+ BAT) “Do que adianta...”
||: Gb | Ab | Fm | Gb :||

REFRÃO 2x “Se eu não tenho a Ti...”
||: Ebm - Db | Ab | Db - Db/F | Gb :||

PONTE “Tua presença...”
||: Ebm | Ab | Db | Gb :||
(+ BAT) “Tua presença...”
| Ebm - Db | Ab | Db - Db/F | Gb |
| Ebm - Db | Ab | Db - Db/F | Gb   pausa |
                                  1 2 3 4

REFRÃO 2x “Se eu não tenho a Ti...”
||: Ebm - Db | Ab | Db - Db/F | Gb :||`,
  },
  {
    name: 'Bondade de Deus',
    artist: 'Padrão CentrCifr',
    musical_key: 'D',
    bpm: null,
    notes: 'Com contagem de tempos 1 2 em azul nos compassos quebrados',
    content: `INTRO
| D | D4 | D | D4 |

ESTROFE “Te amo, Deus...”
| D | G   | D | Bm - G | A |
      1 2
“Desde quando eu me levanto...”
| D - G | D - Bm | G - A | D |

REFRÃO “És fiel...”
| G | D | G | D - A | G | Bm - E | Em - A | D |

ESTROFE “Tua doce voz...”
| D | G   | D | Bm - G | A |
      1 2
“Eu sei que és meu Pai...”
| Bm - G | D - Bm | G - A | D |

REFRÃO “És fiel...”
| G | D | G | D - A | G | Bm - E | Em - A | D |
“És fiel...”
| G | D | G | D - A | G | Bm - E | Em - A |

INSTRUMENTAL
| D | % | % | % |

PONTE “Tua bondade...”
||: D/F# - G | A - D :||
“Eu me rendo a Ti...”
| D/F# - G | A - Bm |
“Tua bondade...”
| D/F# - G | A - D |

“Tua bondade...”
||: D/F# - G | A - D :||
“Eu me rendo a Ti...”
| D/F# - G | A - Bm |
“Tua bondade...”
| D/F# - G | A  | D |
             1 2

REFRÃO “És fiel...”
| G | D | G | D - A | G | Bm - E | Em - A | D |
“És fiel...”
| G | D | G | D - A | G | Bm - E | Em - A | D |
| G - A | Bm | G - A | D |`,
  },
];

const isPostgres = Boolean(process.env.DATABASE_URL && process.env.DATABASE_URL.trim());

let pgPool = null;
let sqliteDb = null;
let initPromise = null;

function normalizeText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getSqlitePath() {
  const configured = process.env.DB_PATH || './data/cifras.db';
  return path.isAbsolute(configured) ? configured : path.resolve(__dirname, configured);
}

function buildPgPool() {
  if (pgPool) return pgPool;
  const connStr = process.env.DATABASE_URL.trim();
  const isLocalHost = /@(localhost|127\.0\.0\.1)(:|\/)/i.test(connStr);
  const disableSsl = process.env.PGSSL === 'disable' || isLocalHost;

  pgPool = new Pool({
    connectionString: connStr,
    ssl: disableSsl ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  pgPool.on('error', (err) => {
    console.error('[CentrCifr PostgreSQL Pool Error]', err.message);
  });

  return pgPool;
}

function getSqliteDb() {
  if (sqliteDb) return sqliteDb;
  const { DatabaseSync } = require('node:sqlite');
  const dbPath = getSqlitePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  sqliteDb = db;
  return sqliteDb;
}

async function initPostgres() {
  const pool = buildPgPool();
  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id SERIAL PRIMARY KEY,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

    CREATE TABLE IF NOT EXISTS cifras (
      id SERIAL PRIMARY KEY,
      name TEXT NOT NULL,
      name_normalized TEXT NOT NULL UNIQUE,
      artist TEXT NOT NULL DEFAULT '',
      musical_key TEXT NOT NULL DEFAULT '',
      bpm INTEGER,
      type TEXT NOT NULL CHECK (type IN ('text', 'pdf')),
      content TEXT NOT NULL DEFAULT '',
      pdf_data BYTEA,
      pdf_filename TEXT NOT NULL DEFAULT '',
      pdf_size INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_cifras_name_norm ON cifras(name_normalized);
    CREATE INDEX IF NOT EXISTS idx_cifras_type ON cifras(type);

    CREATE TABLE IF NOT EXISTS repertorios (
      id SERIAL PRIMARY KEY,
      play_date TEXT NOT NULL,
      event_title TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      include_cover BOOLEAN NOT NULL DEFAULT TRUE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_repertorios_play_date ON repertorios(play_date DESC);

    CREATE TABLE IF NOT EXISTS repertorio_itens (
      id SERIAL PRIMARY KEY,
      repertorio_id INTEGER NOT NULL REFERENCES repertorios(id) ON DELETE CASCADE,
      cifra_id INTEGER NOT NULL REFERENCES cifras(id) ON DELETE CASCADE,
      position INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_repertorio_itens_rep ON repertorio_itens(repertorio_id, position);
  `);

  const metaRes = await pool.query('SELECT value FROM app_meta WHERE key = $1', ['seeded_v2']);
  if (metaRes.rowCount === 0) {
    const countRes = await pool.query('SELECT COUNT(*)::int AS total FROM cifras');
    if (countRes.rows[0].total === 0) {
      for (const s of INITIAL_SAMPLES) {
        await pool.query(
          `INSERT INTO cifras (
            name, name_normalized, artist, musical_key, bpm, type, content, notes, page_count
          ) VALUES ($1, $2, $3, $4, $5, 'text', $6, $7, 1)
          ON CONFLICT (name_normalized) DO NOTHING`,
          [s.name, normalizeText(s.name), s.artist, s.musical_key, s.bpm, s.content, s.notes]
        );
      }
    }
    await pool.query(
      'INSERT INTO app_meta (key, value) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value',
      ['seeded_v2', '1']
    );
  }

  // Bootstrap automático de admin via variáveis de ambiente (AUTH_USERNAME + AUTH_PASSWORD)
  await syncEnvAdminUserPostgres(pool);
}

async function syncEnvAdminUserPostgres(pool) {
  const envUser = (process.env.AUTH_USERNAME || '').trim().toLowerCase();
  const envPass = process.env.AUTH_PASSWORD || '';
  if (!envUser || envPass.length < 6) return;

  const existing = await pool.query('SELECT id FROM users WHERE username = $1', [envUser]);
  if (existing.rowCount === 0) {
    await pool.query(
      `INSERT INTO users (username, display_name, password_hash, role)
      VALUES ($1, $2, $3, 'admin')
      ON CONFLICT (username) DO NOTHING`,
      [envUser, process.env.AUTH_DISPLAY_NAME || envUser, hashPassword(envPass)]
    );
  }
}

function initSqlite() {
  const db = getSqliteDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE,
      display_name TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('admin', 'member')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);

    CREATE TABLE IF NOT EXISTS cifras (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      name_normalized TEXT NOT NULL UNIQUE,
      artist TEXT NOT NULL DEFAULT '',
      musical_key TEXT NOT NULL DEFAULT '',
      bpm INTEGER,
      type TEXT NOT NULL CHECK(type IN ('text', 'pdf')),
      content TEXT NOT NULL DEFAULT '',
      pdf_data BLOB,
      pdf_filename TEXT NOT NULL DEFAULT '',
      pdf_size INTEGER NOT NULL DEFAULT 0,
      page_count INTEGER NOT NULL DEFAULT 1,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_cifras_name_norm ON cifras(name_normalized);
    CREATE INDEX IF NOT EXISTS idx_cifras_type ON cifras(type);

    CREATE TABLE IF NOT EXISTS repertorios (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      play_date TEXT NOT NULL,
      event_title TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      include_cover INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_repertorios_play_date ON repertorios(play_date DESC);

    CREATE TABLE IF NOT EXISTS repertorio_itens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      repertorio_id INTEGER NOT NULL REFERENCES repertorios(id) ON DELETE CASCADE,
      cifra_id INTEGER NOT NULL REFERENCES cifras(id) ON DELETE CASCADE,
      position INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_repertorio_itens_rep ON repertorio_itens(repertorio_id, position);
  `);

  const alreadySeeded = db.prepare('SELECT value FROM app_meta WHERE key = ?').get('seeded_v2');
  if (!alreadySeeded) {
    const countRow = db.prepare('SELECT COUNT(*) AS total FROM cifras').get();
    if (countRow && countRow.total === 0) {
      const insertCifra = db.prepare(`
        INSERT INTO cifras (
          name, name_normalized, artist, musical_key, bpm, type, content, notes, page_count
        ) VALUES (?, ?, ?, ?, ?, 'text', ?, ?, 1)
      `);
      for (const s of INITIAL_SAMPLES) {
        insertCifra.run(s.name, normalizeText(s.name), s.artist, s.musical_key, s.bpm, s.content, s.notes);
      }
    }
    db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('seeded_v2', '1');
  }

  // Bootstrap automático de admin via variáveis de ambiente (AUTH_USERNAME + AUTH_PASSWORD)
  const envUser = (process.env.AUTH_USERNAME || '').trim().toLowerCase();
  const envPass = process.env.AUTH_PASSWORD || '';
  if (envUser && envPass.length >= 6) {
    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(envUser);
    if (!existing) {
      db.prepare(
        `INSERT INTO users (username, display_name, password_hash, role)
        VALUES (?, ?, ?, 'admin')`
      ).run(envUser, process.env.AUTH_DISPLAY_NAME || envUser, hashPassword(envPass));
    }
  }
}

async function initDb() {
  if (!initPromise) {
    initPromise = isPostgres ? initPostgres() : Promise.resolve(initSqlite());
  }
  return initPromise;
}

// ============================================================================
// OPERAÇÕES DE CIFRAS (PostgreSQL + fallback SQLite)
// ============================================================================

async function listCifras({ q = '', type = '', key = '' } = {}) {
  await initDb();

  if (isPostgres) {
    const pool = buildPgPool();
    const conditions = [];
    const params = [];

    if (q && q.trim()) {
      const norm = `%${normalizeText(q)}%`;
      const raw = `%${q.trim().toLowerCase()}%`;
      params.push(norm, raw);
      const p1 = params.length - 1;
      const p2 = params.length;
      conditions.push(`(name_normalized LIKE $${p1} OR LOWER(artist) LIKE $${p2} OR LOWER(notes) LIKE $${p2})`);
    }
    if (type === 'text' || type === 'pdf') {
      params.push(type);
      conditions.push(`type = $${params.length}`);
    }
    if (key && ALLOWED_KEYS.has(key)) {
      params.push(key);
      conditions.push(`musical_key = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const res = await pool.query(
      `SELECT
        id, name, artist, musical_key, bpm, type,
        pdf_filename, pdf_size, page_count, notes,
        created_at, updated_at
      FROM cifras
      ${whereClause}
      ORDER BY name_normalized ASC`,
      params
    );
    return res.rows;
  }

  const db = getSqliteDb();
  const conditions = [];
  const params = [];

  if (q && q.trim()) {
    const norm = `%${normalizeText(q)}%`;
    const raw = `%${q.trim().toLowerCase()}%`;
    conditions.push('(name_normalized LIKE ? OR LOWER(artist) LIKE ? OR LOWER(notes) LIKE ?)');
    params.push(norm, raw, raw);
  }
  if (type === 'text' || type === 'pdf') {
    conditions.push('type = ?');
    params.push(type);
  }
  if (key && ALLOWED_KEYS.has(key)) {
    conditions.push('musical_key = ?');
    params.push(key);
  }

  const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
  return db
    .prepare(
      `SELECT
        id, name, artist, musical_key, bpm, type,
        pdf_filename, pdf_size, page_count, notes,
        created_at, updated_at
      FROM cifras
      ${whereClause}
      ORDER BY name_normalized ASC`
    )
    .all(...params);
}

async function getCifraById(id, { includeBinary = false } = {}) {
  await initDb();
  const cols = includeBinary
    ? 'id, name, artist, musical_key, bpm, type, content, pdf_data, pdf_filename, pdf_size, page_count, notes, created_at, updated_at'
    : 'id, name, artist, musical_key, bpm, type, content, pdf_filename, pdf_size, page_count, notes, created_at, updated_at';

  if (isPostgres) {
    const res = await buildPgPool().query(`SELECT ${cols} FROM cifras WHERE id = $1`, [Number(id)]);
    return res.rows[0] || null;
  }

  return getSqliteDb().prepare(`SELECT ${cols} FROM cifras WHERE id = ?`).get(Number(id)) || null;
}

async function getCifrasByIds(ids) {
  await initDb();
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const uniqueIds = [...new Set(ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0))];
  if (uniqueIds.length === 0) return [];

  let rows;
  if (isPostgres) {
    const res = await buildPgPool().query(
      `SELECT
        id, name, artist, musical_key, bpm, type, content,
        pdf_data, pdf_filename, pdf_size, page_count, notes
      FROM cifras
      WHERE id = ANY($1::int[])`,
      [uniqueIds]
    );
    rows = res.rows;
  } else {
    const placeholders = uniqueIds.map(() => '?').join(', ');
    rows = getSqliteDb()
      .prepare(
        `SELECT
          id, name, artist, musical_key, bpm, type, content,
          pdf_data, pdf_filename, pdf_size, page_count, notes
        FROM cifras
        WHERE id IN (${placeholders})`
      )
      .all(...uniqueIds);
  }

  const byId = new Map(rows.map((r) => [r.id, r]));
  return ids.map((id) => byId.get(Number(id))).filter(Boolean);
}

async function findCifraByNormalizedName(name, excludeId = null) {
  await initDb();
  const normalized = normalizeText(name);

  if (isPostgres) {
    const pool = buildPgPool();
    if (excludeId !== null) {
      const res = await pool.query(
        'SELECT id, name FROM cifras WHERE name_normalized = $1 AND id != $2',
        [normalized, Number(excludeId)]
      );
      return res.rows[0] || null;
    }
    const res = await pool.query('SELECT id, name FROM cifras WHERE name_normalized = $1', [normalized]);
    return res.rows[0] || null;
  }

  const db = getSqliteDb();
  if (excludeId !== null) {
    return db.prepare('SELECT id, name FROM cifras WHERE name_normalized = ? AND id != ?').get(normalized, Number(excludeId)) || null;
  }
  return db.prepare('SELECT id, name FROM cifras WHERE name_normalized = ?').get(normalized) || null;
}

async function createCifra(data) {
  await initDb();

  if (isPostgres) {
    const res = await buildPgPool().query(
      `INSERT INTO cifras (
        name, name_normalized, artist, musical_key, bpm, type,
        content, pdf_data, pdf_filename, pdf_size, page_count, notes
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
      RETURNING id`,
      [
        data.name,
        normalizeText(data.name),
        data.artist || '',
        data.musical_key || '',
        data.bpm ?? null,
        data.type,
        data.content || '',
        data.pdf_data || null,
        data.pdf_filename || '',
        data.pdf_size || 0,
        data.page_count || 1,
        data.notes || '',
      ]
    );
    return getCifraById(res.rows[0].id);
  }

  const stmt = getSqliteDb().prepare(`
    INSERT INTO cifras (
      name, name_normalized, artist, musical_key, bpm, type,
      content, pdf_data, pdf_filename, pdf_size, page_count, notes
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(
    data.name,
    normalizeText(data.name),
    data.artist || '',
    data.musical_key || '',
    data.bpm ?? null,
    data.type,
    data.content || '',
    data.pdf_data || null,
    data.pdf_filename || '',
    data.pdf_size || 0,
    data.page_count || 1,
    data.notes || ''
  );
  return getCifraById(Number(result.lastInsertRowid));
}

async function updateCifra(id, data) {
  await initDb();
  const existing = await getCifraById(id, { includeBinary: true });
  if (!existing) return null;

  const nextType = data.type || existing.type;
  let nextContent = existing.content;
  let nextPdfData = existing.pdf_data;
  let nextPdfFilename = existing.pdf_filename;
  let nextPdfSize = existing.pdf_size;
  let nextPageCount = existing.page_count;

  if (nextType === 'text') {
    nextContent = data.content !== undefined ? data.content : existing.content;
    nextPdfData = null;
    nextPdfFilename = '';
    nextPdfSize = 0;
    nextPageCount = data.page_count || 1;
  } else if (nextType === 'pdf') {
    nextContent = '';
    if (data.pdf_data) {
      nextPdfData = data.pdf_data;
      nextPdfFilename = data.pdf_filename || existing.pdf_filename;
      nextPdfSize = data.pdf_size || data.pdf_data.length;
      nextPageCount = data.page_count || 1;
    }
  }

  const values = [
    data.name,
    normalizeText(data.name),
    data.artist ?? existing.artist,
    data.musical_key ?? existing.musical_key,
    data.bpm !== undefined ? data.bpm : existing.bpm,
    nextType,
    nextContent,
    nextPdfData,
    nextPdfFilename,
    nextPdfSize,
    nextPageCount,
    data.notes ?? existing.notes,
    Number(id),
  ];

  if (isPostgres) {
    await buildPgPool().query(
      `UPDATE cifras
      SET
        name = $1,
        name_normalized = $2,
        artist = $3,
        musical_key = $4,
        bpm = $5,
        type = $6,
        content = $7,
        pdf_data = $8,
        pdf_filename = $9,
        pdf_size = $10,
        page_count = $11,
        notes = $12,
        updated_at = NOW()
      WHERE id = $13`,
      values
    );
    return getCifraById(id);
  }

  getSqliteDb()
    .prepare(
      `UPDATE cifras
      SET
        name = ?,
        name_normalized = ?,
        artist = ?,
        musical_key = ?,
        bpm = ?,
        type = ?,
        content = ?,
        pdf_data = ?,
        pdf_filename = ?,
        pdf_size = ?,
        page_count = ?,
        notes = ?,
        updated_at = datetime('now')
      WHERE id = ?`
    )
    .run(...values);
  return getCifraById(id);
}

async function deleteCifra(id) {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query('DELETE FROM cifras WHERE id = $1', [Number(id)]);
    return res.rowCount > 0;
  }
  const result = getSqliteDb().prepare('DELETE FROM cifras WHERE id = ?').run(Number(id));
  return result.changes > 0;
}

// ============================================================================
// OPERAÇÕES DE REPERTÓRIOS
// ============================================================================

async function saveRepertorio({ play_date, event_title = '', notes = '', include_cover = true, cifra_ids = [] }) {
  await initDb();

  if (isPostgres) {
    const client = await buildPgPool().connect();
    try {
      await client.query('BEGIN');
      const repRes = await client.query(
        `INSERT INTO repertorios (play_date, event_title, notes, include_cover)
        VALUES ($1, $2, $3, $4)
        RETURNING id`,
        [play_date, event_title, notes, Boolean(include_cover)]
      );
      const repertorioId = repRes.rows[0].id;

      for (let i = 0; i < cifra_ids.length; i += 1) {
        await client.query(
          `INSERT INTO repertorio_itens (repertorio_id, cifra_id, position)
          VALUES ($1, $2, $3)`,
          [repertorioId, Number(cifra_ids[i]), i + 1]
        );
      }

      await client.query('COMMIT');
      return getRepertorioById(repertorioId);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  const db = getSqliteDb();
  db.exec('BEGIN');
  try {
    const repResult = db
      .prepare('INSERT INTO repertorios (play_date, event_title, notes, include_cover) VALUES (?, ?, ?, ?)')
      .run(play_date, event_title, notes, include_cover ? 1 : 0);
    const repertorioId = Number(repResult.lastInsertRowid);

    const insertItem = db.prepare(
      'INSERT INTO repertorio_itens (repertorio_id, cifra_id, position) VALUES (?, ?, ?)'
    );
    cifra_ids.forEach((cid, idx) => {
      insertItem.run(repertorioId, Number(cid), idx + 1);
    });

    db.exec('COMMIT');
    return getRepertorioById(repertorioId);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

async function listRepertorios(limit = 30) {
  await initDb();

  if (isPostgres) {
    const pool = buildPgPool();
    const repRes = await pool.query(
      `SELECT id, play_date, event_title, notes, include_cover, created_at
      FROM repertorios
      ORDER BY play_date DESC, id DESC
      LIMIT $1`,
      [Number(limit)]
    );
    const reps = repRes.rows;
    if (reps.length === 0) return [];

    const repIds = reps.map((r) => r.id);
    const itemsRes = await pool.query(
      `SELECT ri.repertorio_id, ri.position, c.id, c.name, c.artist, c.musical_key, c.type, c.page_count
      FROM repertorio_itens ri
      INNER JOIN cifras c ON c.id = ri.cifra_id
      WHERE ri.repertorio_id = ANY($1::int[])
      ORDER BY ri.repertorio_id, ri.position ASC`,
      [repIds]
    );

    const itemsByRep = new Map();
    for (const row of itemsRes.rows) {
      if (!itemsByRep.has(row.repertorio_id)) itemsByRep.set(row.repertorio_id, []);
      itemsByRep.get(row.repertorio_id).push({
        position: row.position,
        id: row.id,
        name: row.name,
        artist: row.artist,
        musical_key: row.musical_key,
        type: row.type,
        page_count: row.page_count,
      });
    }

    return reps.map((rep) => ({
      ...rep,
      include_cover: Boolean(rep.include_cover),
      items: itemsByRep.get(rep.id) || [],
    }));
  }

  const db = getSqliteDb();
  const reps = db
    .prepare(
      `SELECT id, play_date, event_title, notes, include_cover, created_at
      FROM repertorios
      ORDER BY play_date DESC, id DESC
      LIMIT ?`
    )
    .all(Number(limit));

  const itemStmt = db.prepare(`
    SELECT ri.position, c.id, c.name, c.artist, c.musical_key, c.type, c.page_count
    FROM repertorio_itens ri
    INNER JOIN cifras c ON c.id = ri.cifra_id
    WHERE ri.repertorio_id = ?
    ORDER BY ri.position ASC
  `);

  return reps.map((rep) => ({
    ...rep,
    include_cover: Boolean(rep.include_cover),
    items: itemStmt.all(rep.id),
  }));
}

async function getRepertorioById(id) {
  await initDb();

  if (isPostgres) {
    const pool = buildPgPool();
    const repRes = await pool.query(
      `SELECT id, play_date, event_title, notes, include_cover, created_at
      FROM repertorios
      WHERE id = $1`,
      [Number(id)]
    );
    const rep = repRes.rows[0];
    if (!rep) return null;

    const itemsRes = await pool.query(
      `SELECT ri.position, c.id, c.name, c.artist, c.musical_key, c.type, c.page_count
      FROM repertorio_itens ri
      INNER JOIN cifras c ON c.id = ri.cifra_id
      WHERE ri.repertorio_id = $1
      ORDER BY ri.position ASC`,
      [rep.id]
    );

    return {
      ...rep,
      include_cover: Boolean(rep.include_cover),
      items: itemsRes.rows,
    };
  }

  const db = getSqliteDb();
  const rep = db
    .prepare('SELECT id, play_date, event_title, notes, include_cover, created_at FROM repertorios WHERE id = ?')
    .get(Number(id));
  if (!rep) return null;

  const items = db
    .prepare(
      `SELECT ri.position, c.id, c.name, c.artist, c.musical_key, c.type, c.page_count
      FROM repertorio_itens ri
      INNER JOIN cifras c ON c.id = ri.cifra_id
      WHERE ri.repertorio_id = ?
      ORDER BY ri.position ASC`
    )
    .all(rep.id);

  return {
    ...rep,
    include_cover: Boolean(rep.include_cover),
    items,
  };
}

async function deleteRepertorio(id) {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query('DELETE FROM repertorios WHERE id = $1', [Number(id)]);
    return res.rowCount > 0;
  }
  const result = getSqliteDb().prepare('DELETE FROM repertorios WHERE id = ?').run(Number(id));
  return result.changes > 0;
}

async function getStats() {
  await initDb();

  if (isPostgres) {
    const pool = buildPgPool();
    const cifraRes = await pool.query(`
      SELECT
        COUNT(*)::int AS total,
        COALESCE(SUM(CASE WHEN type = 'text' THEN 1 ELSE 0 END), 0)::int AS text_count,
        COALESCE(SUM(CASE WHEN type = 'pdf' THEN 1 ELSE 0 END), 0)::int AS pdf_count
      FROM cifras
    `);
    const repRes = await pool.query('SELECT COUNT(*)::int AS total FROM repertorios');
    const c = cifraRes.rows[0];
    return {
      total_cifras: c.total || 0,
      text_cifras: c.text_count || 0,
      pdf_cifras: c.pdf_count || 0,
      total_repertorios: repRes.rows[0].total || 0,
    };
  }

  const db = getSqliteDb();
  const cifraStats = db
    .prepare(
      `SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN type = 'text' THEN 1 ELSE 0 END) AS text_count,
        SUM(CASE WHEN type = 'pdf' THEN 1 ELSE 0 END) AS pdf_count
      FROM cifras`
    )
    .get();
  const repStats = db.prepare('SELECT COUNT(*) AS total FROM repertorios').get();

  return {
    total_cifras: cifraStats.total || 0,
    text_cifras: cifraStats.text_count || 0,
    pdf_cifras: cifraStats.pdf_count || 0,
    total_repertorios: repStats.total || 0,
  };
}

// ============================================================================
// OPERAÇÕES DE USUÁRIOS / AUTENTICAÇÃO
// ============================================================================

async function countUsers() {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query('SELECT COUNT(*)::int AS total FROM users');
    return res.rows[0].total || 0;
  }
  const row = getSqliteDb().prepare('SELECT COUNT(*) AS total FROM users').get();
  return row ? row.total : 0;
}

async function getUserByUsername(username) {
  await initDb();
  const norm = String(username || '').trim().toLowerCase();
  if (!norm) return null;

  if (isPostgres) {
    const res = await buildPgPool().query(
      'SELECT id, username, display_name, password_hash, role, created_at FROM users WHERE username = $1',
      [norm]
    );
    return res.rows[0] || null;
  }
  return (
    getSqliteDb()
      .prepare('SELECT id, username, display_name, password_hash, role, created_at FROM users WHERE username = ?')
      .get(norm) || null
  );
}

async function getUserById(id) {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query(
      'SELECT id, username, display_name, role, created_at FROM users WHERE id = $1',
      [Number(id)]
    );
    return res.rows[0] || null;
  }
  return (
    getSqliteDb()
      .prepare('SELECT id, username, display_name, role, created_at FROM users WHERE id = ?')
      .get(Number(id)) || null
  );
}

async function listUsers() {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query(
      'SELECT id, username, display_name, role, created_at FROM users ORDER BY id ASC'
    );
    return res.rows;
  }
  return getSqliteDb()
    .prepare('SELECT id, username, display_name, role, created_at FROM users ORDER BY id ASC')
    .all();
}

async function createUser({ username, display_name = '', password_hash, role = 'member' }) {
  await initDb();
  const norm = String(username || '').trim().toLowerCase();
  const safeRole = role === 'admin' ? 'admin' : 'member';

  if (isPostgres) {
    const res = await buildPgPool().query(
      `INSERT INTO users (username, display_name, password_hash, role)
      VALUES ($1, $2, $3, $4)
      RETURNING id, username, display_name, role, created_at`,
      [norm, display_name.trim() || norm, password_hash, safeRole]
    );
    return res.rows[0];
  }

  const result = getSqliteDb()
    .prepare(
      `INSERT INTO users (username, display_name, password_hash, role)
      VALUES (?, ?, ?, ?)`
    )
    .run(norm, display_name.trim() || norm, password_hash, safeRole);
  return getUserById(Number(result.lastInsertRowid));
}

async function updateUserPassword(id, newPasswordHash) {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query('UPDATE users SET password_hash = $1 WHERE id = $2', [
      newPasswordHash,
      Number(id),
    ]);
    return res.rowCount > 0;
  }
  const res = getSqliteDb()
    .prepare('UPDATE users SET password_hash = ? WHERE id = ?')
    .run(newPasswordHash, Number(id));
  return res.changes > 0;
}

async function deleteUser(id) {
  await initDb();
  if (isPostgres) {
    const res = await buildPgPool().query('DELETE FROM users WHERE id = $1', [Number(id)]);
    return res.rowCount > 0;
  }
  const res = getSqliteDb().prepare('DELETE FROM users WHERE id = ?').run(Number(id));
  return res.changes > 0;
}

module.exports = {
  ALLOWED_KEYS,
  isPostgres,
  normalizeText,
  initDb,
  listCifras,
  getCifraById,
  getCifrasByIds,
  findCifraByNormalizedName,
  createCifra,
  updateCifra,
  deleteCifra,
  saveRepertorio,
  listRepertorios,
  getRepertorioById,
  deleteRepertorio,
  getStats,
  countUsers,
  getUserByUsername,
  getUserById,
  listUsers,
  createUser,
  updateUserPassword,
  deleteUser,
};
