/**
 * Funções de cada colaborador (pedido em 2026-11-29): a mesma pessoa pode ser SDR e Closer, e
 * Admin/Expert (nível de acesso) pode vir junto de SDR/Closer (função), ex.: Admin + Closer.
 *
 * Banco: usuarios.funcoes (text[]), com o tipo antigo copiado (db/add_funcoes_usuarios.sql).
 * usuarios.tipo continua gravado com a função principal (ver tipoPrincipal), para o que ainda
 * lê um valor só: registros de atividade, avisos para Admin/Expert e o filtro antigo do banco.
 */

export const FUNCOES = ['SDR', 'CLOSER', 'ADMIN', 'EXPERT'] as const;
export type Funcao = typeof FUNCOES[number];

export const NOME_FUNCAO: Record<Funcao, string> = { SDR: 'SDR', CLOSER: 'Closer', ADMIN: 'Admin', EXPERT: 'Expert' };

const ehFuncao = (f: unknown): f is Funcao => typeof f === 'string' && (FUNCOES as readonly string[]).includes(f);

/**
 * As funções da pessoa. Lê usuarios.funcoes; sem ela (linha antiga ou banco antes da migração), o tipo.
 * Sempre na ordem de FUNCOES e sem repetir.
 */
export function funcoesDe(u: { funcoes?: unknown; tipo?: string | null } | null | undefined): Funcao[] {
    if (!u) return [];
    const lista = Array.isArray(u.funcoes) && u.funcoes.length > 0 ? u.funcoes : (u.tipo ? [u.tipo] : []);
    const validas = new Set(lista.map(f => String(f).toUpperCase()).filter(ehFuncao));
    return FUNCOES.filter(f => validas.has(f));
}

export const temFuncao = (u: Parameters<typeof funcoesDe>[0], funcao: Funcao) => funcoesDe(u).includes(funcao);

/** Admin ou Expert: vê e mexe em tudo do projeto */
export const ehGestao = (u: Parameters<typeof funcoesDe>[0]) => funcoesDe(u).some(f => f === 'ADMIN' || f === 'EXPERT');

/**
 * O valor de usuarios.tipo para quem tem várias funções: o nível de acesso vem primeiro (Admin, Expert),
 * para o que ainda filtra por tipo continuar achando os gestores; depois Closer e SDR.
 */
export function tipoPrincipal(funcoes: Funcao[]): Funcao {
    for (const f of ['ADMIN', 'EXPERT', 'CLOSER', 'SDR'] as const) if (funcoes.includes(f)) return f;
    return 'SDR';
}

/** Valida as funções que vêm de um formulário: ao menos uma, só as conhecidas. null se não servir. */
export function lerFuncoes(valor: unknown): Funcao[] | null {
    if (!Array.isArray(valor)) return null;
    const validas = new Set(valor.map(f => String(f).toUpperCase()).filter(ehFuncao));
    const lista = FUNCOES.filter(f => validas.has(f));
    return lista.length > 0 ? lista : null;
}

/** "SDR · Closer" */
export const nomesDasFuncoes = (u: Parameters<typeof funcoesDe>[0]) => funcoesDe(u).map(f => NOME_FUNCAO[f]).join(' · ');
