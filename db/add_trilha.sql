-- Trilha (área de membros): Trilha › Módulo › Aula (pedido em 2026-12-03).
-- Rodar no SQL Editor do Supabase ANTES de publicar o código da Trilha.
-- Só cria tabelas e um bucket novos: nada do que já existe muda. Pode rodar de novo sem estragar nada.
--
-- Todo acesso passa pelas rotas /api/trilha (chave do servidor), que conferem quem é Admin/Expert.
-- Por isso as tabelas ficam com RLS ligado e sem política: pela chave pública do navegador não dá
-- para ler nem gravar nada nelas.

-- 1. Módulos, um conjunto por projeto.
--    Cada trilha (SDR, Closer) tem a sua ordem: ordem_sdr preenchida = o módulo aparece na trilha do SDR,
--    naquela posição; vazia = não aparece. Assim um módulo que vale para os dois pode ficar em posições
--    diferentes em cada trilha, e mudar a ordem numa trilha não mexe na outra.
CREATE TABLE IF NOT EXISTS public.trilha_modulos (
    id_modulo SERIAL PRIMARY KEY,
    id_projeto INTEGER NOT NULL REFERENCES public.projetos(id_projeto) ON DELETE CASCADE,
    titulo TEXT NOT NULL CHECK (btrim(titulo) <> ''),
    descricao TEXT,
    cor_capa TEXT NOT NULL DEFAULT '#60A5FA' CHECK (cor_capa ~ '^#[0-9A-Fa-f]{6}$'),
    ordem_sdr INTEGER,
    ordem_closer INTEGER,
    -- true: só libera depois de concluir o módulo anterior da mesma trilha; false: liberado desde o começo
    libera_apos_anterior BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT trilha_modulos_quem_ve CHECK (ordem_sdr IS NOT NULL OR ordem_closer IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS idx_trilha_modulos_projeto ON public.trilha_modulos(id_projeto);

-- 2. Aulas de cada módulo
CREATE TABLE IF NOT EXISTS public.trilha_aulas (
    id_aula SERIAL PRIMARY KEY,
    id_modulo INTEGER NOT NULL REFERENCES public.trilha_modulos(id_modulo) ON DELETE CASCADE,
    titulo TEXT NOT NULL CHECK (btrim(titulo) <> ''),
    texto TEXT,
    -- Quem marca a aula como concluída: o próprio membro, o líder (Admin/Expert) depois de conferir,
    -- ou o CRM quando bater um número ('crm' fica preparado; ainda não aparece na tela)
    conclusao TEXT NOT NULL DEFAULT 'membro' CHECK (conclusao IN ('membro', 'lider', 'crm')),
    ordem INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_trilha_aulas_modulo ON public.trilha_aulas(id_modulo, ordem);

-- 3. Arquivos e links de cada aula. principal = conteúdo principal da aula (no máximo um por aula);
--    os outros são os materiais para baixar.
--    Vídeo entra só como link (YouTube não listado, Vimeo, Drive, Loom). PDF, imagem, áudio e planilha
--    vão para o bucket privado 'trilha' (storage_path); tamanho_bytes soma o espaço usado (1 GB no plano grátis).
CREATE TABLE IF NOT EXISTS public.trilha_arquivos (
    id_arquivo SERIAL PRIMARY KEY,
    id_aula INTEGER NOT NULL REFERENCES public.trilha_aulas(id_aula) ON DELETE CASCADE,
    principal BOOLEAN NOT NULL DEFAULT FALSE,
    nome TEXT NOT NULL CHECK (btrim(nome) <> ''),
    tipo TEXT NOT NULL CHECK (tipo IN ('video', 'pdf', 'imagem', 'audio', 'planilha', 'link')),
    url TEXT,
    storage_path TEXT UNIQUE,
    tamanho_bytes BIGINT CHECK (tamanho_bytes IS NULL OR tamanho_bytes >= 0),
    ordem INTEGER NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    -- ou é link, ou é arquivo no bucket
    CONSTRAINT trilha_arquivos_link_ou_arquivo CHECK ((url IS NULL) <> (storage_path IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_trilha_arquivos_aula ON public.trilha_arquivos(id_aula, ordem);
CREATE UNIQUE INDEX IF NOT EXISTS trilha_arquivos_um_principal ON public.trilha_arquivos(id_aula) WHERE principal;

-- 4. Progresso: a aula está feita para a pessoa se existe a linha.
--    Por id_usuario (nunca nome: há pessoas com nomes iguais). concluida_por = quem marcou
--    (a própria pessoa, ou o Admin/Expert nas aulas que o líder confere).
CREATE TABLE IF NOT EXISTS public.trilha_progresso (
    id_usuario INTEGER NOT NULL REFERENCES public.usuarios(id_usuario) ON DELETE CASCADE,
    id_aula INTEGER NOT NULL REFERENCES public.trilha_aulas(id_aula) ON DELETE CASCADE,
    concluida_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    concluida_por INTEGER REFERENCES public.usuarios(id_usuario) ON DELETE SET NULL,
    PRIMARY KEY (id_usuario, id_aula)
);
CREATE INDEX IF NOT EXISTS idx_trilha_progresso_aula ON public.trilha_progresso(id_aula);

-- 5. RLS ligado e sem política: só as rotas do servidor leem e gravam
ALTER TABLE public.trilha_modulos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trilha_aulas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trilha_arquivos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trilha_progresso ENABLE ROW LEVEL SECURITY;

-- 6. Bucket privado para os arquivos da trilha: até 50 MB por arquivo (limite do plano grátis),
--    só PDF, imagem, áudio e planilha. Sem vídeo. Quem baixa recebe um link assinado que expira.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'trilha', 'trilha', FALSE, 52428800,
    ARRAY[
        'application/pdf',
        'image/png', 'image/jpeg', 'image/webp', 'image/gif',
        'audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/webm',
        'text/csv', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ]
)
ON CONFLICT (id) DO UPDATE
SET public = FALSE, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;

-- A API do Supabase passa a enxergar as tabelas novas na hora
NOTIFY pgrst, 'reload schema';

-- Conferência (o resultado que aparece no fim): 4, 4 e "privado, 50 MB"
SELECT 'tabelas da trilha' AS conferencia, count(*)::text AS resultado
FROM information_schema.tables
WHERE table_schema = 'public' AND table_name IN ('trilha_modulos', 'trilha_aulas', 'trilha_arquivos', 'trilha_progresso')
UNION ALL
SELECT 'tabelas com RLS ligado', count(*)::text
FROM pg_tables
WHERE schemaname = 'public' AND tablename IN ('trilha_modulos', 'trilha_aulas', 'trilha_arquivos', 'trilha_progresso') AND rowsecurity
UNION ALL
SELECT 'bucket trilha', COALESCE(
    (SELECT CASE WHEN public THEN 'PÚBLICO (errado)' ELSE 'privado' END || ', ' || (file_size_limit / 1048576)::text || ' MB'
     FROM storage.buckets WHERE id = 'trilha'),
    'não foi criado');
