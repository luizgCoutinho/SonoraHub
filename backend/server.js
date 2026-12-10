const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const multer = require('multer');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { run, get, all } = require('./db');
const { LabelGridAdapter } = require('./providers/labelgridAdapter');

const app = express();
const PORT = process.env.PORT || 3333;
const DISTRIBUTION_MODE = (process.env.DISTRIBUTION_MODE || 'mock').toLowerCase();

const labelGrid = new LabelGridAdapter({
  baseUrl: process.env.LABELGRID_BASE_URL || 'https://api.labelgrid.com/api/public',
  apiToken: process.env.LABELGRID_API_TOKEN || ''
});

function useLiveLabelGrid() {
  return DISTRIBUTION_MODE === 'labelgrid' && labelGrid.isConfigured();
}

const AUDIO_DIR = path.join(__dirname, '..', 'uploads', 'audio');
const COVER_DIR = path.join(__dirname, '..', 'uploads', 'covers');
fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(COVER_DIR, { recursive: true });

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, '..', 'public')));
app.use('/uploads', express.static(path.join(__dirname, '..', 'uploads')));

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'audio') cb(null, AUDIO_DIR);
    else if (file.fieldname === 'cover') cb(null, COVER_DIR);
    else cb(new Error('Campo de arquivo inválido'));
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    cb(null, `${Date.now()}-${uuidv4().slice(0, 8)}${ext}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 150 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.fieldname === 'audio') {
      const allowed = ['.wav', '.flac', '.mp3', '.m4a', '.ogg'];
      const ext = path.extname(file.originalname).toLowerCase();
      return allowed.includes(ext)
        ? cb(null, true)
        : cb(new Error('Formato de áudio não suportado. Use WAV, FLAC ou MP3.'));
    }
    if (file.fieldname === 'cover') {
      const allowed = ['.jpg', '.jpeg', '.png', '.webp'];
      const ext = path.extname(file.originalname).toLowerCase();
      return allowed.includes(ext)
        ? cb(null, true)
        : cb(new Error('Formato de capa inválido. Use JPG, PNG ou WEBP.'));
    }
    cb(null, false);
  }
});

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function generateISRC(country = 'BR', producerCode = 'SHB', year = 26, seq = 1) {
  const cc = country.toUpperCase().slice(0, 2);
  const pc = producerCode.toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(3, 'X').slice(0, 3);
  const yy = String(year).slice(-2).padStart(2, '0');
  const nn = String(seq).padStart(5, '0');
  return `${cc}-${pc}-${yy}-${nn}`;
}

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    service: 'SonoraHub API',
    distribution_mode: useLiveLabelGrid() ? 'labelgrid' : 'mock',
    labelgrid_base_url: labelGrid.baseUrl,
    version: '1.1.0',
    timestamp: new Date().toISOString()
  });
});

// ============================================================================
// ROTAS ALINHADAS AO SCHEMA PÚBLICO DA LABELGRID (/api/public/*)
// Documentação: https://api.labelgrid.com/docs/api
// ============================================================================

app.get('/api/public/me', async (req, res) => {
  try {
    if (useLiveLabelGrid()) {
      return res.json(await labelGrid.getAccountInfo());
    }
    res.json({
      id: 'local-sandbox-account',
      name: 'SonoraHub Local Sandbox',
      mode: 'mock',
      terms_acceptance: { required: false, grace_until: null }
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

app.get('/api/public/releases', async (req, res) => {
  try {
    if (useLiveLabelGrid()) {
      return res.json(await labelGrid.listReleases());
    }
    const tracks = await all('SELECT * FROM tracks ORDER BY created_at DESC');
    res.json({ data: tracks });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

app.post('/api/public/releases', async (req, res) => {
  try {
    if (useLiveLabelGrid()) {
      return res.status(201).json(await labelGrid.createRelease(req.body));
    }
    const { title, artist, release_date, genre = 'Pop', language = 'pt-BR', explicit = false } = req.body;
    if (!title || !artist) {
      return res.status(400).json({ message: 'title e artist são obrigatórios.' });
    }
    const id = uuidv4();
    const createdAt = new Date().toISOString();
    await run(
      `INSERT INTO tracks (id, title, artist, genre, language, explicit, audio_filename, audio_mime, audio_size, audio_sha256, duration_sec, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'pending-upload.wav', 'audio/wav', 0, ?, 0, 'UPLOADED', ?)`,
      [id, title, artist, genre, language, explicit ? 1 : 0, crypto.randomBytes(32).toString('hex'), createdAt]
    );
    res.status(201).json({
      id,
      title,
      artist,
      release_date: release_date || createdAt.slice(0, 10),
      status: 'draft',
      created_at: createdAt
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

app.post('/api/public/releases/:release/validate', async (req, res) => {
  try {
    if (useLiveLabelGrid()) {
      return res.json(await labelGrid.validateRelease(req.params.release));
    }
    const track = await get('SELECT * FROM tracks WHERE id = ?', [req.params.release]);
    if (!track) return res.status(404).json({ message: 'Release não encontrado.' });

    const phonogram = await get('SELECT * FROM phonograms WHERE track_id = ?', [track.id]);
    const errors = [];
    if (!phonogram) errors.push('ISRC / Fonograma ainda não registrado para este release.');
    if (!track.audio_sha256) errors.push('Arquivo de áudio master ausente.');

    res.json({
      valid: errors.length === 0,
      errors
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

app.post('/api/public/releases/:release/distribute', async (req, res) => {
  try {
    if (useLiveLabelGrid()) {
      return res.json(await labelGrid.distributeRelease(req.params.release, req.body.outlets || []));
    }
    const track = await get('SELECT * FROM tracks WHERE id = ?', [req.params.release]);
    if (!track) return res.status(404).json({ message: 'Release não encontrado.' });
    const phonogram = await get('SELECT * FROM phonograms WHERE track_id = ?', [track.id]);
    if (!phonogram) return res.status(400).json({ message: 'Registre o fonograma (ISRC) antes de distribuir.' });

    const outlets = Array.isArray(req.body.outlets) && req.body.outlets.length > 0
      ? req.body.outlets
      : ['Spotify', 'Apple Music', 'Deezer', 'YouTube Music'];
    const now = new Date().toISOString();
    const ddexPackageId = `DDEX-ERN43-${phonogram.isrc.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;

    for (const outlet of outlets) {
      await run(
        `INSERT INTO distributions (id, track_id, dsp_name, release_date, record_label, ddex_package_id, delivery_status, submitted_at)
         VALUES (?, ?, ?, ?, 'Independente', ?, 'delivered', ?)`,
        [uuidv4(), track.id, outlet, now.slice(0, 10), ddexPackageId, now]
      );
    }
    await run(`UPDATE tracks SET status = 'DISTRIBUTED' WHERE id = ?`, [track.id]);

    res.json({
      release_id: track.id,
      overall_state: 'in_progress',
      currently_live: false,
      outlets: outlets.map((name) => ({
        outlet: name,
        operation: 'delivery',
        state: 'queued',
        queue_id: ddexPackageId
      }))
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

app.get('/api/public/releases/:release/delivery-status', async (req, res) => {
  try {
    if (useLiveLabelGrid()) {
      return res.json(await labelGrid.getDeliveryStatus(req.params.release));
    }
    const track = await get('SELECT * FROM tracks WHERE id = ?', [req.params.release]);
    if (!track) return res.status(404).json({ message: 'Release não encontrado.' });
    const dists = await all('SELECT * FROM distributions WHERE track_id = ?', [track.id]);

    res.json({
      overall_state: dists.length > 0 ? 'live' : 'not_submitted',
      currently_live: dists.length > 0,
      outlets: dists.map((d) => ({
        outlet: d.dsp_name,
        operation: 'delivery',
        state: 'delivered',
        queue_id: d.ddex_package_id,
        currently_live: true,
        latest_success: {
          operation: 'delivery',
          queue_id: d.ddex_package_id,
          completed_at: d.submitted_at
        }
      }))
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

// ============================================================================
// ROTAS SONORAHUB (UPLOAD MASTER + REGISTRO DE FONOGRAMA + CATÁLOGO)
// ============================================================================

app.post(
  '/api/tracks/upload',
  upload.fields([
    { name: 'audio', maxCount: 1 },
    { name: 'cover', maxCount: 1 }
  ]),
  async (req, res) => {
    try {
      const audioFile = req.files?.audio?.[0];
      if (!audioFile) {
        return res.status(400).json({ error: 'Arquivo de áudio obrigatório.' });
      }

      const coverFile = req.files?.cover?.[0] || null;
      const { title, artist, genre = 'Pop/Eletrônica', language = 'pt-BR', explicit = 'false', duration_sec = '0' } = req.body;

      if (!title || !artist) {
        return res.status(400).json({ error: 'Título da música e nome do artista são obrigatórios.' });
      }

      const audioSha256 = sha256File(audioFile.path);
      const id = uuidv4();
      const createdAt = new Date().toISOString();

      await run(
        `INSERT INTO tracks (id, title, artist, genre, language, explicit, audio_filename, audio_mime, audio_size, audio_sha256, cover_filename, duration_sec, status, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'UPLOADED', ?)`,
        [
          id,
          title.trim(),
          artist.trim(),
          genre,
          language,
          explicit === 'true' || explicit === true ? 1 : 0,
          audioFile.filename,
          audioFile.mimetype,
          audioFile.size,
          audioSha256,
          coverFile ? coverFile.filename : null,
          Number(duration_sec) || 0,
          createdAt
        ]
      );

      const track = await get('SELECT * FROM tracks WHERE id = ?', [id]);
      res.status(201).json({
        message: 'Upload concluído e impressão digital SHA-256 gerada.',
        track
      });
    } catch (err) {
      res.status(500).json({ error: err.message });
    }
  }
);

app.post('/api/phonograms/register', async (req, res) => {
  try {
    const {
      track_id,
      producer_code = 'SHB',
      recording_country = 'BR',
      recording_year = new Date().getFullYear(),
      association = 'ABRAMUS',
      custom_isrc = null,
      rights_holders = []
    } = req.body;

    const track = await get('SELECT * FROM tracks WHERE id = ?', [track_id]);
    if (!track) {
      return res.status(404).json({ error: 'Faixa não encontrada.' });
    }

    if (!Array.isArray(rights_holders) || rights_holders.length === 0) {
      return res.status(400).json({ error: 'Informe ao menos um titular para o fonograma.' });
    }

    const totalSplit = rights_holders.reduce((acc, h) => acc + Number(h.percentage || 0), 0);
    if (Math.abs(totalSplit - 100) > 0.01) {
      return res.status(400).json({
        error: `A soma dos percentuais (splits) deve ser exatamente 100%. Atual: ${totalSplit.toFixed(2)}%`
      });
    }

    const countRow = await get('SELECT COUNT(*) as total FROM phonograms');
    const seq = (countRow?.total || 0) + 1;
    const isrc = custom_isrc || generateISRC(recording_country, producer_code, recording_year, seq);
    const protocolNumber = `FON-${new Date().getFullYear()}-${String(seq).padStart(6, '0')}`;
    const registeredAt = new Date().toISOString();

    const certPayload = JSON.stringify({
      track_id,
      audio_sha256: track.audio_sha256,
      isrc,
      protocolNumber,
      rights_holders,
      registeredAt
    });
    const certificateSha256 = crypto.createHash('sha256').update(certPayload).digest('hex');
    const phonogramId = uuidv4();

    await run(
      `INSERT INTO phonograms (id, track_id, isrc, protocol_number, producer_code, recording_year, recording_country, association, certificate_sha256, registered_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [phonogramId, track_id, isrc, protocolNumber, producer_code, Number(recording_year), recording_country, association, certificateSha256, registeredAt]
    );

    for (const holder of rights_holders) {
      await run(
        `INSERT INTO rights_holders (id, phonogram_id, name, cpf_cnpj, role, percentage)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [uuidv4(), phonogramId, holder.name, holder.cpf_cnpj || '', holder.role, Number(holder.percentage)]
      );
    }

    await run(`UPDATE tracks SET status = 'REGISTERED' WHERE id = ?`, [track_id]);

    const phonogram = await get('SELECT * FROM phonograms WHERE id = ?', [phonogramId]);
    const holders = await all('SELECT * FROM rights_holders WHERE phonogram_id = ?', [phonogramId]);

    res.status(201).json({
      message: 'Fonograma registrado com sucesso.',
      phonogram: { ...phonogram, rights_holders: holders }
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/distribution/submit', async (req, res) => {
  try {
    const {
      track_id,
      dsps = ['Spotify', 'Apple Music', 'Deezer', 'YouTube Music'],
      release_date = new Date().toISOString().slice(0, 10),
      record_label = 'Independente'
    } = req.body;

    const track = await get('SELECT * FROM tracks WHERE id = ?', [track_id]);
    if (!track) return res.status(404).json({ error: 'Faixa não encontrada.' });

    const phonogram = await get('SELECT * FROM phonograms WHERE track_id = ?', [track_id]);
    if (!phonogram) {
      return res.status(400).json({ error: 'Registre o fonograma (ISRC) antes de distribuir para as plataformas.' });
    }

    // Se DISTRIBUTION_MODE=labelgrid e LABELGRID_API_TOKEN estiver configurado, envia via API real
    if (useLiveLabelGrid()) {
      const lgRelease = await labelGrid.createRelease({
        title: track.title,
        artist: track.artist,
        release_date,
        label: record_label,
        genre: track.genre,
        language: track.language,
        explicit: Boolean(track.explicit),
        tracks: [{ title: track.title, isrc: phonogram.isrc }]
      });
      await labelGrid.validateRelease(lgRelease.id);
      const distResult = await labelGrid.distributeRelease(lgRelease.id, dsps);
      await run(`UPDATE tracks SET status = 'DISTRIBUTED' WHERE id = ?`, [track_id]);

      return res.status(201).json({
        mode: 'labelgrid',
        message: 'Release validado e enviado via LabelGrid API.',
        labelgrid_release: lgRelease,
        distribution: distResult
      });
    }

    // Caso contrário, executa o motor local SQLite com o mesmo contrato
    const submittedAt = new Date().toISOString();
    const ddexPackageId = `DDEX-ERN43-${phonogram.isrc.replace(/-/g, '')}-${Date.now().toString().slice(-4)}`;
    const deliveries = [];

    for (const dsp of dsps) {
      const distId = uuidv4();
      await run(
        `INSERT INTO distributions (id, track_id, dsp_name, release_date, record_label, ddex_package_id, delivery_status, submitted_at)
         VALUES (?, ?, ?, ?, ?, ?, 'DELIVERED', ?)`,
        [distId, track_id, dsp, release_date, record_label, ddexPackageId, submittedAt]
      );
      deliveries.push({ id: distId, dsp_name: dsp, delivery_status: 'DELIVERED', ddex_package_id: ddexPackageId });
    }

    await run(`UPDATE tracks SET status = 'DISTRIBUTED' WHERE id = ?`, [track_id]);

    res.status(201).json({
      mode: 'mock',
      message: `Pacote DDEX ${ddexPackageId} enviado para ${dsps.length} plataforma(s) em modo local.`,
      ddex_package_id: ddexPackageId,
      isrc: phonogram.isrc,
      deliveries
    });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message, details: err.details });
  }
});

app.get('/api/tracks', async (req, res) => {
  try {
    const tracks = await all('SELECT * FROM tracks ORDER BY created_at DESC');
    const enriched = await Promise.all(
      tracks.map(async (t) => {
        const phonogram = await get('SELECT * FROM phonograms WHERE track_id = ?', [t.id]);
        const holders = phonogram
          ? await all('SELECT * FROM rights_holders WHERE phonogram_id = ?', [phonogram.id])
          : [];
        const distributions = await all('SELECT * FROM distributions WHERE track_id = ?', [t.id]);
        return {
          ...t,
          explicit: Boolean(t.explicit),
          phonogram: phonogram ? { ...phonogram, rights_holders: holders } : null,
          distributions
        };
      })
    );
    res.json({ tracks: enriched });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/tracks/:id/certificate', async (req, res) => {
  try {
    const track = await get('SELECT * FROM tracks WHERE id = ?', [req.params.id]);
    if (!track) return res.status(404).json({ error: 'Faixa não encontrada.' });

    const phonogram = await get('SELECT * FROM phonograms WHERE track_id = ?', [track.id]);
    if (!phonogram) return res.status(404).json({ error: 'Fonograma ainda não registrado.' });

    const holders = await all('SELECT * FROM rights_holders WHERE phonogram_id = ?', [phonogram.id]);
    res.json({
      certificate_version: '1.0',
      protocol_number: phonogram.protocol_number,
      isrc: phonogram.isrc,
      association: phonogram.association,
      track: {
        title: track.title,
        artist: track.artist,
        genre: track.genre,
        audio_sha256: track.audio_sha256
      },
      rights_holders: holders,
      certificate_sha256: phonogram.certificate_sha256,
      registered_at: phonogram.registered_at
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/tracks/:id', async (req, res) => {
  try {
    const track = await get('SELECT * FROM tracks WHERE id = ?', [req.params.id]);
    if (!track) return res.status(404).json({ error: 'Faixa não encontrada.' });

    const { title, artist, genre, association, isrc, rights_holders, dsps } = req.body;
    await run(
      `UPDATE tracks SET title = ?, artist = ?, genre = ? WHERE id = ?`,
      [title || track.title, artist || track.artist, genre || track.genre, track.id]
    );

    const phonogram = await get('SELECT * FROM phonograms WHERE track_id = ?', [track.id]);
    if (phonogram) {
      if (Array.isArray(rights_holders) && rights_holders.length > 0) {
        const total = rights_holders.reduce((acc, h) => acc + Number(h.percentage || 0), 0);
        if (Math.abs(total - 100) > 0.01) {
          return res.status(400).json({ error: 'A soma dos percentuais deve ser 100%.' });
        }
        await run('DELETE FROM rights_holders WHERE phonogram_id = ?', [phonogram.id]);
        for (const h of rights_holders) {
          await run(
            `INSERT INTO rights_holders (id, phonogram_id, name, cpf_cnpj, role, percentage) VALUES (?, ?, ?, ?, ?, ?)`,
            [uuidv4(), phonogram.id, h.name, h.cpf_cnpj || '', h.role, Number(h.percentage)]
          );
        }
      }
      await run(
        `UPDATE phonograms SET association = ?, isrc = ? WHERE id = ?`,
        [association || phonogram.association, isrc || phonogram.isrc, phonogram.id]
      );
    }

    if (Array.isArray(dsps)) {
      await run('DELETE FROM distributions WHERE track_id = ?', [track.id]);
      const now = new Date().toISOString();
      for (const dsp of dsps) {
        await run(
          `INSERT INTO distributions (id, track_id, dsp_name, release_date, record_label, ddex_package_id, delivery_status, submitted_at)
           VALUES (?, ?, ?, ?, 'Independente', ?, 'DELIVERED', ?)`,
          [uuidv4(), track.id, dsp, now.slice(0, 10), `DDEX-UPD-${Date.now().toString().slice(-4)}`, now]
        );
      }
      await run(`UPDATE tracks SET status = ? WHERE id = ?`, [dsps.length > 0 ? 'DISTRIBUTED' : 'REGISTERED', track.id]);
    }

    res.json({ message: 'Faixa e fonograma atualizados com sucesso.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/tracks/:id', async (req, res) => {
  try {
    const track = await get('SELECT * FROM tracks WHERE id = ?', [req.params.id]);
    if (!track) return res.status(404).json({ error: 'Faixa não encontrada.' });

    if (track.audio_filename) {
      const p = path.join(AUDIO_DIR, track.audio_filename);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
    if (track.cover_filename) {
      const p = path.join(COVER_DIR, track.cover_filename);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }

    await run('DELETE FROM tracks WHERE id = ?', [track.id]);
    res.json({ message: 'Música e registro de fonograma removidos.' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`SonoraHub API (${useLiveLabelGrid() ? 'LabelGrid LIVE' : 'Mock Local'}) rodando em http://localhost:${PORT}`);
});
