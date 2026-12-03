import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { funcoesDe } from '@/lib/funcoes';
import {
    FUNCOES_TRILHA, colunaOrdem, ehCorCapa, funcoesDoModulo, lerFuncaoTrilha,
    type Conclusao, type FuncaoTrilha, type TipoArquivo,
} from '@/lib/trilha';
import {
    ErroTrilha, exigirLogin, apagarDoBucket, caminhosDasAulas, exigirGestor, lerId, lerTexto, moduloParaMim,
    moduloPorId, modulosDoProjeto, quemSou, responderErro,
} from '@/lib/trilhaServidor';

type Contexto = { params: Promise<{ id: string }> };

async function idDoModulo(ctx: Contexto) {
    const id = lerId((await ctx.params).id);
    if (!id) throw new ErroTrilha(404, 'Módulo não encontrado');
    return id;
}

// GET ?trilha=sdr[&como=time] → o módulo, as aulas (com o que a pessoa fez) e, para Admin/Expert, o progresso do time
export async function GET(request: Request, ctx: Contexto) {
    try {
        const user = await exigirLogin();
        const idModulo = await idDoModulo(ctx);
        const busca = new URL(request.url).searchParams;
        const pedida = lerFuncaoTrilha(busca.get('trilha'));
        const base = await moduloPorId(idModulo);
        const eu = await quemSou(user, base.id_projeto);
        const modulos = await modulosDoProjeto(base.id_projeto, eu.id_usuario);
        const visto = moduloParaMim(modulos, idModulo, eu, pedida, busca.get('como') === 'time');
        if (!visto) throw new ErroTrilha(404, 'Este módulo não está na sua trilha');
        const { modulo, trilha, acessivel } = visto;
        const funcoesMod = funcoesDoModulo(modulo);

        const { data: aulasDb, error } = await supabase
            .from('trilha_aulas')
            .select('id_aula, titulo, conclusao, ordem, trilha_arquivos(tipo, principal)')
            .eq('id_modulo', idModulo);
        if (error) throw error;
        const aulas = ((aulasDb || []) as unknown as { id_aula: number; titulo: string; conclusao: Conclusao; ordem: number; trilha_arquivos: { tipo: TipoArquivo; principal: boolean }[] }[])
            .sort((a, b) => a.ordem - b.ordem || a.id_aula - b.id_aula);
        const idsAulas = aulas.map(a => a.id_aula);

        // Progresso: o da pessoa; para Admin/Expert, o de todos (time)
        let progresso: { id_usuario: number; id_aula: number }[] = [];
        if (idsAulas.length) {
            let q = supabase.from('trilha_progresso').select('id_usuario, id_aula').in('id_aula', idsAulas);
            if (!eu.gestor) q = q.eq('id_usuario', eu.id_usuario);
            const { data, error: e2 } = await q;
            if (e2) throw e2;
            progresso = data || [];
        }
        const minhas = new Set(progresso.filter(p => p.id_usuario === eu.id_usuario).map(p => p.id_aula));

        let time: { id_usuario: number; nome: string; funcoes: FuncaoTrilha[]; feitas: number[] }[] | null = null;
        if (eu.gestor) {
            const { data: pessoas, error: e3 } = await supabase
                .from('usuarios')
                .select('id_usuario, nome, tipo, funcoes')
                .eq('id_projeto', base.id_projeto)
                .eq('ativo', true);
            if (e3) throw e3;
            time = (pessoas || [])
                .map(p => ({ id_usuario: p.id_usuario as number, nome: p.nome as string, funcoes: FUNCOES_TRILHA.filter(f => funcoesDe(p).includes(f) && funcoesMod.includes(f)) }))
                .filter(p => p.funcoes.length > 0)
                .map(p => ({ ...p, feitas: progresso.filter(x => x.id_usuario === p.id_usuario).map(x => x.id_aula) }))
                .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
        }

        return NextResponse.json({
            eu: { id_usuario: eu.id_usuario, gestor: eu.gestor, fazTrilha: eu.fazTrilha },
            trilha,
            modulo: {
                id_modulo: modulo.id_modulo,
                numero: modulo.numero,
                titulo: modulo.titulo,
                descricao: modulo.descricao,
                cor_capa: modulo.cor_capa,
                funcoes: funcoesMod,
                libera_apos_anterior: modulo.libera_apos_anterior,
                rascunho: modulo.rascunho,
                concluido: modulo.concluido,
                bloqueado: modulo.bloqueado,
                numeroAnterior: modulo.numeroAnterior,
                total_aulas: modulo.total_aulas,
                feitas: modulo.feitas,
                proxima_aula: modulo.proxima_aula,
                acessivel,
                // a pessoa faz esta trilha (pode marcar as próprias aulas)
                souMembro: eu.fazTrilha.some(f => funcoesMod.includes(f)),
            },
            aulas: aulas.map(a => ({
                id_aula: a.id_aula,
                titulo: a.titulo,
                conclusao: a.conclusao,
                tipoPrincipal: a.trilha_arquivos.find(x => x.principal)?.tipo ?? null,
                materiais: a.trilha_arquivos.filter(x => !x.principal).length,
                feita: minhas.has(a.id_aula),
            })),
            time,
        });
    } catch (e) {
        return responderErro(e, 'Erro ao carregar o módulo');
    }
}

// PATCH { titulo?, descricao?, cor_capa?, funcoes?, libera_apos_anterior? } (só Admin/Expert)
export async function PATCH(request: Request, ctx: Contexto) {
    try {
        const user = await exigirLogin();
        const idModulo = await idDoModulo(ctx);
        const base = await moduloPorId(idModulo);
        exigirGestor(await quemSou(user, base.id_projeto));
        const body = await request.json().catch(() => ({}));
        const update: Record<string, unknown> = {};

        if ('titulo' in body) update.titulo = lerTexto(body.titulo, 'O nome do módulo', 120, true);
        if ('descricao' in body) update.descricao = lerTexto(body.descricao, 'A descrição', 2000, false);
        if ('cor_capa' in body) {
            if (!ehCorCapa(body.cor_capa)) throw new ErroTrilha(400, 'Cor da capa inválida');
            update.cor_capa = body.cor_capa;
        }
        if ('libera_apos_anterior' in body) update.libera_apos_anterior = body.libera_apos_anterior === true;
        if ('funcoes' in body) {
            const pedidas = Array.isArray(body.funcoes) ? FUNCOES_TRILHA.filter(f => body.funcoes.map((x: unknown) => String(x).toUpperCase()).includes(f)) : [];
            if (pedidas.length === 0) throw new ErroTrilha(400, 'Marque ao menos uma trilha (SDR ou Closer)');
            for (const f of FUNCOES_TRILHA) {
                const col = colunaOrdem(f);
                const atual = base[col];
                if (!pedidas.includes(f)) update[col] = null;
                else if (atual == null) {
                    // Entra no fim da outra trilha
                    const { data, error } = await supabase.from('trilha_modulos').select(col).eq('id_projeto', base.id_projeto)
                        .not(col, 'is', null).order(col, { ascending: false }).limit(1).maybeSingle();
                    if (error) throw error;
                    update[col] = (((data as Record<string, number> | null)?.[col]) ?? 0) + 1;
                }
            }
        }
        if (Object.keys(update).length === 0) throw new ErroTrilha(400, 'Nada para salvar');

        const { error } = await supabase.from('trilha_modulos').update(update).eq('id_modulo', idModulo);
        if (error) throw error;
        return NextResponse.json({ ok: true });
    } catch (e) {
        return responderErro(e, 'Erro ao salvar o módulo');
    }
}

// DELETE → apaga o módulo, as aulas, o progresso e os arquivos do bucket (só Admin/Expert)
export async function DELETE(_request: Request, ctx: Contexto) {
    try {
        const user = await exigirLogin();
        const idModulo = await idDoModulo(ctx);
        const base = await moduloPorId(idModulo);
        exigirGestor(await quemSou(user, base.id_projeto));

        const { data: aulas, error: e1 } = await supabase.from('trilha_aulas').select('id_aula').eq('id_modulo', idModulo);
        if (e1) throw e1;
        const caminhos = await caminhosDasAulas((aulas || []).map(a => a.id_aula));

        const { error } = await supabase.from('trilha_modulos').delete().eq('id_modulo', idModulo);
        if (error) throw error;
        const arquivosApagados = await apagarDoBucket(caminhos);
        return NextResponse.json({ ok: true, arquivosApagados });
    } catch (e) {
        return responderErro(e, 'Erro ao excluir o módulo');
    }
}
