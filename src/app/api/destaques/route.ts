import { NextResponse } from 'next/server';
import { usuarioLogado } from '@/lib/supabase/server';
import supabase from '@/lib/db';
import { fetchAll } from '@/lib/fetchAll';
import { todayBrasilia, addDaysToDate, startOfDayBrasiliaISO } from '@/lib/brasilia';
import { funcoesDe, tipoPrincipal, type Funcao } from '@/lib/funcoes';

type Destaque = {
    valor: number;
    pessoas: { id_usuario: number; nome: string; cargo: string | null }[];
} | null;

// GET ?projectId=X&startDate=YYYY-MM-DD&endDate=YYYY-MM-DD → destaques do período filtrado na Dashboard.
// Sem datas, vale o mês atual, como a Dashboard (/api/metrics) faz sem filtro. Fuso de Brasília.
export async function GET(request: Request) {
    try {
        const user = await usuarioLogado();
        if (!user || !user.email) {
            return NextResponse.json({ error: 'Não autorizado' }, { status: 401 });
        }

        const { searchParams } = new URL(request.url);
        const projectId = searchParams.get('projectId');
        if (!projectId) return NextResponse.json({ error: 'Projeto é obrigatório' }, { status: 400 });

        const hoje = todayBrasilia();
        const primeiroDoMes = `${hoje.slice(0, 8)}01`;
        const [ano, mes] = hoje.split('-').map(Number);
        const ultimoDoMes = addDaysToDate(`${mes === 12 ? ano + 1 : ano}-${String(mes === 12 ? 1 : mes + 1).padStart(2, '0')}-01`, -1);
        const dataValida = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
        const startDate = dataValida(searchParams.get('startDate')) || primeiroDoMes;
        const endDate = dataValida(searchParams.get('endDate')) || ultimoDoMes;
        const inicio = startOfDayBrasiliaISO(startDate);
        const fim = startOfDayBrasiliaISO(addDaysToDate(endDate, 1));

        // As quatro consultas são independentes e saem juntas
        const [usuarios, leads, vendas, follows] = await Promise.all([
            // Nome e cargo por id_usuario (nunca por nome: há pessoas com nomes iguais)
            fetchAll(
                // Todas as colunas: funcoes só existe depois da migração (db/add_funcoes_usuarios.sql)
                supabase.from('usuarios').select('*').order('id_usuario', { ascending: true })
            ),
            // Inclui leads off_metricas: nos destaques contam todas as vendas e follows (pedido em 28/10/2026),
            // diferente do ranking do time na dashboard, que deixa os OFF de fora
            fetchAll(
                supabase
                    .from('leads')
                    .select('id_lead, id_closer_responsavel, status_atual')
                    .eq('id_projeto', projectId)
                    .order('id_lead', { ascending: true })
            ),
            // Vendas do período pela data da venda (pago + pendente), uma por oportunidade como na Dashboard
            fetchAll(
                supabase
                    .from('vendas')
                    .select('id_venda, id_oportunidade, id_lead, id_closer, valor_bruto, status_pagamento')
                    .in('status_pagamento', ['pago', 'pendente'])
                    .gte('data_venda', inicio)
                    .lt('data_venda', fim)
                    .order('id_venda', { ascending: true })
            ),
            // Follows registrados no período, pela data em que foram feitos
            fetchAll(
                supabase
                    .from('follow_ups')
                    .select('id_follow, id_lead, id_usuario')
                    .eq('id_projeto', projectId)
                    .gte('data_feito', inicio)
                    .lt('data_feito', fim)
                    .order('id_follow', { ascending: true })
            ),
        ]);

        const usersMap: Record<number, { nome: string; funcoes: Funcao[] }> = {};
        for (const u of usuarios) usersMap[u.id_usuario] = { nome: u.nome, funcoes: funcoesDe(u) };

        const leadMap: Record<number, { closer: number | null; status: string }> = {};
        for (const l of leads) leadMap[l.id_lead] = { closer: l.id_closer_responsavel ?? null, status: l.status_atual };

        // ─── Vendas: uma por oportunidade, para o closer da venda ──────────────────
        const porOportunidade: Record<string, { closer: number | null; valor: number }> = {};
        for (const v of vendas) {
            const lead = leadMap[v.id_lead];
            if (!lead || lead.status === 'Reembolsado' || lead.status === 'Loss') continue;
            const chave = v.id_oportunidade ? `o${v.id_oportunidade}` : `l${v.id_lead}`;
            if (!porOportunidade[chave]) porOportunidade[chave] = { closer: null, valor: 0 };
            // Closer da venda; sem ele, o closer responsável pelo lead
            porOportunidade[chave].closer ??= v.id_closer ?? lead.closer;
            // Mais deu resultado = faturamento: pago + pendente, como a Receita Bruta
            porOportunidade[chave].valor += parseFloat(v.valor_bruto) || 0;
        }
        const vendasPorUsuario: Record<number, number> = {};
        const faturamentoPorUsuario: Record<number, number> = {};
        for (const venda of Object.values(porOportunidade)) {
            if (!venda.closer) continue;
            vendasPorUsuario[venda.closer] = (vendasPorUsuario[venda.closer] || 0) + 1;
            faturamentoPorUsuario[venda.closer] = (faturamentoPorUsuario[venda.closer] || 0) + venda.valor;
        }

        // ─── Follows por quem registrou ──────────────────────────────────────────
        const followsPorUsuario: Record<number, number> = {};
        for (const f of follows) {
            if (!f.id_usuario || !leadMap[f.id_lead]) continue;
            followsPorUsuario[f.id_usuario] = (followsPorUsuario[f.id_usuario] || 0) + 1;
        }

        // Em caso de empate, todos com o maior número aparecem.
        // O selo mostra a função daquele destaque quando a pessoa a tem (Closer nas vendas, SDR nos follows);
        // senão, a principal (ex.: Admin + Closer que vendeu aparece como Closer)
        const destaque = (porUsuario: Record<number, number>, funcaoDoDestaque: Funcao): Destaque => {
            const valores = Object.values(porUsuario);
            const maior = valores.length > 0 ? Math.max(...valores) : 0;
            if (maior <= 0) return null;
            const pessoas = Object.entries(porUsuario)
                .filter(([, valor]) => Math.abs(valor - maior) < 0.005)
                .map(([id]) => ({
                    id_usuario: Number(id),
                    nome: usersMap[Number(id)]?.nome || 'Desconhecido',
                    cargo: (() => {
                        const funcoes = usersMap[Number(id)]?.funcoes || [];
                        if (funcoes.length === 0) return null;
                        return funcoes.includes(funcaoDoDestaque) ? funcaoDoDestaque : tipoPrincipal(funcoes);
                    })(),
                }))
                .sort((a, b) => a.nome.localeCompare(b.nome));
            return { valor: maior, pessoas };
        };

        return NextResponse.json({
            periodo: { inicio: startDate, fim: endDate },
            maisVendeu: destaque(vendasPorUsuario, 'CLOSER'),
            maisFollow: destaque(followsPorUsuario, 'SDR'),
            maisResultado: destaque(faturamentoPorUsuario, 'CLOSER'),
        });
    } catch (error: any) {
        return NextResponse.json({ error: error.message }, { status: 500 });
    }
}
