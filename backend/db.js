const path = require('path');
const sqlite3 = require('sqlite3').verbose();

const DB_PATH = path.join(__dirname, 'sonorahub.sqlite');
const db = new sqlite3.Database(DB_PATH);

db.serialize(() => {
  db.run(`
    CREATE TABLE IF NOT EXISTS tracks (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      genre TEXT,
      release_type TEXT DEFAULT 'audio',
      spotify_artist_id TEXT,
      apple_artist_id TEXT,
      language TEXT DEFAULT 'pt-BR',
      explicit INTEGER DEFAULT 0,
      audio_filename TEXT NOT NULL,
      audio_mime TEXT,
      audio_size INTEGER,
      audio_sha256 TEXT NOT NULL,
      video_filename TEXT,
      video_sha256 TEXT,
      video_isrc TEXT,
      cover_filename TEXT,
      duration_sec INTEGER DEFAULT 0,
      status TEXT DEFAULT 'UPLOADED',
      created_at TEXT NOT NULL
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS phonograms (
      id TEXT PRIMARY KEY,
      track_id TEXT NOT NULL UNIQUE,
      isrc TEXT NOT NULL UNIQUE,
      protocol_number TEXT NOT NULL UNIQUE,
      producer_code TEXT NOT NULL,
      recording_year INTEGER NOT NULL,
      recording_country TEXT DEFAULT 'BR',
      association TEXT DEFAULT 'ABRAMUS',
      publisher_name TEXT,
      iswc TEXT,
      composers TEXT,
      certificate_sha256 TEXT NOT NULL,
      registered_at TEXT NOT NULL,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS rights_holders (
      id TEXT PRIMARY KEY,
      phonogram_id TEXT NOT NULL,
      name TEXT NOT NULL,
      cpf_cnpj TEXT,
      role TEXT NOT NULL,
      percentage REAL NOT NULL,
      FOREIGN KEY (phonogram_id) REFERENCES phonograms(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS distributions (
      id TEXT PRIMARY KEY,
      track_id TEXT NOT NULL,
      dsp_name TEXT NOT NULL,
      release_date TEXT NOT NULL,
      record_label TEXT DEFAULT 'Independente',
      ddex_package_id TEXT NOT NULL,
      delivery_status TEXT DEFAULT 'QUEUED',
      submitted_at TEXT NOT NULL,
      FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
    )
  `);
});

function run(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) return reject(err);
      resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

function get(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) return reject(err);
      resolve(row);
    });
  });
}

function all(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) return reject(err);
      resolve(rows);
    });
  });
}

module.exports = { db, run, get, all };
