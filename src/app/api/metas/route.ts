import { NextResponse } from 'next/server';
import supabase from '@/lib/db';
import { comAviso } from '@/lib/avisarMudanca';
import { funcoesDe, temFuncao } from '@/lib/funcoes';

const FUNCOES_COM_META = ['SDR', 'CLOSER'] as const;

export async function GET(request: Request) {
    try {
        const { searchParams } = new URL(request.url);
        const userId = searchParams.get('userId');
        const mes = searchParams.get('mes');
        const ano = searchParams.get('ano');
        const projectId = searchParams.get('projectId');

        // If projectId provided, fetch all users of that project and their goals.
        // Uma linha por pessoa e função (SDR, Closer): quem é as duas aparece duas vezes, cada uma com a
        // meta daquela função; "tipo" na resposta é a função da linha (2026-11-29).
        // Todas as colunas e o filtro por função aqui: funcoes/funcao só existem depois da migração.
        if (projectId && mes && ano) {
            const usersQuery = supabase
                .from('usuarios')
                .select('*')
                .eq('ativo', true)
                .eq('id_projeto', projectId)
                .order('id_usuario', { ascending: true });
            const { data: users, error: usersError } = await usersQuery;
            if (usersError) throw usersError;

            const { data: metas, error: metasError } = await supabase
                .from('metas_usuarios')
                .select('*')
                .eq('mes', mes)
                .eq('ano', ano);
            if (metasError) throw metasError;

            const result = (users || []).flatMap((u: any) => FUNCOES_COM_META.filter(f => temFuncao(u, f)).map(funcao => {
                // Meta sem funcao (antes da migração) é da função de hoje da pessoa
                const meta = (metas || []).find((m: any) => m.id_usuario === u.id_usuario && (m.funcao ?? u.tipo) === funcao);
                return {
                    id_usuario: u.id_usuario,
                    nome: u.nome,
                    tipo: funcao,
                    meta_faturamento: meta?.meta_faturamento || 0,
                    meta_caixa: meta?.meta_caixa || 0,
                    meta_vendas: meta?.meta_vendas || 0,
                };
            }));

            return NextResponse.json(result);
        }

        let query = supabase.from('metas_usuarios').select('*');
        if (userId) query = query.eq('id_usuario', userId);
        if (mes) query = query.eq('mes', mes);
        if (ano) query = query.eq('ano', ano);

        const { data, error } = await query;
        if (error) throw error;
        return NextResponse.json(data || []);
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

async function rotaPUT(request: Request) {
    try {
        const body = await request.json();
        const { id_usuario, mes, ano, meta_faturamento, meta_caixa, meta_vendas } = body;
        if (!id_usuario || !mes || !ano) return NextResponse.json({ error: 'Campos obrigatórios ausentes' }, { status: 400 });

        // A meta é de uma função (SDR ou Closer); sem ela no pedido, a única que a pessoa tiver
        let funcao = typeof body.funcao === 'string' ? body.funcao.toUpperCase() : null;
        if (!funcao) {
            const { data: usuario } = await supabase.from('usuarios').select('*').eq('id_usuario', id_usuario).maybeSingle();
            const daPessoa = funcoesDe(usuario).filter(f => f === 'SDR' || f === 'CLOSER');
            if (daPessoa.length === 1) funcao = daPessoa[0];
        }
        if (funcao !== 'SDR' && funcao !== 'CLOSER') {
            return NextResponse.json({ error: 'Informe de qual função é a meta (SDR ou Closer)' }, { status: 400 });
        }

        const { error } = await supabase
            .from('metas_usuarios')
            .upsert(
                {
                    id_usuario,
                    funcao,
                    mes,
                    ano,
                    meta_faturamento: parseFloat(meta_faturamento) || 0,
                    meta_caixa: parseFloat(meta_caixa) || 0,
                    meta_vendas: parseInt(meta_vendas) || 0,
                },
                { onConflict: 'id_usuario,funcao,mes,ano' }
            );

        if (error) {
            // Parte 1 da migração não rodou (sem a coluna ou sem a chave nova) ou a parte 2 ainda não (a regra
            // antiga de uma meta por pessoa e mês barra a segunda função)
            const semParte1 = error.message?.includes('funcao') || error.code === '42P10';
            if (semParte1 || error.code === '23505') {
                return NextResponse.json({
                    error: semParte1
                        ? 'O banco ainda não tem as metas por função: falta rodar a parte 1 de db/add_funcoes_usuarios.sql no Supabase.'
                        : 'Para ter meta nas duas funções no mesmo mês, falta rodar a parte 2 de db/add_funcoes_usuarios.sql no Supabase.',
                }, { status: 400 });
            }
            throw error;
        }
        return NextResponse.json({ success: true });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}

// Quem salva avisa as telas abertas, que se atualizam sozinhas (tempo real)
export const PUT = comAviso(['metas'], rotaPUT);
