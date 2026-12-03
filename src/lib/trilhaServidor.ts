/**
 * Parte da Trilha que só roda no servidor (rotas /api/trilha): quem é a pessoa, o que ela pode ver
 * e editar, e as consultas. Tudo pela chave do servidor; as tabelas têm RLS sem política.
 * Consultas leves (banco no plano Nano): sem tempo real, sem polling.
 */
import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { usuarioLogado } from '@/lib/supabase/server';
import {
    BUCKET_TRILHA, cadastroDoEmail, trilhasDaPessoa,
    type Conclusao, type FuncaoTrilha, type ModuloBase, type TipoArquivo,
} from '@/lib/trilha';

export { moduloParaMim } from '@/lib/trilha';
import type { Funcao } from '@/lib/funcoes';
import { LIMITE_HTML_AULA, LIMITE_TEXTO_AULA, htmlDaAula, tamanhoVisivel } from '@/lib/textoAula';

export class ErroTrilha extends Error {
    constructor(public status: number, message: string) { super(message); }
}

export function responderErro(e: unknown, contexto: string) {
    if (e instanceof ErroTrilha) return NextResponse.json({ error: e.message }, { status: e.status });
    console.error(`[trilha] ${contexto}:`, e);
    const msg = e instanceof Error ? e.message : typeof e === 'object' && e && 'message' in e ? String((e as { message: unknown }).message) : '';
    return NextResponse.json({ error: msg ? `${contexto}: ${msg}` : contexto }, { status: 500 });
}

export type Eu = {
    id_usuario: number;
    nome: string;
    id_projeto: number;
    gestor: boolean;
    funcoes: Funcao[];
    /** trilhas que a pessoa vê (gestor: as duas) */
    trilhas: FuncaoTrilha[];
    /** trilhas que a pessoa faz como membro (SDR/Closer nas funções dela) */
    fazTrilha: FuncaoTrilha[];
};

type Logado = { email: string };

/** Login antes de tudo: sem ele, nenhuma rota diz nem se o módulo ou a aula existem */
export async function exigirLogin(): Promise<Logado> {
    const user = await usuarioLogado();
    if (!user?.email) throw new ErroTrilha(401, 'Entre no CRM para ver a trilha');
    return { email: user.email };
}

/** A pessoa logada, pelo cadastro ativo dela no projeto. 403 fora do time. */
export async function quemSou(user: Logado, idProjeto: number): Promise<Eu> {
    if (!Number.isInteger(idProjeto) || idProjeto <= 0) throw new ErroTrilha(400, 'Projeto é obrigatório');
    const { data, error } = await supabase
        .from('usuarios')
        .select('id_usuario, nome, email, tipo, funcoes')
        .eq('id_projeto', idProjeto)
        .eq('ativo', true);
    if (error) throw error;
    const u = cadastroDoEmail(data || [], user.email);
    if (!u) throw new ErroTrilha(403, 'Você não está no time deste projeto');
    return { id_usuario: u.id_usuario, nome: u.nome, id_projeto: idProjeto, ...trilhasDaPessoa(u) };
}

export function exigirGestor(eu: Eu) {
    if (!eu.gestor) throw new ErroTrilha(403, 'Só Admin e Expert editam a trilha');
}

export const lerId = (v: unknown) => {
    const n = Number(v);
    return Number.isInteger(n) && n > 0 ? n : null;
};

export function lerTexto(v: unknown, campo: string, max: number, obrigatorio: boolean): string | null {
    const s = typeof v === 'string' ? v.trim() : '';
    if (!s) {
        if (obrigatorio) throw new ErroTrilha(400, `${campo} é obrigatório`);
        return null;
    }
    if (s.length > max) throw new ErroTrilha(400, `${campo} pode ter até ${max} caracteres`);
    return s;
}

/** Texto da aula vindo do editor (PATCH): HTML limpo pela lista fechada de tags, com o tamanho conferido. Sem texto → null */
export function lerTextoDaAula(v: unknown): string | null {
    if (v === null || v === undefined) return null;
    if (typeof v !== 'string') throw new ErroTrilha(400, 'Texto da aula inválido');
    const limpo = htmlDaAula(v);
    if (!limpo) return null;
    const visivel = tamanhoVisivel(limpo);
    if (visivel === 0) return null;
    if (visivel > LIMITE_TEXTO_AULA) throw new ErroTrilha(400, `O texto da aula pode ter até ${LIMITE_TEXTO_AULA} caracteres (tem ${visivel})`);
    if (limpo.length > LIMITE_HTML_AULA) throw new ErroTrilha(400, 'O texto da aula tem formatação demais. Divida em mais de uma aula.');
    return limpo;
}

// ── Consultas ───────────────────────────────────────────────────────────────────

type LinhaModulo = {
    id_modulo: number; id_projeto: number; titulo: string; descricao: string | null; cor_capa: string;
    ordem_sdr: number | null; ordem_closer: number | null; libera_apos_anterior: boolean;
    trilha_aulas: { id_aula: number; ordem: number; trilha_arquivos: { count: number }[] }[];
};

export type ModuloDoProjeto = ModuloBase & {
    id_projeto: number;
    arquivos: number;
    /** aulas na ordem */
    aulas: number[];
    /** primeira aula que a pessoa ainda não fez */
    proxima_aula: number | null;
};

/** Todos os módulos do projeto, com o quanto a pessoa fez de cada (2 consultas) */
export async function modulosDoProjeto(idProjeto: number, idUsuario: number): Promise<ModuloDoProjeto[]> {
    const [mods, prog] = await Promise.all([
        supabase
            .from('trilha_modulos')
            .select('id_modulo, id_projeto, titulo, descricao, cor_capa, ordem_sdr, ordem_closer, libera_apos_anterior, trilha_aulas(id_aula, ordem, trilha_arquivos(count))')
            .eq('id_projeto', idProjeto),
        supabase.from('trilha_progresso').select('id_aula').eq('id_usuario', idUsuario),
    ]);
    if (mods.error) throw mods.error;
    if (prog.error) throw prog.error;
    const feitas = new Set((prog.data || []).map(p => p.id_aula as number));
    return ((mods.data || []) as unknown as LinhaModulo[]).map(m => {
        const aulas = [...(m.trilha_aulas || [])].sort((a, b) => a.ordem - b.ordem || a.id_aula - b.id_aula);
        return {
            id_modulo: m.id_modulo,
            id_projeto: m.id_projeto,
            titulo: m.titulo,
            descricao: m.descricao,
            cor_capa: m.cor_capa,
            ordem_sdr: m.ordem_sdr,
            ordem_closer: m.ordem_closer,
            libera_apos_anterior: m.libera_apos_anterior,
            total_aulas: aulas.length,
            feitas: aulas.filter(a => feitas.has(a.id_aula)).length,
            arquivos: aulas.reduce((s, a) => s + (a.trilha_arquivos?.[0]?.count ?? 0), 0),
            aulas: aulas.map(a => a.id_aula),
            proxima_aula: aulas.find(a => !feitas.has(a.id_aula))?.id_aula ?? null,
        };
    });
}

/** Módulo e projeto dele (para conferir a permissão antes de mexer) */
export async function moduloPorId(idModulo: number) {
    const { data, error } = await supabase
        .from('trilha_modulos')
        .select('id_modulo, id_projeto, titulo, descricao, cor_capa, ordem_sdr, ordem_closer, libera_apos_anterior')
        .eq('id_modulo', idModulo)
        .maybeSingle();
    if (error) throw error;
    if (!data) throw new ErroTrilha(404, 'Módulo não encontrado');
    return data as Omit<ModuloBase, 'total_aulas' | 'feitas'> & { id_projeto: number };
}

export type LinhaAula = { id_aula: number; id_modulo: number; titulo: string; texto: string | null; conclusao: Conclusao; ordem: number };

/** Aula com o projeto do módulo dela */
export async function aulaPorId(idAula: number) {
    const { data, error } = await supabase
        .from('trilha_aulas')
        .select('id_aula, id_modulo, titulo, texto, conclusao, ordem, trilha_modulos(id_projeto)')
        .eq('id_aula', idAula)
        .maybeSingle();
    if (error) throw error;
    if (!data) throw new ErroTrilha(404, 'Aula não encontrada');
    const { trilha_modulos, ...aula } = data as unknown as LinhaAula & { trilha_modulos: { id_projeto: number } | null };
    if (!trilha_modulos) throw new ErroTrilha(404, 'Aula não encontrada');
    return { ...aula, id_projeto: trilha_modulos.id_projeto };
}

export type LinhaArquivo = {
    id_arquivo: number; id_aula: number; principal: boolean; nome: string; tipo: TipoArquivo;
    url: string | null; storage_path: string | null; tamanho_bytes: number | null; ordem: number;
};

// ── Arquivos no bucket ──────────────────────────────────────────────────────────

/** Espaço usado pelos arquivos da trilha (todos os projetos: o 1 GB é do Supabase inteiro) */
export async function espacoUsado(): Promise<number> {
    let total = 0;
    for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase
            .from('trilha_arquivos')
            .select('tamanho_bytes')
            .not('storage_path', 'is', null)
            .order('id_arquivo')
            .range(de, de + 999);
        if (error) throw error;
        for (const r of data || []) total += Number(r.tamanho_bytes) || 0;
        if (!data || data.length < 1000) return total;
    }
}

/** Apaga arquivos do bucket. Falha aqui não desfaz a exclusão no banco: só fica registrado. */
export async function apagarDoBucket(paths: (string | null | undefined)[]) {
    const lista = paths.filter((p): p is string => !!p);
    for (let i = 0; i < lista.length; i += 100) {
        const { error } = await supabase.storage.from(BUCKET_TRILHA).remove(lista.slice(i, i + 100));
        if (error) console.error('[trilha] arquivos que ficaram no bucket:', lista.slice(i, i + 100), error.message);
    }
    return lista.length;
}

/** Caminhos no bucket dos arquivos das aulas indicadas */
export async function caminhosDasAulas(idsAulas: number[]): Promise<string[]> {
    const caminhos: string[] = [];
    for (let i = 0; i < idsAulas.length; i += 200) {
        const { data, error } = await supabase
            .from('trilha_arquivos')
            .select('storage_path')
            .in('id_aula', idsAulas.slice(i, i + 200))
            .not('storage_path', 'is', null);
        if (error) throw error;
        for (const r of data || []) if (r.storage_path) caminhos.push(r.storage_path);
    }
    return caminhos;
}

/** Link assinado de 1 hora; download = nome para baixar com o nome original */
export async function linkAssinado(path: string, download?: string) {
    const { data, error } = await supabase.storage.from(BUCKET_TRILHA).createSignedUrl(path, 60 * 60, download ? { download } : undefined);
    if (error) {
        console.error('[trilha] link assinado:', path, error.message);
        return null;
    }
    return data.signedUrl;
}
