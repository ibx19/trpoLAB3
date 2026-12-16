const fs = require('fs');
const path = require('path');
const sql = require('mssql');
const bcrypt = require('bcryptjs');

const DEFAULT_PASSWORD_HASH = bcrypt.hashSync('Pass12345!', 10);

const INITIAL_DATA = {
  accounts: [
    {
      id: '11111111-1111-4111-8111-111111111101',
      email: 'user@example.com',
      password_hash: DEFAULT_PASSWORD_HASH,
      full_name: 'Иванова Анна',
      role: 'USER',
      email_confirmed: true,
      is_logged_in: false,
      is_blocked: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    },
    {
      id: '11111111-1111-4111-8111-111111111102',
      email: 'operator@example.com',
      password_hash: DEFAULT_PASSWORD_HASH,
      full_name: 'Петрова Мария',
      role: 'OPERATOR',
      email_confirmed: true,
      is_logged_in: false,
      is_blocked: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    },
    {
      id: '11111111-1111-4111-8111-111111111103',
      email: 'admin@example.com',
      password_hash: DEFAULT_PASSWORD_HASH,
      full_name: 'Смирнов Алексей',
      role: 'ADMIN',
      email_confirmed: true,
      is_logged_in: false,
      is_blocked: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    }
  ],
  titles: [
    {
      id: '22222222-2222-4222-8222-222222222201',
      title: 'Интерстеллар',
      content_type: 'MOVIE',
      genre: 'Фантастика',
      release_year: 2014,
      description: 'Научно-фантастический фильм о космической экспедиции сквозь червоточину.',
      created_at: new Date().toISOString()
    },
    {
      id: '22222222-2222-4222-8222-222222222202',
      title: 'Очень странные дела',
      content_type: 'SERIES',
      genre: 'Фантастика',
      release_year: 2016,
      description: 'Мистический сериал о событиях в небольшом городке Хоукинс в 1980-х годах.',
      created_at: new Date().toISOString()
    },
    {
      id: '22222222-2222-4222-8222-222222222203',
      title: 'Начало',
      content_type: 'MOVIE',
      genre: 'Триллер',
      release_year: 2010,
      description: 'Фантастический триллер о проникновении в сны для кражи и внедрения идей.',
      created_at: new Date().toISOString()
    }
  ],
  watchlist_entries: [
    {
      id: '33333333-3333-4333-8333-333333333301',
      account_id: '11111111-1111-4111-8111-111111111101',
      title_id: '22222222-2222-4222-8222-222222222201',
      status: 'WATCHED',
      rating: 9,
      review: 'Отличный фильм с сильной музыкой и сюжетом.',
      created_at: new Date().toISOString()
    },
    {
      id: '33333333-3333-4333-8333-333333333302',
      account_id: '11111111-1111-4111-8111-111111111101',
      title_id: '22222222-2222-4222-8222-222222222202',
      status: 'WATCHING',
      rating: null,
      review: null,
      created_at: new Date().toISOString()
    },
    {
      id: '33333333-3333-4333-8333-333333333303',
      account_id: '11111111-1111-4111-8111-111111111101',
      title_id: '22222222-2222-4222-8222-222222222203',
      status: 'PLANNED',
      rating: null,
      review: null,
      created_at: new Date().toISOString()
    }
  ]
};

const DATA_FILE = path.join(__dirname, 'data.json');

let pool = null;
let useFileFallback = false;

function loadFileStore() {
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify(INITIAL_DATA, null, 2), 'utf8');
  }
  return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
}

function saveFileStore(store) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
}

async function initDb() {
  if (process.env.STORAGE_MODE === 'file') {
    useFileFallback = true;
    loadFileStore();
    console.log('[DB] Включён файловый режим хранения (data.json)');
    return;
  }

const config = {
    server: process.env.DB_SERVER || 'localhost',
    port: Number(process.env.DB_PORT) || 1433,
    database: process.env.DB_NAME || 'WatchListDB',
    user: process.env.DB_USER || 'sa',
    password: process.env.DB_PASSWORD || 'YourStrong@Passw0rd',
    options: {
      encrypt: false,
      trustServerCertificate: true
    },
    connectionTimeout: 5000
  };

  try {
    pool = await sql.connect(config);
    // Синхронизируем валидный bcrypt-хэш для сидовых аккаунтов при старте
    await pool.request()
      .input('hash', sql.NVarChar(255), DEFAULT_PASSWORD_HASH)
      .query("UPDATE watchlist.accounts SET password_hash = @hash WHERE email IN ('user@example.com', 'operator@example.com', 'admin@example.com')");
    console.log('[DB] Успешное подключение к MS SQL Server (WatchListDB)');
  } catch (err) {
    console.warn('[DB] Не удалось подключиться к MS SQL Server (' + err.message + '). Переключение на резервное файловое хранилище (data.json).');
    useFileFallback = true;
    loadFileStore();
  }
}

function normalizeAccount(row) {
  if (!row) return null;
  return {
    id: String(row.id).toLowerCase(),
    email: row.email,
    password_hash: row.password_hash,
    full_name: row.full_name,
    role: row.role,
    email_confirmed: Boolean(row.email_confirmed),
    is_logged_in: Boolean(row.is_logged_in),
    is_blocked: Boolean(row.is_blocked),
    created_at: row.created_at,
    updated_at: row.updated_at
  };
}

function normalizeTitle(row) {
  if (!row) return null;
  return {
    id: String(row.id).toLowerCase(),
    title: row.title,
    contentType: row.content_type,
    genre: row.genre,
    releaseYear: Number(row.release_year),
    description: row.description || null
  };
}

function normalizeEntry(row) {
  if (!row) return null;
  return {
    id: String(row.id).toLowerCase(),
    accountId: String(row.account_id).toLowerCase(),
    titleId: String(row.title_id).toLowerCase(),
    status: row.status,
    rating: row.rating !== null && row.rating !== undefined ? Number(row.rating) : null,
    review: row.review || null
  };
}

const db = {
  isFileMode: () => useFileFallback,

  // --- ACCOUNTS ---
  async findAccountById(id) {
    if (useFileFallback) {
      const store = loadFileStore();
      return normalizeAccount(store.accounts.find(a => a.id.toLowerCase() === id.toLowerCase()));
    }
    const res = await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .query('SELECT * FROM watchlist.accounts WHERE id = @id');
    return normalizeAccount(res.recordset[0]);
  },

  async findAccountByEmail(email) {
    const norm = email.trim().toLowerCase();
    if (useFileFallback) {
      const store = loadFileStore();
      return normalizeAccount(store.accounts.find(a => a.email.toLowerCase() === norm));
    }
    const res = await pool.request()
      .input('email', sql.NVarChar(320), norm)
      .query('SELECT * FROM watchlist.accounts WHERE email = @email');
    return normalizeAccount(res.recordset[0]);
  },

  async createAccount({ id, email, passwordHash, fullName, role = 'USER', emailConfirmed = false }) {
    const normEmail = email.trim().toLowerCase();
    if (useFileFallback) {
      const store = loadFileStore();
      const acc = {
        id,
        email: normEmail,
        password_hash: passwordHash,
        full_name: fullName,
        role,
        email_confirmed: emailConfirmed,
        is_logged_in: false,
        is_blocked: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      };
      store.accounts.push(acc);
      saveFileStore(store);
      return normalizeAccount(acc);
    }
    await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .input('email', sql.NVarChar(320), normEmail)
      .input('password_hash', sql.NVarChar(255), passwordHash)
      .input('full_name', sql.NVarChar(200), fullName)
      .input('role', sql.NVarChar(16), role)
      .input('email_confirmed', sql.Bit, emailConfirmed ? 1 : 0)
      .query(`INSERT INTO watchlist.accounts (id, email, password_hash, full_name, role, email_confirmed)
              VALUES (@id, @email, @password_hash, @full_name, @role, @email_confirmed)`);
    return this.findAccountById(id);
  },

  async updateAccount(id, fields) {
    if (useFileFallback) {
      const store = loadFileStore();
      const idx = store.accounts.findIndex(a => a.id.toLowerCase() === id.toLowerCase());
      if (idx === -1) return null;
      store.accounts[idx] = { ...store.accounts[idx], ...fields, updated_at: new Date().toISOString() };
      saveFileStore(store);
      return normalizeAccount(store.accounts[idx]);
    }
    const req = pool.request().input('id', sql.UniqueIdentifier, id);
    const updates = ['updated_at = SYSUTCDATETIME()'];
    if (fields.email_confirmed !== undefined) {
      req.input('email_confirmed', sql.Bit, fields.email_confirmed ? 1 : 0);
      updates.push('email_confirmed = @email_confirmed');
    }
    if (fields.is_logged_in !== undefined) {
      req.input('is_logged_in', sql.Bit, fields.is_logged_in ? 1 : 0);
      updates.push('is_logged_in = @is_logged_in');
    }
    if (fields.is_blocked !== undefined) {
      req.input('is_blocked', sql.Bit, fields.is_blocked ? 1 : 0);
      updates.push('is_blocked = @is_blocked');
    }
    if (fields.password_hash !== undefined) {
      req.input('password_hash', sql.NVarChar(255), fields.password_hash);
      updates.push('password_hash = @password_hash');
    }
    if (fields.full_name !== undefined) {
      req.input('full_name', sql.NVarChar(200), fields.full_name);
      updates.push('full_name = @full_name');
    }
    await req.query(`UPDATE watchlist.accounts SET ${updates.join(', ')} WHERE id = @id`);
    return this.findAccountById(id);
  },

  async listAccountsByRole(role) {
    if (useFileFallback) {
      const store = loadFileStore();
      return store.accounts.filter(a => a.role === role).map(normalizeAccount);
    }
    const res = await pool.request()
      .input('role', sql.NVarChar(16), role)
      .query('SELECT * FROM watchlist.accounts WHERE role = @role ORDER BY created_at ASC');
    return res.recordset.map(normalizeAccount);
  },

  // --- TITLES ---
  async listTitles({ search, genre, type }) {
    if (useFileFallback) {
      const store = loadFileStore();
      let items = store.titles.map(normalizeTitle);
      if (type) items = items.filter(t => t.contentType === type.toUpperCase());
      if (genre) items = items.filter(t => t.genre.toLowerCase().includes(genre.toLowerCase()));
      if (search) items = items.filter(t => t.title.toLowerCase().includes(search.toLowerCase()));
      return items;
    }
    const req = pool.request();
    const where = ['1=1'];
    if (type) {
      req.input('type', sql.NVarChar(10), type.toUpperCase());
      where.push('content_type = @type');
    }
    if (genre) {
      req.input('genre', sql.NVarChar(100), `%${genre}%`);
      where.push('genre LIKE @genre');
    }
    if (search) {
      req.input('search', sql.NVarChar(250), `%${search}%`);
      where.push('title LIKE @search');
    }
    const res = await req.query(`SELECT * FROM watchlist.titles WHERE ${where.join(' AND ')} ORDER BY created_at ASC`);
    return res.recordset.map(normalizeTitle);
  },

  async findTitleById(id) {
    if (useFileFallback) {
      const store = loadFileStore();
      return normalizeTitle(store.titles.find(t => t.id.toLowerCase() === id.toLowerCase()));
    }
    const res = await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .query('SELECT * FROM watchlist.titles WHERE id = @id');
    return normalizeTitle(res.recordset[0]);
  },

  async createTitle({ id, title, contentType, genre, releaseYear, description }) {
    if (useFileFallback) {
      const store = loadFileStore();
      const item = {
        id,
        title,
        content_type: contentType,
        genre,
        release_year: releaseYear,
        description: description || null,
        created_at: new Date().toISOString()
      };
      store.titles.push(item);
      saveFileStore(store);
      return normalizeTitle(item);
    }
    await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .input('title', sql.NVarChar(250), title)
      .input('content_type', sql.NVarChar(10), contentType)
      .input('genre', sql.NVarChar(100), genre)
      .input('release_year', sql.SmallInt, releaseYear)
      .input('description', sql.NVarChar(sql.MAX), description || null)
      .query(`INSERT INTO watchlist.titles (id, title, content_type, genre, release_year, description)
              VALUES (@id, @title, @content_type, @genre, @release_year, @description)`);
    return this.findTitleById(id);
  },

  async updateTitle(id, fields) {
    if (useFileFallback) {
      const store = loadFileStore();
      const idx = store.titles.findIndex(t => t.id.toLowerCase() === id.toLowerCase());
      if (idx === -1) return null;
      if (fields.title !== undefined) store.titles[idx].title = fields.title;
      if (fields.contentType !== undefined) store.titles[idx].content_type = fields.contentType;
      if (fields.genre !== undefined) store.titles[idx].genre = fields.genre;
      if (fields.releaseYear !== undefined) store.titles[idx].release_year = fields.releaseYear;
      if (fields.description !== undefined) store.titles[idx].description = fields.description;
      saveFileStore(store);
      return normalizeTitle(store.titles[idx]);
    }
    const req = pool.request().input('id', sql.UniqueIdentifier, id);
    const updates = [];
    if (fields.title !== undefined) {
      req.input('title', sql.NVarChar(250), fields.title);
      updates.push('title = @title');
    }
    if (fields.contentType !== undefined) {
      req.input('content_type', sql.NVarChar(10), fields.contentType);
      updates.push('content_type = @content_type');
    }
    if (fields.genre !== undefined) {
      req.input('genre', sql.NVarChar(100), fields.genre);
      updates.push('genre = @genre');
    }
    if (fields.releaseYear !== undefined) {
      req.input('release_year', sql.SmallInt, fields.releaseYear);
      updates.push('release_year = @release_year');
    }
    if (fields.description !== undefined) {
      req.input('description', sql.NVarChar(sql.MAX), fields.description);
      updates.push('description = @description');
    }
    if (updates.length > 0) {
      await req.query(`UPDATE watchlist.titles SET ${updates.join(', ')} WHERE id = @id`);
    }
    return this.findTitleById(id);
  },

  async deleteTitle(id) {
    if (useFileFallback) {
      const store = loadFileStore();
      const prevLen = store.titles.length;
      store.titles = store.titles.filter(t => t.id.toLowerCase() !== id.toLowerCase());
      store.watchlist_entries = store.watchlist_entries.filter(w => w.title_id.toLowerCase() !== id.toLowerCase());
      saveFileStore(store);
      return store.titles.length < prevLen;
    }
    const res = await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .query('DELETE FROM watchlist.titles WHERE id = @id');
    return res.rowsAffected[0] > 0;
  },

  // --- WATCHLIST ---
  async listWatchlist(accountId, status) {
    if (useFileFallback) {
      const store = loadFileStore();
      let items = store.watchlist_entries.filter(w => w.account_id.toLowerCase() === accountId.toLowerCase());
      if (status) items = items.filter(w => w.status === status.toUpperCase());
      return items.map(normalizeEntry);
    }
    const req = pool.request().input('account_id', sql.UniqueIdentifier, accountId);
    let query = 'SELECT * FROM watchlist.watchlist_entries WHERE account_id = @account_id';
    if (status) {
      req.input('status', sql.NVarChar(20), status.toUpperCase());
      query += ' AND status = @status';
    }
    query += ' ORDER BY created_at ASC';
    const res = await req.query(query);
    return res.recordset.map(normalizeEntry);
  },

  async findWatchlistById(id) {
    if (useFileFallback) {
      const store = loadFileStore();
      return normalizeEntry(store.watchlist_entries.find(w => w.id.toLowerCase() === id.toLowerCase()));
    }
    const res = await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .query('SELECT * FROM watchlist.watchlist_entries WHERE id = @id');
    return normalizeEntry(res.recordset[0]);
  },

  async findWatchlistByAccountAndTitle(accountId, titleId) {
    if (useFileFallback) {
      const store = loadFileStore();
      return normalizeEntry(store.watchlist_entries.find(
        w => w.account_id.toLowerCase() === accountId.toLowerCase() && w.title_id.toLowerCase() === titleId.toLowerCase()
      ));
    }
    const res = await pool.request()
      .input('account_id', sql.UniqueIdentifier, accountId)
      .input('title_id', sql.UniqueIdentifier, titleId)
      .query('SELECT * FROM watchlist.watchlist_entries WHERE account_id = @account_id AND title_id = @title_id');
    return normalizeEntry(res.recordset[0]);
  },

  async createWatchlistEntry({ id, accountId, titleId, status, rating, review }) {
    if (useFileFallback) {
      const store = loadFileStore();
      const entry = {
        id,
        account_id: accountId,
        title_id: titleId,
        status,
        rating: rating !== undefined ? rating : null,
        review: review !== undefined ? review : null,
        created_at: new Date().toISOString()
      };
      store.watchlist_entries.push(entry);
      saveFileStore(store);
      return normalizeEntry(entry);
    }
    await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .input('account_id', sql.UniqueIdentifier, accountId)
      .input('title_id', sql.UniqueIdentifier, titleId)
      .input('status', sql.NVarChar(20), status)
      .input('rating', sql.SmallInt, rating !== undefined ? rating : null)
      .input('review', sql.NVarChar(sql.MAX), review !== undefined ? review : null)
      .query(`INSERT INTO watchlist.watchlist_entries (id, account_id, title_id, status, rating, review)
              VALUES (@id, @account_id, @title_id, @status, @rating, @review)`);
    return this.findWatchlistById(id);
  },

  async updateWatchlistEntry(id, fields) {
    if (useFileFallback) {
      const store = loadFileStore();
      const idx = store.watchlist_entries.findIndex(w => w.id.toLowerCase() === id.toLowerCase());
      if (idx === -1) return null;
      if (fields.status !== undefined) store.watchlist_entries[idx].status = fields.status;
      if (fields.rating !== undefined) store.watchlist_entries[idx].rating = fields.rating;
      if (fields.review !== undefined) store.watchlist_entries[idx].review = fields.review;
      saveFileStore(store);
      return normalizeEntry(store.watchlist_entries[idx]);
    }
    const req = pool.request().input('id', sql.UniqueIdentifier, id);
    const updates = [];
    if (fields.status !== undefined) {
      req.input('status', sql.NVarChar(20), fields.status);
      updates.push('status = @status');
    }
    if (fields.rating !== undefined) {
      req.input('rating', sql.SmallInt, fields.rating);
      updates.push('rating = @rating');
    }
    if (fields.review !== undefined) {
      req.input('review', sql.NVarChar(sql.MAX), fields.review);
      updates.push('review = @review');
    }
    if (updates.length > 0) {
      await req.query(`UPDATE watchlist.watchlist_entries SET ${updates.join(', ')} WHERE id = @id`);
    }
    return this.findWatchlistById(id);
  },

  async deleteWatchlistEntry(id) {
    if (useFileFallback) {
      const store = loadFileStore();
      const prevLen = store.watchlist_entries.length;
      store.watchlist_entries = store.watchlist_entries.filter(w => w.id.toLowerCase() !== id.toLowerCase());
      saveFileStore(store);
      return store.watchlist_entries.length < prevLen;
    }
    const res = await pool.request()
      .input('id', sql.UniqueIdentifier, id)
      .query('DELETE FROM watchlist.watchlist_entries WHERE id = @id');
    return res.rowsAffected[0] > 0;
  }
};

module.exports = { initDb, db };
