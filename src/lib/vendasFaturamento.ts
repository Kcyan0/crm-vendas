import { fetchAll } from './fetchAll';
import { addDaysToDate, todayBrasilia } from './brasilia';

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
 * Pagamentos que podem cair no caixa do período: só pago, pela data de recebimento (cada parcela
 * cai um mês depois da anterior: ver parcelasNoPeriodo em ./financial). Caixa Líquido da Dashboard
 * e lista de entradas do caixa (2026-11-29), com a mesma regra.
 *
 * Duas consultas porque .lte('data_recebimento') descarta as linhas sem data de recebimento; para
 * essas vale a data da venda. Recebido antes do período só entra se for parcelado: o à vista antigo
 * dá zero, e a consulta cai de ~1100 linhas para ~140. `colunas` precisa trazer `leads!inner(...)`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function consultasVendasCaixa(supabase: any, colunas: string, startDate: string, endDate: string, inicioISO: string, fimISO: string, projectId?: string | null) {
    const doisAnosAntes = new Date(`${startDate}T00:00:00Z`);
    doisAnosAntes.setFullYear(doisAnosAntes.getFullYear() - 2); // parcelado de até 24 meses
    const limiteParcelado = doisAnosAntes.toISOString().split('T')[0];

    let comData = supabase
        .from('vendas')
        .select(colunas)
        .eq('status_pagamento', 'pago')
        .gte('data_recebimento', limiteParcelado)
        .lte('data_recebimento', endDate)
        .or(`data_recebimento.gte.${startDate},numero_parcelas.gt.1`);
    let semData = supabase
        .from('vendas')
        .select(colunas)
        .eq('status_pagamento', 'pago')
        .is('data_recebimento', null)
        .gte('data_venda', inicioISO)
        .lt('data_venda', fimISO);
    if (projectId) {
        comData = comData.eq('leads.id_projeto', projectId);
        semData = semData.eq('leads.id_projeto', projectId);
    }
    return [comData.order('id_venda', { ascending: true }), semData.order('id_venda', { ascending: true })];
}

/**
 * Lead cuja venda conta no faturamento e no caixa: Reembolsado, Loss e sem status ficam de fora.
 * Os OFF (off_metricas) contam: ficam fora só de conversão, funil, ranking e ticket.
 */
export const leadContaNoFaturamento = (status: string | null | undefined) =>
    status != null && status !== 'Reembolsado' && status !== 'Loss';

/**
 * Um lançamento das listas de entradas da Dashboard (2026-11-29). No faturamento é uma linha de
 * venda, pela data da venda; no caixa, uma parcela recebida no período, pela data do recebimento.
 */
export type Entrada = {
    id_venda: number;
    venda: number;        // id_oportunidade (ou id_lead): as linhas da mesma venda, como a Receita Bruta agrupa
    id_lead: number;
    lead: string;
    dia: string;          // YYYY-MM-DD em Brasília: da venda (faturamento) ou do recebimento da parcela (caixa)
    valor: number;        // faturamento: valor bruto; caixa: o que entrou, já sem as taxas
    status: 'pago' | 'pendente';
    forma: string;
    parcelas: number;
    recebimento: string | null;
    closer: string | null;
    sdr: string | null;
    produtos: string[];
    parcela?: number;     // caixa: qual das parcelas (1 a parcelas)
    bruto?: number;       // caixa: a parcela antes das taxas
    diaVenda?: string;    // caixa: data da venda, quando é outra
};

/** Linha de venda como as rotas das listas buscam (COLUNAS_LINHA) */
export type LinhaVenda = {
    id_venda: number; id_oportunidade: number | null; id_lead: number; id_closer: number | null;
    valor_bruto: number | string | null; valor_liquido_caixa: number | string | null; data_venda: string;
    forma_pagamento: string | null; numero_parcelas: number | null; status_pagamento: 'pago' | 'pendente';
    data_recebimento: string | null;
    leads: { nome: string | null; status_atual: string | null; id_sdr_responsavel: number | null; id_closer_responsavel: number | null } | null;
};
export const COLUNAS_LINHA =
    'id_venda, id_oportunidade, id_lead, id_closer, valor_bruto, valor_liquido_caixa, data_venda, forma_pagamento, numero_parcelas, ' +
    'status_pagamento, data_recebimento, leads!inner(nome, status_atual, id_sdr_responsavel, id_closer_responsavel)';

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
/** Período pedido na URL; sem datas, o mês atual em Brasília, como a /api/metrics */
export function periodoPedido(searchParams: URLSearchParams) {
    const hoje = todayBrasilia();
    const [ano, mes] = hoje.split('-').map(Number);
    const ultimoDoMes = addDaysToDate(`${mes === 12 ? ano + 1 : ano}-${String(mes === 12 ? 1 : mes + 1).padStart(2, '0')}-01`, -1);
    const dataValida = (d: string | null) => (d && DATA_ISO.test(d) ? d : null);
    return {
        startDate: dataValida(searchParams.get('startDate')) || `${hoje.slice(0, 8)}01`,
        endDate: dataValida(searchParams.get('endDate')) || ultimoDoMes,
    };
}

const LOTE_IDS = 300; // ids por consulta no .in(): a lista vai na URL
const lotes = <T,>(ids: T[]) => Array.from({ length: Math.ceil(ids.length / LOTE_IDS) }, (_, i) => ids.slice(i * LOTE_IDS, (i + 1) * LOTE_IDS));

/**
 * Nomes de closer e SDR (por id_usuario: há pessoas com nomes iguais) e produtos das linhas, numa
 * leva só. O produto costuma estar numa linha só da venda; a tela junta os da venda.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function nomesEProdutos(supabase: any, linhas: LinhaVenda[]) {
    const idsUsuarios = [...new Set(linhas.flatMap(v =>
        [v.leads?.id_closer_responsavel, v.leads?.id_sdr_responsavel, v.id_closer]).filter((id): id is number => id != null))];
    const idsVendas = [...new Set(linhas.map(v => v.id_venda))];
    const [usuarios, vendaProdutos] = await Promise.all([
        Promise.all(lotes(idsUsuarios).map(ids =>
            fetchAll(supabase.from('usuarios').select('id_usuario, nome').in('id_usuario', ids).order('id_usuario', { ascending: true }))
        )).then(r => r.flat() as { id_usuario: number; nome: string }[]),
        Promise.all(lotes(idsVendas).map(ids =>
            fetchAll(supabase.from('venda_produtos').select('id_venda, id_produto, produtos(nome)').in('id_venda', ids)
                .order('id_venda', { ascending: true }).order('id_produto', { ascending: true }))
        )).then(r => r.flat() as { id_venda: number; produtos: { nome: string | null } | null }[]),
    ]);

    const nomeUsuario = new Map<number, string>(usuarios.map(u => [u.id_usuario, u.nome]));
    const produtosDaVenda = new Map<number, string[]>();
    for (const vp of vendaProdutos) {
        const nome = vp.produtos?.nome;
        if (!nome) continue;
        const lista = produtosDaVenda.get(vp.id_venda) || [];
        if (!lista.includes(nome)) lista.push(nome);
        produtosDaVenda.set(vp.id_venda, lista);
    }
    const nome = (id: number | null | undefined) => (id != null ? nomeUsuario.get(id) || null : null);
    return { nome, produtos: (idVenda: number) => produtosDaVenda.get(idVenda) || [] };
}
