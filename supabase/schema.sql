-- Execute este script no SQL Editor do seu projeto Supabase (gratuito)

-- 1. Tabela principal de músicas, videoclipes, fonogramas (ISRC/titulares), editora e plataformas
CREATE TABLE IF NOT EXISTS public.tracks (
  id TEXT PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  artist TEXT NOT NULL,
  genre TEXT,
  release_type TEXT DEFAULT 'audio',
  spotify_artist_id TEXT,
  apple_artist_id TEXT,
  duration_sec INTEGER DEFAULT 0,
  audio_sha256 TEXT NOT NULL,
  audio_url TEXT,
  cover_url TEXT,
  status TEXT DEFAULT 'DISTRIBUTED',
  phonogram JSONB,
  publishing JSONB,
  video JSONB,
  distributions JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Caso a tabela já exista, garante as novas colunas sem perder dados
ALTER TABLE public.tracks ADD COLUMN IF NOT EXISTS release_type TEXT DEFAULT 'audio';
ALTER TABLE public.tracks ADD COLUMN IF NOT EXISTS spotify_artist_id TEXT;
ALTER TABLE public.tracks ADD COLUMN IF NOT EXISTS apple_artist_id TEXT;
ALTER TABLE public.tracks ADD COLUMN IF NOT EXISTS publishing JSONB;
ALTER TABLE public.tracks ADD COLUMN IF NOT EXISTS video JSONB;

-- 2. Ativar Row Level Security (cada artista só vê e edita suas próprias músicas)
ALTER TABLE public.tracks ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tracks' AND policyname = 'Artista vê suas próprias músicas') THEN
    CREATE POLICY "Artista vê suas próprias músicas" ON public.tracks FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tracks' AND policyname = 'Artista cria suas próprias músicas') THEN
    CREATE POLICY "Artista cria suas próprias músicas" ON public.tracks FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tracks' AND policyname = 'Artista edita suas próprias músicas') THEN
    CREATE POLICY "Artista edita suas próprias músicas" ON public.tracks FOR UPDATE USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'tracks' AND policyname = 'Artista remove suas próprias músicas') THEN
    CREATE POLICY "Artista remove suas próprias músicas" ON public.tracks FOR DELETE USING (auth.uid() = user_id);
  END IF;
END $$;

-- 3. Bucket de Storage para arquivos de áudio, videoclipes e capas
INSERT INTO storage.buckets (id, name, public)
VALUES ('sonorahub-media', 'sonorahub-media', true)
ON CONFLICT (id) DO NOTHING;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'objects' AND policyname = 'Upload autenticado na própria pasta') THEN
    CREATE POLICY "Upload autenticado na própria pasta" ON storage.objects FOR INSERT TO authenticated
      WITH CHECK (bucket_id = 'sonorahub-media' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'objects' AND policyname = 'Leitura pública das capas e previews') THEN
    CREATE POLICY "Leitura pública das capas e previews" ON storage.objects FOR SELECT USING (bucket_id = 'sonorahub-media');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename = 'objects' AND policyname = 'Remoção dos próprios arquivos') THEN
    CREATE POLICY "Remoção dos próprios arquivos" ON storage.objects FOR DELETE TO authenticated
      USING (bucket_id = 'sonorahub-media' AND (storage.foldername(name))[1] = auth.uid()::text);
  END IF;
END $$;
