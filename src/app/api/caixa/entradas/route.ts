import { NextResponse } from 'next/server';
import { usuarioLogado } from '@/lib/supabase/server';
import supabase from '@/lib/db';
import { fetchAll } from '@/lib/fetchAll';
import { addDaysToDate, startOfDayBrasiliaISO, toBrasiliaDate } from '@/lib/brasilia';
import { parcelasNoPeriodo } from '@/lib/financial';
import {
    COLUNAS_LINHA, consultasVendasCaixa, leadContaNoFaturamento, nomesEProdutos, periodoPedido,
    type Entrada, type LinhaVenda,
} from '@/lib/vendasFaturamento';

// GET ?projectId=X&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD → o que somou o Caixa Líquido do período,
// uma linha por parcela recebida, já sem as taxas (pedido em 2026-11-29, junto com a lista do
// faturamento). Mesmas consultas e mesma conta da /api/metrics, então a soma bate com o card.
// Precisa de login: traz nomes dos clientes.
export async function GET(request: Request) {
    try {
        const user = await usuarioLogado();
        if (!user || !user.email) {
            return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const projectId = searchParams.get('projectId');
        const { startDate, endDate } = periodoPedido(searchParams);

        const [comData, semData] = consultasVendasCaixa(supabase, COLUNAS_LINHA, startDate, endDate,
            startOfDayBrasiliaISO(startDate), startOfDayBrasiliaISO(addDaysToDate(endDate, 1)), projectId);
        const linhas = (await Promise.all([fetchAll(comData), fetchAll(semData)])).flat() as LinhaVenda[];
        const validas = linhas.filter(v => leadContaNoFaturamento(v.leads?.status_atual));

        // Cada parcela que cai no período; parcela que dá zero (taxa de 100%, como a TMB) não soma
        // no caixa e fica fora da lista, só contada
        const recebidas = validas.flatMap(v => parcelasNoPeriodo(v, startDate, endDate).map(p => ({ v, p })));
        const comValor = recebidas.filter(({ p }) => p.valor !== 0);
        const { nome, produtos } = await nomesEProdutos(supabase, comValor.map(({ v }) => v));

        const entradas: Entrada[] = comValor.map(({ v, p }) => {
            const parcelas = v.numero_parcelas || 1;
            const diaVenda = toBrasiliaDate(v.data_venda);
            return {
                id_venda: v.id_venda,
                venda: v.id_oportunidade ?? v.id_lead,
                id_lead: v.id_lead,
                lead: v.leads?.nome || 'Lead sem nome',
                dia: p.dia,
                valor: p.valor, // sem arredondar: a soma fica igual à do card
                status: 'pago',
                forma: v.forma_pagamento || 'PIX',
                parcelas,
                parcela: p.numero,
                bruto: (parseFloat(String(v.valor_bruto)) || 0) / parcelas,
                recebimento: v.data_recebimento || null,
                diaVenda: diaVenda !== p.dia ? diaVenda : undefined,
                // Mesmo dono da comissão do closer: o da venda; vendas antigas sem ele, o do lead
                closer: nome(v.id_closer ?? v.leads?.id_closer_responsavel),
                sdr: nome(v.leads?.id_sdr_responsavel),
                produtos: produtos(v.id_venda),
            };
        });

        return NextResponse.json({
            periodo: { startDate, endDate },
            entradas,
            // Pagamentos (não parcelas): um TMB em 12x conta uma vez
            semCaixa: new Set(recebidas.filter(({ p }) => p.valor === 0).map(({ v }) => v.id_venda)).size,
        });
    } catch (error) {
        console.error('Entradas do caixa:', error);
        // O erro do Supabase vem como objeto com message, nem sempre como Error
        const mensagem = error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Erro ao buscar as entradas';
        return NextResponse.json({ error: mensagem }, { status: 500 });
    }
}
