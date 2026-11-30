-- Mais de uma função por colaborador, PARTE 2 (2026-11-29). Rodar DEPOIS de publicar o código novo
-- (a parte 1, db/add_funcoes_usuarios.sql, roda antes).
-- Tira a regra antiga de uma meta só por pessoa e mês (id_usuario, mes, ano). Antes de publicar
-- não pode: o código antigo salva as metas por essa chave.

DO $$
DECLARE r record;
BEGIN
    FOR r IN
        SELECT c.conname
        FROM pg_constraint c
        WHERE c.conrelid = 'public.metas_usuarios'::regclass
          AND c.contype = 'u'
          AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
               FROM pg_attribute a
               WHERE a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)) = ARRAY['ano', 'id_usuario', 'mes']
    LOOP
        EXECUTE format('ALTER TABLE public.metas_usuarios DROP CONSTRAINT %I', r.conname);
    END LOOP;

    FOR r IN
        SELECT i.indexrelid::regclass::text AS indice
        FROM pg_index i
        WHERE i.indrelid = 'public.metas_usuarios'::regclass
          AND i.indisunique AND NOT i.indisprimary
          AND NOT EXISTS (SELECT 1 FROM pg_constraint c WHERE c.conindid = i.indexrelid)
          AND (SELECT array_agg(a.attname::text ORDER BY a.attname)
               FROM pg_attribute a
               WHERE a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)) = ARRAY['ano', 'id_usuario', 'mes']
    LOOP
        EXECUTE format('DROP INDEX %s', r.indice);
    END LOOP;
END $$;
