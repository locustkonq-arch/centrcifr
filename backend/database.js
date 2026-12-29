const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const ALLOWED_KEYS = new Set([
  '',
  'C', 'C#', 'Db', 'D', 'D#', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'A#', 'Bb', 'B',
  'Cm', 'C#m', 'Dbm', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gbm', 'Gm', 'G#m', 'Abm', 'Am', 'A#m', 'Bbm', 'Bm',
]);

let dbInstance = null;

function normalizeText(value) {
  return String(value || '')
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function getDatabasePath() {
  const configured = process.env.DB_PATH || './data/cifras.db';
  return path.isAbsolute(configured)
    ? configured
    : path.resolve(__dirname, configured);
}

function getDb() {
  if (dbInstance) return dbInstance;

  const dbPath = getDatabasePath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });

  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS app_meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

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

  dbInstance = db;
  seedInitialCifrasIfFirstRun(db);
  return dbInstance;
}

function seedInitialCifrasIfFirstRun(db) {
  const checkMeta = db.prepare('SELECT value FROM app_meta WHERE key = ?');
  const alreadySeeded = checkMeta.get('seeded_v2');
  if (alreadySeeded) return;

  const countRow = db.prepare('SELECT COUNT(*) AS total FROM cifras').get();
  if (countRow && countRow.total === 0) {
    const insertCifra = db.prepare(`
      INSERT INTO cifras (
        name, name_normalized, artist, musical_key, bpm, type, content, notes, page_count
      ) VALUES (?, ?, ?, ?, ?, 'text', ?, ?, 1)
    `);

    const samples = [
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

    for (const s of samples) {
      insertCifra.run(
        s.name,
        normalizeText(s.name),
        s.artist,
        s.musical_key,
        s.bpm,
        s.content,
        s.notes
      );
    }
  }

  db.prepare('INSERT OR REPLACE INTO app_meta (key, value) VALUES (?, ?)').run('seeded_v2', '1');
}

function listCifras({ q = '', type = '', key = '' } = {}) {
  const db = getDb();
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
  const stmt = db.prepare(`
    SELECT
      id, name, artist, musical_key, bpm, type,
      pdf_filename, pdf_size, page_count, notes,
      created_at, updated_at
    FROM cifras
    ${whereClause}
    ORDER BY name_normalized ASC
  `);

  return stmt.all(...params);
}

function getCifraById(id, { includeBinary = false } = {}) {
  const db = getDb();
  const cols = includeBinary
    ? 'id, name, artist, musical_key, bpm, type, content, pdf_data, pdf_filename, pdf_size, page_count, notes, created_at, updated_at'
    : 'id, name, artist, musical_key, bpm, type, content, pdf_filename, pdf_size, page_count, notes, created_at, updated_at';
  const stmt = db.prepare(`SELECT ${cols} FROM cifras WHERE id = ?`);
  return stmt.get(Number(id)) || null;
}

function getCifrasByIds(ids) {
  if (!Array.isArray(ids) || ids.length === 0) return [];
  const db = getDb();
  const uniqueIds = [...new Set(ids.map((n) => Number(n)).filter((n) => Number.isInteger(n) && n > 0))];
  if (uniqueIds.length === 0) return [];

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const stmt = db.prepare(`
    SELECT
      id, name, artist, musical_key, bpm, type, content,
      pdf_data, pdf_filename, pdf_size, page_count, notes
    FROM cifras
    WHERE id IN (${placeholders})
  `);
  const rows = stmt.all(...uniqueIds);
  const byId = new Map(rows.map((r) => [r.id, r]));

  return ids
    .map((id) => byId.get(Number(id)))
    .filter(Boolean);
}

function findCifraByNormalizedName(name, excludeId = null) {
  const db = getDb();
  const normalized = normalizeText(name);
  if (excludeId !== null) {
    const stmt = db.prepare('SELECT id, name FROM cifras WHERE name_normalized = ? AND id != ?');
    return stmt.get(normalized, Number(excludeId)) || null;
  }
  const stmt = db.prepare('SELECT id, name FROM cifras WHERE name_normalized = ?');
  return stmt.get(normalized) || null;
}

function createCifra(data) {
  const db = getDb();
  const stmt = db.prepare(`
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

function updateCifra(id, data) {
  const db = getDb();
  const existing = getCifraById(id, { includeBinary: true });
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

  const stmt = db.prepare(`
    UPDATE cifras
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
    WHERE id = ?
  `);

  stmt.run(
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
    Number(id)
  );

  return getCifraById(id);
}

function deleteCifra(id) {
  const db = getDb();
  const stmt = db.prepare('DELETE FROM cifras WHERE id = ?');
  const result = stmt.run(Number(id));
  return result.changes > 0;
}

function saveRepertorio({ play_date, event_title = '', notes = '', include_cover = true, cifra_ids = [] }) {
  const db = getDb();
  db.exec('BEGIN');
  try {
    const insertRep = db.prepare(`
      INSERT INTO repertorios (play_date, event_title, notes, include_cover)
      VALUES (?, ?, ?, ?)
    `);
    const repResult = insertRep.run(
      play_date,
      event_title,
      notes,
      include_cover ? 1 : 0
    );
    const repertorioId = Number(repResult.lastInsertRowid);

    const insertItem = db.prepare(`
      INSERT INTO repertorio_itens (repertorio_id, cifra_id, position)
      VALUES (?, ?, ?)
    `);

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

function listRepertorios(limit = 30) {
  const db = getDb();
  const repStmt = db.prepare(`
    SELECT id, play_date, event_title, notes, include_cover, created_at
    FROM repertorios
    ORDER BY play_date DESC, id DESC
    LIMIT ?
  `);
  const reps = repStmt.all(Number(limit));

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

function getRepertorioById(id) {
  const db = getDb();
  const rep = db.prepare(`
    SELECT id, play_date, event_title, notes, include_cover, created_at
    FROM repertorios
    WHERE id = ?
  `).get(Number(id));

  if (!rep) return null;

  const items = db.prepare(`
    SELECT ri.position, c.id, c.name, c.artist, c.musical_key, c.type, c.page_count
    FROM repertorio_itens ri
    INNER JOIN cifras c ON c.id = ri.cifra_id
    WHERE ri.repertorio_id = ?
    ORDER BY ri.position ASC
  `).all(rep.id);

  return {
    ...rep,
    include_cover: Boolean(rep.include_cover),
    items,
  };
}

function deleteRepertorio(id) {
  const db = getDb();
  const stmt = db.prepare('DELETE FROM repertorios WHERE id = ?');
  const result = stmt.run(Number(id));
  return result.changes > 0;
}

function getStats() {
  const db = getDb();
  const cifraStats = db.prepare(`
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN type = 'text' THEN 1 ELSE 0 END) AS text_count,
      SUM(CASE WHEN type = 'pdf' THEN 1 ELSE 0 END) AS pdf_count
    FROM cifras
  `).get();

  const repStats = db.prepare('SELECT COUNT(*) AS total FROM repertorios').get();

  return {
    total_cifras: cifraStats.total || 0,
    text_cifras: cifraStats.text_count || 0,
    pdf_cifras: cifraStats.pdf_count || 0,
    total_repertorios: repStats.total || 0,
  };
}

module.exports = {
  ALLOWED_KEYS,
  normalizeText,
  getDb,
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
};
