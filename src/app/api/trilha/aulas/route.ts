import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { ErroTrilha, exigirLogin, exigirGestor, lerId, lerTexto, moduloPorId, quemSou, responderErro } from '@/lib/trilhaServidor';

// POST { id_modulo, titulo } → aula nova no fim do módulo (só Admin/Expert)
export async function POST(request: Request) {
    try {
        const user = await exigirLogin();
        const body = await request.json().catch(() => ({}));
        const idModulo = lerId(body.id_modulo);
        if (!idModulo) throw new ErroTrilha(400, 'Módulo é obrigatório');
        const modulo = await moduloPorId(idModulo);
        exigirGestor(await quemSou(user, modulo.id_projeto));
        const titulo = lerTexto(body.titulo, 'O nome da aula', 160, true)!;

        const { data: ultima, error: e1 } = await supabase.from('trilha_aulas').select('ordem').eq('id_modulo', idModulo)
            .order('ordem', { ascending: false }).limit(1).maybeSingle();
        if (e1) throw e1;
        const { data, error } = await supabase
            .from('trilha_aulas')
            .insert({ id_modulo: idModulo, titulo, ordem: (ultima?.ordem ?? 0) + 1 })
            .select('id_aula')
            .single();
        if (error) throw error;
        return NextResponse.json({ id_aula: data.id_aula });
    } catch (e) {
        return responderErro(e, 'Erro ao criar a aula');
    }
}
