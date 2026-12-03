import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import supabase from '@/lib/db';
import {
    BUCKET_TRILHA, LIMITE_ARQUIVO_BYTES, LIMITE_TOTAL_BYTES, embedDoVideo, extensaoDe, formatarTamanho, linkSeguro,
    mimeAceito, tipoDoMime,
} from '@/lib/trilha';
import {
    ErroTrilha, exigirLogin, apagarDoBucket, aulaPorId, espacoUsado, exigirGestor, lerId, lerTexto, quemSou, responderErro,
} from '@/lib/trilhaServidor';

/** Pasta da aula no bucket: projeto/módulo/aula */
const pastaDaAula = (a: { id_projeto: number; id_modulo: number; id_aula: number }) => `${a.id_projeto}/${a.id_modulo}/${a.id_aula}/`;

/** Próxima posição dos materiais da aula */
async function proximaOrdem(idAula: number) {
    const { data, error } = await supabase.from('trilha_arquivos').select('ordem').eq('id_aula', idAula)
        .order('ordem', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return (data?.ordem ?? 0) + 1;
}

/** Conteúdo principal novo entra no lugar do antigo (que sai do banco e do bucket) */
async function tirarPrincipalAntigo(idAula: number) {
    const { data, error } = await supabase.from('trilha_arquivos').select('id_arquivo, storage_path').eq('id_aula', idAula).eq('principal', true);
    if (error) throw error;
    if (!data?.length) return;
    const { error: e2 } = await supabase.from('trilha_arquivos').delete().in('id_arquivo', data.map(a => a.id_arquivo));
    if (e2) throw e2;
    await apagarDoBucket(data.map(a => a.storage_path));
}

// Só Admin/Expert. Três passos possíveis:
// { acao: 'link', id_aula, principal, nome?, url }               → link (vídeo do YouTube/Vimeo/Loom/Drive, ou outro link)
// { acao: 'preparar', id_aula, nome, tamanho, mime }             → link de envio assinado: o navegador manda o arquivo
//                                                                   direto ao Supabase (a Vercel não aceita mais de 4,5 MB)
// { acao: 'confirmar', id_aula, principal, nome, path }          → registra o arquivo já enviado (tamanho conferido no bucket)
export async function POST(request: Request) {
    try {
        const user = await exigirLogin();
        const body = await request.json().catch(() => ({}));
        const idAula = lerId(body.id_aula);
        if (!idAula) throw new ErroTrilha(400, 'Aula é obrigatória');
        const aula = await aulaPorId(idAula);
        exigirGestor(await quemSou(user, aula.id_projeto));
        const principal = body.principal === true;

        if (body.acao === 'link') {
            const url = linkSeguro(body.url);
            if (!url) throw new ErroTrilha(400, 'Cole um link completo, começando com https://');
            const video = principal && !!embedDoVideo(url);
            const nome = lerTexto(body.nome, 'O nome do link', 160, false) ?? (video ? 'Vídeo da aula' : new URL(url).hostname.replace(/^www\./, ''));
            if (principal) await tirarPrincipalAntigo(idAula);
            const { data, error } = await supabase
                .from('trilha_arquivos')
                .insert({ id_aula: idAula, principal, nome, tipo: video ? 'video' : 'link', url, ordem: principal ? 0 : await proximaOrdem(idAula) })
                .select('id_arquivo')
                .single();
            if (error) throw error;
            return NextResponse.json({ id_arquivo: data.id_arquivo });
        }

        if (body.acao === 'preparar') {
            const nome = lerTexto(body.nome, 'O nome do arquivo', 200, true)!;
            const mime = mimeAceito(nome, typeof body.mime === 'string' ? body.mime : '');
            if (!mime) throw new ErroTrilha(400, `"${nome}" não é PDF, imagem, áudio nem planilha. Vídeo entra como link.`);
            const tamanho = Number(body.tamanho);
            if (!Number.isFinite(tamanho) || tamanho <= 0) throw new ErroTrilha(400, `"${nome}" está vazio`);
            if (tamanho > LIMITE_ARQUIVO_BYTES) throw new ErroTrilha(400, `"${nome}" tem ${formatarTamanho(tamanho)}; o limite é ${formatarTamanho(LIMITE_ARQUIVO_BYTES)} por arquivo`);
            const usados = await espacoUsado();
            if (usados + tamanho > LIMITE_TOTAL_BYTES) {
                throw new ErroTrilha(400, `Sem espaço: já são ${formatarTamanho(usados)} de ${formatarTamanho(LIMITE_TOTAL_BYTES)}. Apague arquivos antigos ou use link.`);
            }
            const ext = extensaoDe(nome).replace(/[^a-z0-9]/g, '');
            const path = `${pastaDaAula(aula)}${randomUUID()}${ext ? `.${ext}` : ''}`;
            const { data, error } = await supabase.storage.from(BUCKET_TRILHA).createSignedUploadUrl(path);
            if (error) throw error;
            return NextResponse.json({ path: data.path, token: data.token, mime });
        }

        if (body.acao === 'confirmar') {
            const nome = lerTexto(body.nome, 'O nome do arquivo', 200, true)!;
            const path = typeof body.path === 'string' ? body.path : '';
            if (!path.startsWith(pastaDaAula(aula)) || path.includes('..')) throw new ErroTrilha(400, 'Arquivo inválido');
            const { data: info, error: e1 } = await supabase.storage.from(BUCKET_TRILHA).info(path);
            if (e1 || !info) throw new ErroTrilha(400, `"${nome}" não chegou ao servidor. Tente enviar de novo.`);
            const meta = (info.metadata ?? {}) as { mimetype?: string; size?: number };
            const mime = info.contentType || meta.mimetype || '';
            const tipo = tipoDoMime(mime) ?? tipoDoMime(mimeAceito(nome, '') ?? '');
            if (!tipo) {
                await apagarDoBucket([path]);
                throw new ErroTrilha(400, `"${nome}" não é PDF, imagem, áudio nem planilha`);
            }
            if (principal) await tirarPrincipalAntigo(idAula);
            const { data, error } = await supabase
                .from('trilha_arquivos')
                .insert({
                    id_aula: idAula, principal, nome, tipo, storage_path: path,
                    tamanho_bytes: Number(info.size) || Number(meta.size) || Number(body.tamanho) || null,
                    ordem: principal ? 0 : await proximaOrdem(idAula),
                })
                .select('id_arquivo')
                .single();
            if (error) {
                await apagarDoBucket([path]);
                throw error;
            }
            return NextResponse.json({ id_arquivo: data.id_arquivo });
        }

        throw new ErroTrilha(400, 'Ação inválida');
    } catch (e) {
        return responderErro(e, 'Erro ao salvar o arquivo');
    }
}
