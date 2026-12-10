# SonoraHub — Upload de Músicas, Registro de Fonograma & Distribuição Streaming

Plataforma fullstack API-First que integra **upload de áudio master**, **registro de fonograma (ISRC + prova de anterioridade SHA-256 + splits de titulares)** e **distribuição para DSPs (Spotify, Apple Music, Deezer, YouTube Music, Tidal, Amazon Music)** no mesmo fluxo, já modelada nos endpoints públicos da **LabelGrid API**.

## Estrutura do Projeto

- `backend/server.js` — API REST Node.js + Express + Multer + SQLite com rotas alinhadas ao padrão LabelGrid (`/api/public/me`, `/api/public/releases`, `/api/public/releases/:id/validate`, `/api/public/releases/:id/distribute`, `/api/public/releases/:id/delivery-status`).
- `backend/providers/labelgridAdapter.js` — Cliente oficial com autenticação `Authorization: Bearer <TOKEN>` para conectar ao Sandbox ou Produção da LabelGrid.
- `backend/db.js` — Schema SQLite (`tracks`, `phonograms`, `rights_holders`, `distributions`).
- `.env.example` — Variáveis de ambiente para virada de chave (`DISTRIBUTION_MODE`, `LABELGRID_BASE_URL`, `LABELGRID_API_TOKEN`).
- `public/index.html` — Interface Web responsiva pronta para o artista.
- `public/manifest.json` e `capacitor.config.json` — Base pronta para PWA e empacotamento iOS/Android.
- `shared/apiClient.ts` — SDK TypeScript reutilizável entre Web e App Mobile.

## Como Rodar Localmente (Modo Simulador)

```bash
npm install
npm start
# API e Web disponíveis em http://localhost:3333
```

## Virada de Chave para LabelGrid (Sandbox ou Produção)

1. Copie `.env.example` para `.env`.
2. Altere apenas 3 variáveis:
   ```env
   DISTRIBUTION_MODE=labelgrid
   LABELGRID_BASE_URL=https://api.labelgrid.com/api/public
   LABELGRID_API_TOKEN=seu_bearer_token_aqui
   ```
3. Reinicie o servidor (`npm start`). As rotas de validação, distribuição e status passam a consumir a LabelGrid automaticamente.
"# SonoraHub" 
"# SonoraHub" 
