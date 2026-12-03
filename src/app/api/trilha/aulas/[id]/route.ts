import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import {
    CONCLUSOES_NA_TELA, LIMITE_ARQUIVO_BYTES, LIMITE_TOTAL_BYTES, embedDoVideo, funcoesDoModulo, lerFuncaoTrilha, liberaAoConcluir, rotuloDaAula,
    type Conclusao, type TipoArquivo,
} from '@/lib/trilha';
import {
    ErroTrilha, exigirLogin, apagarDoBucket, aulaPorId, caminhosDasAulas, espacoUsado, exigirGestor, lerId, lerTexto, lerTextoDaAula, linkAssinado,
    moduloParaMim, modulosDoProjeto, quemSou, responderErro, type LinhaArquivo,
} from '@/lib/trilhaServidor';
import { htmlDaAula } from '@/lib/textoAula';

type Contexto = { params: Promise<{ id: string }> };

async function idDaAula(ctx: Contexto) {
    const id = lerId((await ctx.params).id);
    if (!id) throw new ErroTrilha(404, 'Aula não encontrada');
    return id;
}

// GET ?trilha=sdr[&como=time] → a aula, com conteúdo, materiais (links assinados de 1 h), a lista do módulo e o que a pessoa fez
export async function GET(request: Request, ctx: Contexto) {
    try {
        const user = await exigirLogin();
        const idAula = await idDaAula(ctx);
        const busca = new URL(request.url).searchParams;
        const pedida = lerFuncaoTrilha(busca.get('trilha'));
        const aula = await aulaPorId(idAula);
        const eu = await quemSou(user, aula.id_projeto);
        const modulos = await modulosDoProjeto(aula.id_projeto, eu.id_usuario);
        const visto = moduloParaMim(modulos, aula.id_modulo, eu, pedida, busca.get('como') === 'time');
        if (!visto) throw new ErroTrilha(404, 'Esta aula não está na sua trilha');
        if (!visto.acessivel) throw new ErroTrilha(403, `Esta aula ${liberaAoConcluir(visto.modulo.tituloAnterior).replace(/^Libera/, 'libera')}`);

        const [listaRes, arquivosRes] = await Promise.all([
            supabase.from('trilha_aulas').select('id_aula, titulo, conclusao, ordem, trilha_arquivos(tipo, principal)').eq('id_modulo', aula.id_modulo),
            supabase.from('trilha_arquivos').select('id_arquivo, id_aula, principal, nome, tipo, url, storage_path, tamanho_bytes, ordem').eq('id_aula', idAula),
        ]);
        if (listaRes.error) throw listaRes.error;
        if (arquivosRes.error) throw arquivosRes.error;
        const lista = ((listaRes.data || []) as unknown as { id_aula: number; titulo: string; conclusao: Conclusao; ordem: number; trilha_arquivos: { tipo: TipoArquivo; principal: boolean }[] }[])
            .sort((a, b) => a.ordem - b.ordem || a.id_aula - b.id_aula);
        const ids = lista.map(a => a.id_aula);

        const { data: prog, error: e3 } = await supabase.from('trilha_progresso').select('id_aula').eq('id_usuario', eu.id_usuario).in('id_aula', ids);
        if (e3) throw e3;
        const feitas = new Set((prog || []).map(p => p.id_aula));

        const arquivos = ((arquivosRes.data || []) as LinhaArquivo[]).sort((a, b) => a.ordem - b.ordem || a.id_arquivo - b.id_arquivo);
        const comLink = async (a: LinhaArquivo) => ({
            id_arquivo: a.id_arquivo,
            nome: a.nome,
            tipo: a.tipo,
            tamanho_bytes: a.tamanho_bytes,
            externo: !a.storage_path,
            // conteúdo principal abre na tela; material baixa com o nome original
            url: a.storage_path ? await linkAssinado(a.storage_path, a.principal ? undefined : a.nome) : a.url,
            embed: a.url && a.tipo === 'video' ? embedDoVideo(a.url) : null,
        });
        const principalLinha = arquivos.find(a => a.principal);
        const [principal, materiais, usados] = await Promise.all([
            principalLinha ? comLink(principalLinha) : Promise.resolve(null),
            Promise.all(arquivos.filter(a => !a.principal).map(comLink)),
            eu.gestor ? espacoUsado() : Promise.resolve(null),
        ]);

        const posicao = ids.indexOf(idAula);
        const funcoesMod = funcoesDoModulo(visto.modulo);
        return NextResponse.json({
            eu: { id_usuario: eu.id_usuario, gestor: eu.gestor, souMembro: eu.fazTrilha.some(f => funcoesMod.includes(f)) },
            trilha: visto.trilha,
            modulo: { id_modulo: visto.modulo.id_modulo, titulo: visto.modulo.titulo },
            aula: {
                id_aula: aula.id_aula,
                titulo: aula.titulo,
                // HTML limpo de novo na hora de mostrar; texto antigo (sem formatação) vira parágrafos
                texto: htmlDaAula(aula.texto),
                conclusao: aula.conclusao,
                feita: feitas.has(idAula),
                numero: posicao + 1,
                total: ids.length,
                rotulo: rotuloDaAula(aula.conclusao, principalLinha?.tipo ?? null),
            },
            principal,
            materiais,
            lista: lista.map(a => ({
                id_aula: a.id_aula,
                titulo: a.titulo,
                rotulo: rotuloDaAula(a.conclusao, a.trilha_arquivos.find(x => x.principal)?.tipo ?? null),
                feita: feitas.has(a.id_aula),
            })),
            anterior: posicao > 0 ? ids[posicao - 1] : null,
            proxima: posicao >= 0 && posicao < ids.length - 1 ? ids[posicao + 1] : null,
            uso: usados === null ? null : { usados, limite: LIMITE_TOTAL_BYTES, limiteArquivo: LIMITE_ARQUIVO_BYTES },
        });
    } catch (e) {
        return responderErro(e, 'Erro ao carregar a aula');
    }
}

// PATCH { titulo?, texto? (HTML do editor), conclusao? } (só Admin/Expert)
export async function PATCH(request: Request, ctx: Contexto) {
    try {
        const user = await exigirLogin();
        const idAula = await idDaAula(ctx);
        const aula = await aulaPorId(idAula);
        exigirGestor(await quemSou(user, aula.id_projeto));
        const body = await request.json().catch(() => ({}));
        const update: Record<string, unknown> = {};
        if ('titulo' in body) update.titulo = lerTexto(body.titulo, 'O nome da aula', 160, true);
        if ('texto' in body) update.texto = lerTextoDaAula(body.texto);
        if ('conclusao' in body) {
            if (!CONCLUSOES_NA_TELA.includes(body.conclusao)) throw new ErroTrilha(400, 'Escolha quem marca a aula como concluída');
            update.conclusao = body.conclusao;
        }
        if (Object.keys(update).length === 0) throw new ErroTrilha(400, 'Nada para salvar');
        const { error } = await supabase.from('trilha_aulas').update(update).eq('id_aula', idAula);
        if (error) throw error;
        return NextResponse.json({ ok: true });
    } catch (e) {
        return responderErro(e, 'Erro ao salvar a aula');
    }
}

// DELETE → apaga a aula, os arquivos dela (banco e bucket) e o progresso (só Admin/Expert)
export async function DELETE(_request: Request, ctx: Contexto) {
    try {
        const user = await exigirLogin();
        const idAula = await idDaAula(ctx);
        const aula = await aulaPorId(idAula);
        exigirGestor(await quemSou(user, aula.id_projeto));
        const caminhos = await caminhosDasAulas([idAula]);
        const { error } = await supabase.from('trilha_aulas').delete().eq('id_aula', idAula);
        if (error) throw error;
        const arquivosApagados = await apagarDoBucket(caminhos);
        return NextResponse.json({ ok: true, arquivosApagados });
    } catch (e) {
        return responderErro(e, 'Erro ao excluir a aula');
    }
}
