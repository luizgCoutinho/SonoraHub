-- Execute este script no SQL Editor do seu projeto Supabase (gratuito)

-- 1. Tabela principal de músicas, fonogramas (ISRC/titulares) e plataformas
CREATE TABLE IF NOT EXISTS public.tracks (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  genre TEXT,
  duration_sec INTEGER DEFAULT 0,
  audio_sha256 TEXT NOT NULL,
  audio_url TEXT,
  cover_url TEXT,
  status TEXT DEFAULT 'DISTRIBUTED',
  phonogram JSONB,
  distributions JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 2. Ativar Row Level Security (cada artista só vê e edita suas próprias músicas)
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Artista vê suas próprias músicas"
  ON public.tracks FOR SELECT
  USING (auth.uid() = user_id);

CREATE POLICY "Artista cria suas próprias músicas"
  ON public.tracks FOR INSERT
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Artista edita suas próprias músicas"
  ON public.tracks FOR UPDATE
  USING (auth.uid() = user_id);

CREATE POLICY "Artista remove suas próprias músicas"
  ON public.tracks FOR DELETE
  USING (auth.uid() = user_id);

-- 3. Bucket de Storage para arquivos de áudio e capas
INSERT INTO storage.buckets (id, name, public)
VALUES ('sonorahub-media', 'sonorahub-media', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Upload autenticado na própria pasta"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'sonorahub-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "Leitura pública das capas e previews"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'sonorahub-media');

CREATE POLICY "Remoção dos próprios arquivos"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (
    bucket_id = 'sonorahub-media'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
