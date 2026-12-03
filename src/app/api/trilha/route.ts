import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { CORES_CAPA, colunaOrdem, funcoesDoModulo, lerFuncaoTrilha } from '@/lib/trilha';
import { ErroTrilha, exigirLogin, exigirGestor, lerId, lerTexto, modulosDoProjeto, quemSou, responderErro } from '@/lib/trilhaServidor';

// GET ?projectId=X → os módulos que a pessoa vê, com o quanto ela fez de cada
export async function GET(request: Request) {
    try {
        const user = await exigirLogin();
        const projectId = lerId(new URL(request.url).searchParams.get('projectId'));
        if (!projectId) throw new ErroTrilha(400, 'Projeto é obrigatório');
        const eu = await quemSou(user, projectId);
        const modulos = await modulosDoProjeto(projectId, eu.id_usuario);

        // A tela monta cada trilha (montarTrilha) a partir destes módulos. O time só recebe os módulos
        // das próprias trilhas e sem os rascunhos; Admin/Expert recebem todos.
        const visiveis = modulos.filter(m => eu.gestor || (m.total_aulas > 0 && funcoesDoModulo(m).some(f => eu.trilhas.includes(f))));

        return NextResponse.json({
            eu: { nome: eu.nome, gestor: eu.gestor, trilhas: eu.trilhas, fazTrilha: eu.fazTrilha },
            modulos: visiveis.map(m => ({
                id_modulo: m.id_modulo,
                titulo: m.titulo,
                descricao: m.descricao,
                cor_capa: m.cor_capa,
                ordem_sdr: eu.trilhas.includes('SDR') ? m.ordem_sdr : null,
                ordem_closer: eu.trilhas.includes('CLOSER') ? m.ordem_closer : null,
                libera_apos_anterior: m.libera_apos_anterior,
                total_aulas: m.total_aulas,
                feitas: m.feitas,
                arquivos: m.arquivos,
                proxima_aula: m.proxima_aula,
                nas_duas: funcoesDoModulo(m).length > 1,
            })),
        });
    } catch (e) {
        return responderErro(e, 'Erro ao carregar a trilha');
    }
}

// POST { projectId, titulo, funcao } → módulo novo, no fim da trilha da aba aberta (só Admin/Expert)
export async function POST(request: Request) {
    try {
        const user = await exigirLogin();
        const body = await request.json().catch(() => ({}));
        const projectId = lerId(body.projectId);
        if (!projectId) throw new ErroTrilha(400, 'Projeto é obrigatório');
        const eu = await quemSou(user, projectId);
        exigirGestor(eu);

        const titulo = lerTexto(body.titulo, 'O nome do módulo', 120, true)!;
        const funcao = lerFuncaoTrilha(body.funcao);
        if (!funcao) throw new ErroTrilha(400, 'Escolha a trilha (SDR ou Closer)');
        const col = colunaOrdem(funcao);

        const [ultimo, total] = await Promise.all([
            supabase.from('trilha_modulos').select(col).eq('id_projeto', projectId).not(col, 'is', null)
                .order(col, { ascending: false }).limit(1).maybeSingle(),
            supabase.from('trilha_modulos').select('id_modulo', { count: 'exact', head: true }).eq('id_projeto', projectId),
        ]);
        if (ultimo.error) throw ultimo.error;
        if (total.error) throw total.error;
        const ordem = (((ultimo.data as Record<string, number> | null)?.[col]) ?? 0) + 1;

        const { data, error } = await supabase
            .from('trilha_modulos')
            .insert({ id_projeto: projectId, titulo, cor_capa: CORES_CAPA[(total.count ?? 0) % CORES_CAPA.length], [col]: ordem })
            .select('id_modulo')
            .single();
        if (error) throw error;
        return NextResponse.json({ id_modulo: data.id_modulo });
    } catch (e) {
        return responderErro(e, 'Erro ao criar o módulo');
    }
}
