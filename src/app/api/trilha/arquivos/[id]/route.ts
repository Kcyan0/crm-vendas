import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { ErroTrilha, exigirLogin, apagarDoBucket, aulaPorId, exigirGestor, lerId, quemSou, responderErro } from '@/lib/trilhaServidor';

// DELETE → tira o arquivo ou link da aula, e o arquivo do bucket (só Admin/Expert)
export async function DELETE(_request: Request, ctx: { params: Promise<{ id: string }> }) {
    try {
        const user = await exigirLogin();
        const idArquivo = lerId((await ctx.params).id);
        if (!idArquivo) throw new ErroTrilha(404, 'Arquivo não encontrado');
        const { data: arquivo, error: e1 } = await supabase.from('trilha_arquivos').select('id_arquivo, id_aula, storage_path').eq('id_arquivo', idArquivo).maybeSingle();
        if (e1) throw e1;
        if (!arquivo) throw new ErroTrilha(404, 'Arquivo não encontrado');
        const aula = await aulaPorId(arquivo.id_aula);
        exigirGestor(await quemSou(user, aula.id_projeto));

        const { error } = await supabase.from('trilha_arquivos').delete().eq('id_arquivo', idArquivo);
        if (error) throw error;
        await apagarDoBucket([arquivo.storage_path]);
        return NextResponse.json({ ok: true });
    } catch (e) {
        return responderErro(e, 'Erro ao remover o arquivo');
    }
}
