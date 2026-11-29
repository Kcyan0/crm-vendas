import { NextResponse } from 'next/server';
import { usuarioLogado } from '@/lib/supabase/server';
import supabase from '@/lib/db';
import { fetchAll } from '@/lib/fetchAll';
import { addDaysToDate, startOfDayBrasiliaISO, toBrasiliaDate, todayBrasilia } from '@/lib/brasilia';
import { consultaVendasFaturamento, leadContaNoFaturamento, type EntradaFaturamento } from '@/lib/vendasFaturamento';

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const LOTE_IDS = 300; // ids por consulta no .in(): a lista vai na URL

type LinhaVenda = {
    id_venda: number; id_oportunidade: number | null; id_lead: number; id_closer: number | null;
    valor_bruto: number | string | null; data_venda: string; forma_pagamento: string | null;
    numero_parcelas: number | null; status_pagamento: 'pago' | 'pendente'; data_recebimento: string | null;
    leads: { nome: string | null; status_atual: string | null; id_sdr_responsavel: number | null; id_closer_responsavel: number | null } | null;
};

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
        // Sem datas, o mês atual, como a /api/metrics
        const hoje = todayBrasilia();
        const [ano, mes] = hoje.split('-').map(Number);
        const primeiroDoMes = `${hoje.slice(0, 8)}01`;
        const ultimoDoMes = addDaysToDate(`${mes === 12 ? ano + 1 : ano}-${String(mes === 12 ? 1 : mes + 1).padStart(2, '0')}-01`, -1);
        const dataValida = (d: string | null) => (d && DATA_ISO.test(d) ? d : null);
        const startDate = dataValida(searchParams.get('startDate')) || primeiroDoMes;
        const endDate = dataValida(searchParams.get('endDate')) || ultimoDoMes;

        const vendas = await fetchAll(consultaVendasFaturamento(supabase,
            'id_venda, id_oportunidade, id_lead, id_closer, valor_bruto, data_venda, forma_pagamento, numero_parcelas, status_pagamento, data_recebimento, ' +
            'leads!inner(nome, status_atual, id_sdr_responsavel, id_closer_responsavel)',
            startOfDayBrasiliaISO(startDate), startOfDayBrasiliaISO(addDaysToDate(endDate, 1)), projectId)) as LinhaVenda[];
        const validas = vendas.filter(v => leadContaNoFaturamento(v.leads?.status_atual));

        // Nomes por id_usuario (há pessoas com nomes iguais) e produtos de cada venda, juntos
        const idsUsuarios = [...new Set(validas.flatMap(v =>
            [v.leads?.id_closer_responsavel, v.leads?.id_sdr_responsavel, v.id_closer]).filter((id): id is number => id != null))];
        const idsVendas = validas.map(v => v.id_venda);
        const lotes = <T,>(ids: T[]) => Array.from({ length: Math.ceil(ids.length / LOTE_IDS) }, (_, i) => ids.slice(i * LOTE_IDS, (i + 1) * LOTE_IDS));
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

        const entradas: EntradaFaturamento[] = validas.map(v => {
            // Mesmo dono da Receita por Closer/SDR: o do lead (a venda antiga pode não ter id_closer)
            const idCloser = v.leads?.id_closer_responsavel ?? v.id_closer ?? null;
            const idSdr = v.leads?.id_sdr_responsavel ?? null;
            return {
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
                closer: idCloser != null ? nomeUsuario.get(idCloser) || null : null,
                sdr: idSdr != null ? nomeUsuario.get(idSdr) || null : null,
                produtos: produtosDaVenda.get(v.id_venda) || [],
            };
        });

        return NextResponse.json({ periodo: { startDate, endDate }, entradas });
    } catch (error) {
        console.error('Entradas do faturamento:', error);
        // O erro do Supabase vem como objeto com message, nem sempre como Error
        const mensagem = error && typeof error === 'object' && 'message' in error ? String(error.message) : 'Erro ao buscar as entradas';
        return NextResponse.json({ error: mensagem }, { status: 500 });
    }
}
