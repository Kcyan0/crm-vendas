-- Mais de uma função por colaborador (pedido em 2026-11-29): ex.: SDR e Closer, ou Admin + Closer.
-- Rodar no SQL Editor do Supabase, em duas partes:
--   PARTE 1 (este arquivo): ANTES de publicar o código novo. Só acrescenta; o código antigo continua funcionando.
--   PARTE 2 (add_funcoes_usuarios_parte2.sql): DEPOIS de publicar. Libera duas metas no mesmo mês
--   para quem tem as duas funções.
-- Pode rodar de novo sem estragar nada.

-- 1. usuarios.funcoes: lista de funções. Começa com o tipo de hoje de cada pessoa.
--    O tipo fica (o código novo grava nele a função principal, com Admin/Expert primeiro).
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS funcoes text[];

UPDATE public.usuarios
SET funcoes = ARRAY[COALESCE(tipo, 'SDR')]
WHERE funcoes IS NULL OR cardinality(funcoes) = 0;

-- Quem for salvo pelo código antigo (ou por um script) sem funcoes ganha a do tipo;
-- e quem trocar só o tipo, sem mexer nas funções, fica com a função do tipo novo
CREATE OR REPLACE FUNCTION public.usuarios_funcoes_do_tipo() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF NEW.funcoes IS NULL OR cardinality(NEW.funcoes) = 0 THEN
        NEW.funcoes := ARRAY[COALESCE(NEW.tipo, 'SDR')];
    ELSIF TG_OP = 'UPDATE' THEN
        IF NEW.tipo IS DISTINCT FROM OLD.tipo AND NEW.funcoes IS NOT DISTINCT FROM OLD.funcoes THEN
            NEW.funcoes := ARRAY[COALESCE(NEW.tipo, 'SDR')];
        END IF;
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS usuarios_funcoes_do_tipo ON public.usuarios;
CREATE TRIGGER usuarios_funcoes_do_tipo
    BEFORE INSERT OR UPDATE ON public.usuarios
    FOR EACH ROW EXECUTE FUNCTION public.usuarios_funcoes_do_tipo();

ALTER TABLE public.usuarios ALTER COLUMN funcoes SET NOT NULL;
ALTER TABLE public.usuarios DROP CONSTRAINT IF EXISTS usuarios_funcoes_check;
ALTER TABLE public.usuarios ADD CONSTRAINT usuarios_funcoes_check
    CHECK (cardinality(funcoes) >= 1 AND funcoes <@ ARRAY['SDR', 'CLOSER', 'ADMIN', 'EXPERT']::text[]);

-- 2. metas_usuarios.funcao: cada meta individual é de uma função (SDR ou Closer).
--    As metas de hoje ficam com a função que a pessoa tem hoje.
ALTER TABLE public.metas_usuarios ADD COLUMN IF NOT EXISTS funcao text;

UPDATE public.metas_usuarios m
SET funcao = u.tipo
FROM public.usuarios u
WHERE m.id_usuario = u.id_usuario AND m.funcao IS NULL AND u.tipo IN ('SDR', 'CLOSER');

-- Meta de quem não é SDR nem Closer (em 29/11 não havia nenhuma): fica como Closer, para não se perder
UPDATE public.metas_usuarios SET funcao = 'CLOSER' WHERE funcao IS NULL;

-- Meta gravada pelo código antigo (sem funcao) ganha a função do tipo da pessoa
CREATE OR REPLACE FUNCTION public.metas_usuarios_funcao_do_tipo() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE tipo_da_pessoa text;
BEGIN
    IF NEW.funcao IS NULL THEN
        SELECT u.tipo INTO tipo_da_pessoa FROM public.usuarios u WHERE u.id_usuario = NEW.id_usuario;
        NEW.funcao := CASE WHEN tipo_da_pessoa IN ('SDR', 'CLOSER') THEN tipo_da_pessoa ELSE 'CLOSER' END;
    END IF;
    RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS metas_usuarios_funcao_do_tipo ON public.metas_usuarios;
CREATE TRIGGER metas_usuarios_funcao_do_tipo
    BEFORE INSERT OR UPDATE ON public.metas_usuarios
    FOR EACH ROW EXECUTE FUNCTION public.metas_usuarios_funcao_do_tipo();

ALTER TABLE public.metas_usuarios ALTER COLUMN funcao SET NOT NULL;
ALTER TABLE public.metas_usuarios DROP CONSTRAINT IF EXISTS metas_usuarios_funcao_check;
ALTER TABLE public.metas_usuarios ADD CONSTRAINT metas_usuarios_funcao_check CHECK (funcao IN ('SDR', 'CLOSER'));

-- Uma meta por pessoa, função e mês (o código novo salva por esta chave)
CREATE UNIQUE INDEX IF NOT EXISTS metas_usuarios_usuario_funcao_mes_ano
    ON public.metas_usuarios (id_usuario, funcao, mes, ano);

-- A API do Supabase passa a enxergar as colunas novas na hora
NOTIFY pgrst, 'reload schema';

-- Conferência (o resultado que aparece no fim): as duas primeiras linhas devem dar 0;
-- a terceira é o total de pessoas e a quarta o total de metas, que não mudam
SELECT 'usuarios sem funcoes' AS conferencia, count(*) AS total FROM public.usuarios WHERE funcoes IS NULL OR cardinality(funcoes) = 0
UNION ALL SELECT 'metas sem funcao', count(*) FROM public.metas_usuarios WHERE funcao IS NULL
UNION ALL SELECT 'usuarios (total)', count(*) FROM public.usuarios
UNION ALL SELECT 'metas (total)', count(*) FROM public.metas_usuarios;
