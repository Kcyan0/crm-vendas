import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { colunaOrdem, lerFuncaoTrilha } from '@/lib/trilha';
import { ErroTrilha, exigirLogin, exigirGestor, lerId, moduloPorId, quemSou, responderErro } from '@/lib/trilhaServidor';

const lerIds = (v: unknown): number[] => {
    if (!Array.isArray(v) || v.length === 0) throw new ErroTrilha(400, 'Lista vazia');
    const ids = v.map(lerId);
    if (ids.some(id => id === null) || new Set(ids).size !== ids.length) throw new ErroTrilha(400, 'Lista inválida');
    return ids as number[];
};

/** A lista nova precisa ter exatamente os mesmos itens de hoje (senão alguém mexeu ao mesmo tempo) */
const mesmosItens = (novos: number[], atuais: number[]) =>
    novos.length === atuais.length && atuais.every(id => novos.includes(id));

// PUT { tipo: 'modulos', projectId, funcao, ids } → nova ordem dos módulos numa trilha (a outra trilha não muda)
// PUT { tipo: 'aulas', id_modulo, ids }          → nova ordem das aulas do módulo
export async function PUT(request: Request) {
    try {
        const user = await exigirLogin();
        const body = await request.json().catch(() => ({}));
        const ids = lerIds(body.ids);

        if (body.tipo === 'modulos') {
            const projectId = lerId(body.projectId);
            if (!projectId) throw new ErroTrilha(400, 'Projeto é obrigatório');
            const funcao = lerFuncaoTrilha(body.funcao);
            if (!funcao) throw new ErroTrilha(400, 'Escolha a trilha (SDR ou Closer)');
            const eu = await quemSou(user, projectId);
            exigirGestor(eu);
            const col = colunaOrdem(funcao);
            const { data, error } = await supabase.from('trilha_modulos').select('id_modulo').eq('id_projeto', projectId).not(col, 'is', null);
            if (error) throw error;
            if (!mesmosItens(ids, (data || []).map(m => m.id_modulo))) throw new ErroTrilha(409, 'A trilha mudou enquanto você arrastava. Recarregue a página.');
            const resultados = await Promise.all(ids.map((id, i) =>
                supabase.from('trilha_modulos').update({ [col]: i + 1 }).eq('id_modulo', id).eq('id_projeto', projectId)));
            const falha = resultados.find(r => r.error);
            if (falha?.error) throw falha.error;
            return NextResponse.json({ ok: true });
        }

        if (body.tipo === 'aulas') {
            const idModulo = lerId(body.id_modulo);
            if (!idModulo) throw new ErroTrilha(400, 'Módulo é obrigatório');
            const modulo = await moduloPorId(idModulo);
            exigirGestor(await quemSou(user, modulo.id_projeto));
            const { data, error } = await supabase.from('trilha_aulas').select('id_aula').eq('id_modulo', idModulo);
            if (error) throw error;
            if (!mesmosItens(ids, (data || []).map(a => a.id_aula))) throw new ErroTrilha(409, 'O módulo mudou enquanto você arrastava. Recarregue a página.');
            const resultados = await Promise.all(ids.map((id, i) =>
                supabase.from('trilha_aulas').update({ ordem: i + 1 }).eq('id_aula', id).eq('id_modulo', idModulo)));
            const falha = resultados.find(r => r.error);
            if (falha?.error) throw falha.error;
            return NextResponse.json({ ok: true });
        }

        throw new ErroTrilha(400, 'Tipo inválido');
    } catch (e) {
        return responderErro(e, 'Erro ao salvar a ordem');
    }
}
