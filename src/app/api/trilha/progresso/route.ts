import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { funcoesDe } from '@/lib/funcoes';
import { funcoesDoModulo, liberaAoConcluir } from '@/lib/trilha';
import { ErroTrilha, exigirLogin, aulaPorId, lerId, moduloParaMim, modulosDoProjeto, quemSou, responderErro } from '@/lib/trilhaServidor';

// PUT { id_aula, feita, id_usuario? }
// - Sem id_usuario (ou o próprio): a pessoa marca/desmarca a própria aula, se for do tipo "o próprio membro"
//   e o módulo estiver liberado para ela. Admin/Expert também marcam as próprias aulas de "o líder confere".
// - Com id_usuario de outra pessoa: só Admin/Expert, para alguém do time do projeto que faz essa trilha.
export async function PUT(request: Request) {
    try {
        const user = await exigirLogin();
        const body = await request.json().catch(() => ({}));
        const idAula = lerId(body.id_aula);
        if (!idAula) throw new ErroTrilha(400, 'Aula é obrigatória');
        const feita = body.feita === true;
        const aula = await aulaPorId(idAula);
        const eu = await quemSou(user, aula.id_projeto);
        const alvo = body.id_usuario == null ? eu.id_usuario : lerId(body.id_usuario);
        if (!alvo) throw new ErroTrilha(400, 'Pessoa inválida');
        if (aula.conclusao === 'crm') throw new ErroTrilha(400, 'Esta aula é concluída pelo CRM');

        if (alvo === eu.id_usuario) {
            if (aula.conclusao === 'lider' && !eu.gestor) throw new ErroTrilha(403, 'O líder marca esta aula como concluída depois de conferir');
            const modulos = await modulosDoProjeto(aula.id_projeto, eu.id_usuario);
            const visto = moduloParaMim(modulos, aula.id_modulo, eu, null);
            if (!visto) throw new ErroTrilha(404, 'Esta aula não está na sua trilha');
            if (!visto.acessivel) throw new ErroTrilha(403, `Esta aula ${liberaAoConcluir(visto.modulo.tituloAnterior).replace(/^Libera/, 'libera')}`);
            if (!eu.fazTrilha.some(f => funcoesDoModulo(visto.modulo).includes(f))) throw new ErroTrilha(403, 'Você não faz esta trilha');
        } else {
            if (!eu.gestor) throw new ErroTrilha(403, 'Só Admin e Expert marcam aula de outra pessoa');
            const [{ data: pessoa, error: e1 }, { data: modulo, error: e2 }] = await Promise.all([
                supabase.from('usuarios').select('id_usuario, tipo, funcoes').eq('id_usuario', alvo).eq('id_projeto', aula.id_projeto).eq('ativo', true).maybeSingle(),
                supabase.from('trilha_modulos').select('ordem_sdr, ordem_closer').eq('id_modulo', aula.id_modulo).single(),
            ]);
            if (e1) throw e1;
            if (e2) throw e2;
            if (!pessoa) throw new ErroTrilha(404, 'Pessoa não encontrada no time deste projeto');
            if (!funcoesDoModulo(modulo).some(f => funcoesDe(pessoa).includes(f))) throw new ErroTrilha(400, 'Esta pessoa não faz a trilha deste módulo');
        }

        if (feita) {
            const { error } = await supabase
                .from('trilha_progresso')
                .upsert({ id_usuario: alvo, id_aula: idAula, concluida_por: eu.id_usuario, concluida_em: new Date().toISOString() }, { onConflict: 'id_usuario,id_aula' });
            if (error) throw error;
        } else {
            const { error } = await supabase.from('trilha_progresso').delete().eq('id_usuario', alvo).eq('id_aula', idAula);
            if (error) throw error;
        }
        return NextResponse.json({ ok: true });
    } catch (e) {
        return responderErro(e, 'Erro ao salvar o progresso');
    }
}
