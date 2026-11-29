/**
 * Vendas que entram no faturamento: Receita Bruta, gráfico Faturamento no período e a lista de
 * entradas que abre ao clicar neles na Dashboard (2026-11-29). Uma regra só, para a soma da lista
 * bater com a Receita Bruta.
 *
 * Pago + pendente, pela data da venda dentro do período, do projeto. `colunas` precisa trazer o
 * lead com `leads!inner(...)`: é por ele que sai o filtro do projeto e o status do lead.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function consultaVendasFaturamento(supabase: any, colunas: string, inicioISO: string, fimISO: string, projectId?: string | null) {
    let consulta = supabase
        .from('vendas')
        .select(colunas)
        .in('status_pagamento', ['pago', 'pendente'])
        .gte('data_venda', inicioISO)
        .lt('data_venda', fimISO);
    if (projectId) consulta = consulta.eq('leads.id_projeto', projectId);
    // Ordem estável: a paginação de 1000 em 1000 não repete nem pula linhas
    return consulta.order('id_venda', { ascending: true });
}

/**
 * Lead cuja venda conta no faturamento e no caixa: Reembolsado, Loss e sem status ficam de fora.
 * Os OFF (off_metricas) contam: ficam fora só de conversão, funil, ranking e ticket.
 */
export const leadContaNoFaturamento = (status: string | null | undefined) =>
    status != null && status !== 'Reembolsado' && status !== 'Loss';

/** Um lançamento (linha de venda) que soma no faturamento */
export type EntradaFaturamento = {
    id_venda: number;
    venda: number;        // id_oportunidade (ou id_lead): as linhas da mesma venda, como a Receita Bruta agrupa
    id_lead: number;
    lead: string;
    dia: string;          // data da venda em Brasília, YYYY-MM-DD
    valor: number;
    status: 'pago' | 'pendente';
    forma: string;
    parcelas: number;
    recebimento: string | null;
    closer: string | null;
    sdr: string | null;
    produtos: string[];
};
