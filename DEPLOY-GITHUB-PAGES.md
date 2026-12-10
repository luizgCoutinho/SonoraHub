# Como Hospedar o SonoraHub Grátis no GitHub Pages + Supabase

Com esta configuração, sua plataforma terá **login por e-mail/senha ou Google**, **salvamento permanente em banco PostgreSQL** e **armazenamento de arquivos de áudio e capas na nuvem**, rodando gratuitamente no GitHub Pages.

## Passo 1 — Criar o projeto no Supabase (Grátis)

1. Crie uma conta gratuita no Supabase e clique em **New Project**.
2. Abra **SQL Editor** no menu lateral, cole todo o conteúdo do arquivo `supabase/schema.sql` e clique em **Run**.
3. Para habilitar login com Google: vá em **Authentication → Providers → Google**, ative o provedor e cole seu Client ID/Secret do Google Cloud (e adicione a URL do seu GitHub Pages em **Authentication → URL Configuration → Redirect URLs**).

## Passo 2 — Colar as chaves no `docs/index.html`

1. No Supabase, vá em **Project Settings → API** e copie:
   - `Project URL`
   - `anon public` key
2. Abra o arquivo `docs/index.html` e preencha no topo do `<script>`:
   ```js
   const SUPABASE_CONFIG = {
     url: "https://SEU-PROJETO.supabase.co",
     anonKey: "SUA_CHAVE_ANON_PUBLICA"
   };
   ```

## Passo 3 — Publicar no GitHub Pages

1. Suba toda esta pasta para um repositório no **GitHub**.
2. No repositório, acesse **Settings → Pages**.
3. Em **Build and deployment → Source**, selecione **Deploy from a branch**, escolha a branch `main` e a pasta `/docs`, e clique em **Save**.
4. Em poucos segundos seu site estará no ar em `https://seu-usuario.github.io/seu-repositorio/`.
