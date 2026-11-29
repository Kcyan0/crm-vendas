import { NextResponse } from 'next/server';
import { usuarioLogado } from '@/lib/supabase/server';
import supabase from '@/lib/db';
import { fetchAll } from '@/lib/fetchAll';
import { addDaysToDate, startOfDayBrasiliaISO, toBrasiliaDate } from '@/lib/brasilia';
import {
    COLUNAS_LINHA, consultaVendasFaturamento, leadContaNoFaturamento, nomesEProdutos, periodoPedido,
    type Entrada, type LinhaVenda,
} from '@/lib/vendasFaturamento';

// GET ?projectId=X&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD → as vendas que somam a Receita Bruta
// do período, uma linha por lançamento (pedido em 2026-11-29: clicar no faturamento da Dashboard
// e ver de onde ele vem). Fica fora da /api/metrics porque traz nomes dos clientes e só é pedida
// ao abrir a lista; precisa de login.
export async function GET(request: Request) {
    try {
        const user = await usuarioLogado();
        if (!user || !user.email) {
            return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const projectId = searchParams.get('projectId');
        const { startDate, endDate } = periodoPedido(searchParams);

        const vendas = await fetchAll(consultaVendasFaturamento(supabase, COLUNAS_LINHA,
            startOfDayBrasiliaISO(startDate), startOfDayBrasiliaISO(addDaysToDate(endDate, 1)), projectId)) as LinhaVenda[];
        const validas = vendas.filter(v => leadContaNoFaturamento(v.leads?.status_atual));
        const { nome, produtos } = await nomesEProdutos(supabase, validas);

        const entradas: Entrada[] = validas.map(v => ({
            id_venda: v.id_venda,
            venda: v.id_oportunidade ?? v.id_lead,
            id_lead: v.id_lead,
            lead: v.leads?.nome || 'Lead sem nome',
            dia: toBrasiliaDate(v.data_venda),
            valor: Math.round((parseFloat(String(v.valor_bruto)) || 0) * 100) / 100,
            status: v.status_pagamento,
            forma: v.forma_pagamento || 'PIX',
            parcelas: v.numero_parcelas || 1,
            recebimento: v.data_recebimento || null,
            // Mesmo dono da Receita por Closer/SDR: o do lead (a venda antiga pode não ter id_closer)
            closer: nome(v.leads?.id_closer_responsavel ?? v.id_closer),
            sdr: nome(v.leads?.id_sdr_responsavel),
            produtos: produtos(v.id_venda),
        }));

        return NextResponse.json({ periodo: { startDate, endDate }, entradas });
    } catch (error) {
        console.error('Entradas do faturamento:', error);
        // O erro do Supabase vem como objeto com message, nem sempre como Error
        const mensagem = error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Erro ao buscar as entradas';
        return NextResponse.json({ error: mensagem }, { status: 500 });
    }
}
