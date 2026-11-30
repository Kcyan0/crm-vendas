"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { todayBrasilia } from "@/lib/brasilia";
import { coresDasPessoas } from "@/lib/coresPessoas";
import { useAoVivo } from "@/lib/useAoVivo";
import { Settings } from "lucide-react";
import { DashboardGrid } from "./DashboardGrid";
import { Destaques } from "./Destaques";
import { ListaEntradas, type RecorteEntradas, type TipoLista } from "./ListaEntradas";

import {
    TrendingUp,
    DollarSign,
    Users,
    BriefcaseBusiness,
    Activity,
    ArrowUpRight,
    Clock,
    BarChart2,
    ChevronRight
} from "lucide-react";
import {
    BarChart,
    Bar,
    XAxis,
    YAxis,
    CartesianGrid,
    Tooltip,
    Legend,
    ResponsiveContainer,
    PieChart,
    Pie,
    Cell
} from "recharts";
import { useProject } from "@/context/ProjectContext";

type Metrics = {
    receita: number;
    caixaLiquido: number;
    pagamentosPendentes: number;
    leadsTotais: number;
    vendasTotais: number;
    conversaoAproximada: string;
    receitaPorPagamentoFaturamento?: { name: string; value: number }[];
    receitaPorPagamentoCaixa?: { name: string; value: number }[];
    ticketMedio: number;
    receitaPorCloser?: { name: string; value: number }[];
    receitaPorSdr?: { name: string; value: number }[];
    tmFaturamentoCloser?: { name: string; value: number }[];
    tmCaixaCloser?: { name: string; value: number }[];
    tmFaturamentoSdr?: { name: string; value: number }[];
    tmCaixaSdr?: { name: string; value: number }[];
    funnelData?: { name: string; value: number }[];
    chargebackRate?: string;
    recentRefundReasons?: string[];
    valorPerdidoReembolso?: number;
    totalReembolsados?: number;
    detalhesReembolsos?: { leadId: number; nome: string; valor: number; motivo: string }[];
    comissaoCloserTotal?: number;
    comissaoSdrTotal?: number;
    comissaoCloserDetalhes?: { nome: string; caixa: number; pct: number; comissao: number }[];
    comissaoSdrDetalhes?: { nome: string; caixa: number; pct: number; comissao: number }[];
    statusLeads?: { status: string; count: number; pct: number }[];
    pendentesPorCloser?: { nome: string; valor: number }[];
    produtosMetrics?: { nome: string; vendas: number; receita: number; ticketMedio: number }[];
    period?: { startDate: string; endDate: string };
};

const DARK = 'var(--bg-surface)';
const BORDER = 'var(--border)';
const LIME = 'var(--accent)';
const TEXT_SEC = 'var(--text-sec)';

// ─── MetasPanel component ────────────────────────────────────────────────────
// tipo = função da meta (SDR ou CLOSER): quem tem as duas aparece uma vez em cada coluna
type MetaUser = { id_usuario: number; nome: string; tipo: string; meta_faturamento: number; meta_caixa: number; };

function MetasPanel({ projectId, mes, ano, receitaBruta, caixaLiquido, sdrs, closers, formatBRL, versao = 0 }: {
    projectId?: string; mes: number; ano: number; versao?: number;
    receitaBruta: number; caixaLiquido: number;
    sdrs: any[]; closers: any[];
    formatBRL: (v: number) => string;
}) {
    const [metaProjeto, setMetaProjeto] = useState<{ meta_faturamento: number; meta_caixa: number } | null>(null);
    const [metasIndividuais, setMetasIndividuais] = useState<MetaUser[]>([]);
    const [expanded, setExpanded] = useState(false);

    useEffect(() => {
        if (!projectId || !mes || !ano) return;
        // Project-level goal for summary bars
        fetch(`/api/metas-projeto?projectId=${projectId}&mes=${mes}&ano=${ano}`)
            .then(r => r.json())
            .then(d => {
                if (d && (d.meta_faturamento > 0 || d.meta_caixa > 0)) setMetaProjeto(d);
                else setMetaProjeto(null);
            })
            .catch(() => setMetaProjeto(null));
        // Individual goals for expanded view
        fetch(`/api/metas?projectId=${projectId}&mes=${mes}&ano=${ano}`)
            .then(r => r.json())
            .then(d => setMetasIndividuais(Array.isArray(d) ? d : []))
            .catch(() => setMetasIndividuais([]));
    }, [projectId, mes, ano, versao]);

    if (!metaProjeto) return null;

    const pctFat = metaProjeto.meta_faturamento > 0 ? parseFloat(((receitaBruta / metaProjeto.meta_faturamento) * 100).toFixed(1)) : 0;
    const pctCaixa = metaProjeto.meta_caixa > 0 ? parseFloat(((caixaLiquido / metaProjeto.meta_caixa) * 100).toFixed(1)) : 0;

    // corTexto: cor da porcentagem quando a da barra não dá leitura em todos os modos (cores das pessoas)
    const ProgressBar = ({ label, current, goal, pct, color, corTexto, slim }: { label: string; current: number; goal: number; pct: number; color: string; corTexto?: string; slim?: boolean }) => {
        const over = pct > 100;
        const overExtra = over ? parseFloat((pct - 100).toFixed(1)) : 0;
        const displayLabel = over ? `100% +${overExtra}%` : `${pct}%`;
        const bonusColor = '#FFD700'; // Dourado pra representar o excedente na barra
        const displayColor = over ? bonusColor : (corTexto ?? color);

        // Se over, a "meta"(100) comprimiu pra dar espaço pro extra na mesma escala, ou seja: (100 / pct)%
        const widthBase = over ? (100 / pct) * 100 : pct;
        const widthExtra = over ? ((pct - 100) / pct) * 100 : 0;

        return (
        <div className="flex-1 min-w-[140px]">
            <div className="flex justify-between items-baseline mb-1">
                <span className={`${slim ? 'text-[10px]' : 'text-xs'} font-bold text-white`}>{label}</span>
                <span className={`${slim ? 'text-[9px]' : 'text-[10px]'} font-black flex items-center gap-1`} style={{ color: displayColor }}>
                    {over && <span className="inline-block w-1.5 h-1.5 rounded-full animate-pulse" style={{ background: bonusColor }} />}
                    {displayLabel}
                </span>
            </div>
            {/* ProgressBar container com overflow hidden para que as bordas da base e do extra não saiam quadradas nas pontas */}
            <div className={`${slim ? 'h-1.5' : 'h-2.5'} bg-app rounded-full flex overflow-hidden`}>
                <div className="h-full transition-all duration-700 relative" style={{ width: `${widthBase}%`, background: color }}>
                    {/* O Pino de Chegada */}
                    {over && <div className="absolute right-0 top-0 bottom-0 w-[2px] bg-white z-10 shadow-[0_0_8px_rgba(255,255,255,0.8)]" title="Alcance da Meta" />} 
                </div>
                {over && (
                    <div className="h-full transition-all duration-700" style={{ width: `${widthExtra}%`, background: bonusColor }} />
                )}
            </div>
            {!slim && (
                <div className="flex justify-between text-[10px] mt-1" style={{ color: TEXT_SEC }}>
                    <span>{formatBRL(current)}</span>
                    <span className="flex items-center gap-1">
                        meta {formatBRL(goal)}
                        {over && <span style={{ color: bonusColor }}>(Bônus: {formatBRL(current - goal)})</span>}
                    </span>
                </div>
            )}
        </div>
        );
    };

    // Uma cor por pessoa, fixa e diferente das outras (SDRs e closers juntos), pela ordem do id
    const corDaPessoa = coresDasPessoas(metasIndividuais);
    // Porcentagem na cor da pessoa puxada para a cor do texto: tons claros também dão leitura no Branco
    const textoNaCor = (cor: string) => `color-mix(in srgb, ${cor} 70%, var(--text-pri))`;

    // Números por função e id: quem é SDR e Closer aparece nas duas colunas, cada uma com os números
    // daquela função (antes os do closer passavam por cima dos do SDR)
    const perfPorFuncao: Record<'SDR' | 'CLOSER', Record<number, { fat: number; caixa: number }>> = { SDR: {}, CLOSER: {} };
    type NumerosDaPessoa = { id?: number; vgv?: number; caixa?: number };
    sdrs.forEach((u: NumerosDaPessoa) => { if (u.id) perfPorFuncao.SDR[u.id] = { fat: u.vgv || 0, caixa: u.caixa || 0 }; });
    closers.forEach((u: NumerosDaPessoa) => { if (u.id) perfPorFuncao.CLOSER[u.id] = { fat: u.vgv || 0, caixa: u.caixa || 0 }; });

    return (
        <div className="glass-panel p-4 sm:p-5 mb-6 border border-white/5 bg-[#151515] rounded-2xl">
            <div className="flex items-center justify-between gap-2 mb-4">
                <div className="flex items-center gap-2 min-w-0">
                    <div className="p-1.5 rounded-lg shrink-0" style={{ background: 'rgba(var(--accent-rgb),0.12)' }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                            <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
                        </svg>
                    </div>
                    {/* No celular o selo desce para baixo do título em vez de espremer em quatro linhas */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                        <span className="font-bold text-white text-sm">Acompanhamento de Metas</span>
                        <span className="text-[10px] px-2 py-0.5 rounded-full text-sec bg-white/5 whitespace-nowrap">Meta Geral do Time</span>
                    </div>
                </div>
                <button
                    onClick={() => setExpanded(v => !v)}
                    className="text-xs px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-white transition flex items-center gap-1 whitespace-nowrap shrink-0"
                >
                    {expanded ? 'Fechar' : 'Metas Individuais'}
                    <svg className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" /></svg>
                </button>
            </div>

            {/* Summary bars — driven by Meta Geral do Projeto */}
            <div className="flex flex-wrap gap-6">
                <ProgressBar label="Faturamento do Time" current={receitaBruta} goal={metaProjeto.meta_faturamento} pct={pctFat} color={LIME} />
                <ProgressBar label="Caixa do Time" current={caixaLiquido} goal={metaProjeto.meta_caixa} pct={pctCaixa} color="#22D3EE" />
            </div>

            {/* Expanded: individual goals per user */}
            {expanded && (
                <div className="mt-5 pt-5 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-6">
                    {(['SDR', 'CLOSER'] as const).map(tipo => {
                        const groupMetas = metasIndividuais.filter(m => m.tipo === tipo);
                        if (groupMetas.length === 0) return null;
                        return (
                            <div key={tipo}>
                                <p className="text-[10px] uppercase font-bold tracking-wider mb-3" style={{ color: TEXT_SEC }}>
                                    {tipo === 'SDR' ? 'SDRs — Metas Individuais' : 'Closers — Metas Individuais'}
                                </p>
                                <div className="space-y-3">
                                    {groupMetas.map(user => {
                                        const cor = corDaPessoa.get(user.id_usuario) ?? '#94A3B8';
                                        const perf = perfPorFuncao[tipo][user.id_usuario] || { fat: 0, caixa: 0 };
                                        const uPctFat = user.meta_faturamento > 0 ? parseFloat(((perf.fat / user.meta_faturamento) * 100).toFixed(1)) : 0;
                                        const uPctCaixa = user.meta_caixa > 0 ? parseFloat(((perf.caixa / user.meta_caixa) * 100).toFixed(1)) : 0;
                                        return (
                                            <div key={user.id_usuario} className="p-3 bg-app rounded-xl border border-white/5">
                                                <div className="flex items-center gap-2 mb-2">
                                                    <div className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-black text-black shrink-0"
                                                        style={{ background: cor }}>
                                                        {user.nome.charAt(0).toUpperCase()}
                                                    </div>
                                                    <span className="text-xs font-semibold text-white truncate">{user.nome}</span>
                                                </div>
                                                <div className="space-y-1.5">
                                                    <div className="flex items-center gap-3">
                                                        <ProgressBar label="Fat." current={perf.fat} goal={user.meta_faturamento} pct={uPctFat} color={cor} corTexto={textoNaCor(cor)} slim />
                                                        <span className="text-[9px] text-muted whitespace-nowrap">{formatBRL(perf.fat)} / {formatBRL(user.meta_faturamento)}</span>
                                                    </div>
                                                    <div className="flex items-center gap-3">
                                                        <ProgressBar label="Caixa" current={perf.caixa} goal={user.meta_caixa} pct={uPctCaixa} color={`${cor}BB`} corTexto={textoNaCor(cor)} slim />
                                                        <span className="text-[9px] text-muted whitespace-nowrap">{formatBRL(perf.caixa)} / {formatBRL(user.meta_caixa)}</span>
                                                    </div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
// ─────────────────────────────────────────────────────────────────────────────

// Última resposta de cada filtro (projeto + período), só na memória desta aba.
// Ao voltar a um filtro já visto, a Dashboard aparece na hora e se atualiza logo em seguida.
type RespostaPerformance = { sdr?: unknown[]; closer?: unknown[] };
type DadosDashboard = {
    data: Metrics & { period?: { startDate: string; endDate: string } };
    perfData: RespostaPerformance;
    perfTodayData: RespostaPerformance;
};
const cacheDashboard = new Map<string, DadosDashboard>();
const guardarNoCache = (chave: string, dados: DadosDashboard) => {
    cacheDashboard.delete(chave);
    cacheDashboard.set(chave, dados);
    if (cacheDashboard.size > 30) cacheDashboard.delete(cacheDashboard.keys().next().value as string);
};

export default function Dashboard() {
    const { selectedProject, user } = useProject();
    const [metrics, setMetrics] = useState<Metrics | null>(null);
    const [sdrs, setSdrs] = useState<any[]>([]);
    const [closers, setClosers] = useState<any[]>([]);
    const [sdrsToday, setSdrsToday] = useState<any[]>([]);
    const [closersToday, setClosersToday] = useState<any[]>([]);
    const [startDate, setStartDate] = useState(() => {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    });
    const [endDate, setEndDate] = useState(() => {
        const now = new Date();
        const y = now.getFullYear();
        const m = String(now.getMonth() + 1).padStart(2, '0');
        const d = String(now.getDate()).padStart(2, '0');
        return `${y}-${m}-${d}`;
    });
    // Período que a Dashboard de fato buscou (as datas digitadas só valem depois do Filtrar)
    const [periodoAplicado, setPeriodoAplicado] = useState<{ startDate: string; endDate: string } | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [isEditMode, setIsEditMode] = useState(false);
    // Só a resposta do último filtro pedido vale (evita uma resposta atrasada sobrescrever a mais nova)
    const ultimoPedido = useRef(0);
    // Tempo real: sobe a cada aviso de mudança; Destaques e Metas buscam de novo quando muda
    const [versaoAoVivo, setVersaoAoVivo] = useState(0);
    // Lista do que soma o faturamento (Receita Bruta ou gráfico) ou o caixa (Caixa Líquido); recorte = um dia ou semana do gráfico
    const [entradasAbertas, setEntradasAbertas] = useState<{ tipo: TipoLista; recorte: RecorteEntradas | null } | null>(null);
    const abrirFaturamento = useCallback((recorte?: RecorteEntradas) => setEntradasAbertas({ tipo: 'faturamento', recorte: recorte ?? null }), []);
    const abrirCaixa = useCallback(() => setEntradasAbertas({ tipo: 'caixa', recorte: null }), []);
    const fecharEntradas = useCallback(() => setEntradasAbertas(null), []);

    const aplicarDados = ({ data, perfData, perfTodayData }: DadosDashboard, start?: string, end?: string) => {
        // ─── Single source of truth for Caixa per user ───────────────────────────
        // /api/metrics has the canonical per-user caixa (installment-aware, deduplicated).
        // Override the independently-calculated values from /api/performance so every
        // UI component (commission table, donut, MetasPanel goals) shows the same number.
        const closerCaixaMap: Record<string, number> = {};
        (data.comissaoCloserDetalhes || []).forEach((d: any) => {
            closerCaixaMap[d.nome] = d.caixa;
        });
        const sdrCaixaMap: Record<string, number> = {};
        (data.comissaoSdrDetalhes || []).forEach((d: any) => {
            sdrCaixaMap[d.nome] = d.caixa;
        });

        const normalizeClosers = (arr: any[]) =>
            arr.map((c: any) => ({
                ...c,
                caixa: closerCaixaMap[c.nome] ?? c.caixa ?? 0,
            }));
        const normalizeSdrs = (arr: any[]) =>
            arr.map((s: any) => ({
                ...s,
                caixa: sdrCaixaMap[s.nome] ?? s.caixa ?? 0,
            }));

        setMetrics(data);
        setSdrs(normalizeSdrs(perfData.sdr || []));
        setClosers(normalizeClosers(perfData.closer || []));
        setSdrsToday(normalizeSdrs(perfTodayData.sdr || []));
        setClosersToday(normalizeClosers(perfTodayData.closer || []));

        if (data.period) {
            if (!start) setStartDate(data.period.startDate);
            if (!end) setEndDate(data.period.endDate);
            setPeriodoAplicado({ startDate: data.period.startDate, endDate: data.period.endDate });
        }
    };

    const fetchMetrics = async (start?: string, end?: string) => {
        const pedido = ++ultimoPedido.current;
        const query = new URLSearchParams();
        if (start) query.set('startDate', start);
        if (end) query.set('endDate', end);
        if (selectedProject?.id_projeto) query.set('projectId', selectedProject.id_projeto.toString());

        const paramsToday = new URLSearchParams();
        if (selectedProject?.id_projeto) paramsToday.set('projectId', selectedProject.id_projeto.toString());

        // Com as duas datas, os Destaques já começam junto (é o mesmo período que a metrics devolve)
        if (start && end) setPeriodoAplicado({ startDate: start, endDate: end });

        const chave = query.toString();
        const emCache = cacheDashboard.get(chave);
        if (emCache) aplicarDados(emCache, start, end);
        setIsLoading(!emCache);
        try {
            // Período = hoje: a performance de hoje é a mesma consulta, então não pede duas vezes
            const hoje = todayBrasilia();
            const periodoEhHoje = start === hoje && end === hoje;
            const [metricsRes, perfRes, perfTodayRes] = await Promise.all([
                fetch(`/api/metrics?${query.toString()}`),
                fetch(`/api/performance?${query.toString()}`),
                periodoEhHoje ? null : fetch(`/api/performance?${paramsToday.toString()}`)
            ]);

            const data = await metricsRes.json();
            const perfData = await perfRes.json();
            const perfTodayData = perfTodayRes ? await perfTodayRes.json() : perfData;
            if (pedido !== ultimoPedido.current) return; // outro filtro já foi pedido

            const dados = { data, perfData, perfTodayData };
            if (metricsRes.ok && perfRes.ok && (!perfTodayRes || perfTodayRes.ok)) guardarNoCache(chave, dados);
            aplicarDados(dados, start, end);
        } catch (error) {
            console.error(error);
        } finally {
            if (pedido === ultimoPedido.current) setIsLoading(false);
        }
    };

    useEffect(() => {
        if (!selectedProject) return;
        fetchMetrics(startDate, endDate);
    }, [selectedProject]);

    // Tempo real: lead, venda, follow ou meta salvos por outra pessoa atualizam a Dashboard sozinhos
    // (no máximo uma vez por minuto), no período que já está aplicado (datas digitadas e não filtradas continuam esperando o Filtrar)
    useAoVivo(['leads', 'vendas', 'follow-ups', 'metas'], selectedProject?.id_projeto, () => {
        if (periodoAplicado) fetchMetrics(periodoAplicado.startDate, periodoAplicado.endDate);
        setVersaoAoVivo(v => v + 1);
    }, { intervaloMinimoMs: 60_000 }); // pesada: no máximo uma vez por minuto

    const formatBRL = (val: number) =>
        new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(val || 0);

    const cards = [
        { title: "Receita Bruta", value: formatBRL(metrics?.receita || 0), icon: TrendingUp, onClick: () => abrirFaturamento(), temValor: (metrics?.receita || 0) > 0 },
        { title: "Caixa Líquido", value: formatBRL(metrics?.caixaLiquido || 0), icon: DollarSign, onClick: abrirCaixa, temValor: (metrics?.caixaLiquido || 0) !== 0 },
        { title: "Ticket Médio", value: formatBRL(metrics?.ticketMedio || 0), icon: BarChart2 },
        { title: "Leads Totais", value: metrics?.leadsTotais || 0, icon: Users },
        { title: "Vendas Concluídas", value: metrics?.vendasTotais || 0, icon: BriefcaseBusiness },
        { title: "Taxa de Conversão", value: `${metrics?.conversaoAproximada || 0}%`, icon: Activity },
    ];

    const CHART_COLORS = [LIME, '#22D3EE', '#A78BFA', '#FB923C', '#F472B6'];

    const tooltipStyle = {
        contentStyle: {
            background: 'var(--bg-surface)',
            border: '1px solid var(--border-str)',
            borderRadius: '8px',
            color: 'var(--text-pri)',
            boxShadow: '0 8px 32px rgba(0,0,0,0.3)'
        },
        cursor: { fill: 'rgba(var(--accent-rgb),0.05)' }
    };

    const renderTicketDonut = (title: string, data: any[] | undefined) => {
        const total = data?.reduce((acc, curr) => acc + curr.value, 0) || 0;
        return (
            <div className="glass-panel p-4 rounded-xl flex flex-col items-center border border-white/5">
                <h3 className="text-[10px] w-full font-bold text-white mb-1 truncate" title={title}>{title}</h3>
                <div className="w-full" style={{ height: 140 }}>
                    {data && data.length > 0 ? (
                        <ResponsiveContainer width="100%" height={140}>
                            <PieChart>
                                <Pie data={data} cx="50%" cy="50%" innerRadius={35} outerRadius={60} paddingAngle={2} dataKey="value" label={false}>
                                    {data.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                                </Pie>
                                <Tooltip contentStyle={tooltipStyle.contentStyle} formatter={(v: any) => formatBRL(v)} />
                            </PieChart>
                        </ResponsiveContainer>
                    ) : (
                        <div className="h-full w-full flex items-center justify-center border-2 border-dashed rounded-xl text-[10px]" style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>Sem dados</div>
                    )}
                </div>
                {data && data.length > 0 && (
                    <div className="mt-2 w-full space-y-1 border-t border-white/5 pt-2">
                        {data.slice(0, 3).map((d, i) => (
                            <div key={i} className="flex items-center justify-between text-[10px]">
                                <div className="flex items-center gap-1.5"><span className="w-2 h-2 rounded-full shrink-0" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} /><span className="text-[#aaa] truncate max-w-[90px]">{d.name}</span></div>
                                <span className="text-white font-bold">{formatBRL(d.value)}</span>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div className="pt-4 h-full flex flex-col relative" style={{ minHeight: '100vh' }}>
            {/* Header e Filtros (mantidos iguais) */}
            <div className="mb-8 flex flex-col lg:flex-row justify-between lg:items-end gap-4">
                <div>
                    <h2 className="text-3xl font-black tracking-tight" style={{ color: 'var(--text-pri)' }}>Dashboard Executivo</h2>
                    <p className="mt-1 text-sm" style={{ color: TEXT_SEC }}>Visão geral financeira e de performance da operação.</p>
                </div>

                {/* No celular o filtro ocupa a largura toda (encostado à direita, a data do iPhone passava da caixa) */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-end gap-3">
                    <button 
                        onClick={() => setIsEditMode(!isEditMode)}
                        className={`self-end sm:self-auto flex items-center gap-2 px-4 py-2 font-bold rounded-lg border transition-all ${isEditMode ? 'bg-accent text-black border-accent' : 'bg-app text-sec border-str hover:text-white hover:border-[#444]'}`}
                        style={{ height: '42px' }}
                    >
                        <Settings size={16} />
                        {isEditMode ? 'Salvar Layout' : 'Layout'}
                    </button>
                    <div className="flex flex-col sm:flex-row items-center gap-3 p-2 rounded-xl w-full sm:w-auto" style={{ background: DARK, border: `1px solid ${BORDER}` }}>
                    <div className="flex flex-col w-full sm:w-auto min-w-0">
                        <span className="text-[10px] uppercase font-bold px-2" style={{ color: TEXT_SEC }}>Data Inicial</span>
                        <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                            className="bg-transparent border-none text-sm font-medium text-white outline-none focus:ring-0 p-1 w-full" />
                    </div>
                    <span className="hidden sm:inline" style={{ color: '#333' }}>–</span>
                    <div className="flex flex-col w-full sm:w-auto min-w-0">
                        <span className="text-[10px] uppercase font-bold px-2" style={{ color: TEXT_SEC }}>Data Final</span>
                        <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                            className="bg-transparent border-none text-sm font-medium text-white outline-none focus:ring-0 p-1 w-full" />
                    </div>
                    <button onClick={() => fetchMetrics(startDate, endDate)} className="w-full sm:w-auto btn-primary py-2 px-4 text-sm whitespace-nowrap sm:ml-2">Filtrar</button>
                </div>
                </div>
            </div>

            {/* ── Destaques do período filtrado ─────────────────────────── */}
            <Destaques projectId={selectedProject?.id_projeto} startDate={periodoAplicado?.startDate}
                endDate={periodoAplicado?.endDate} formatBRL={formatBRL} versao={versaoAoVivo} />

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4 mb-8">
                {cards.map((card, idx) => {
                    const Icon = card.icon;
                    // Receita Bruta e Caixa Líquido abrem a lista do que soma o card (fora do modo Layout e com valor)
                    const abrir = card.onClick && card.temValor && !isEditMode && !isLoading ? card.onClick : undefined;
                    const Cartao = abrir ? 'button' : 'div';
                    return (
                        <Cartao key={idx} {...(abrir ? { type: 'button' as const, onClick: abrir, title: `Ver o que soma ${card.title === 'Caixa Líquido' ? 'o caixa' : 'o faturamento'} do período` } : {})}
                            className="glass-panel p-5 flex flex-col justify-between hover:-translate-y-1 transition-transform text-left">
                            <div className="flex justify-between items-start mb-4">
                                <div className="p-2.5 rounded-lg" style={{ background: 'rgba(var(--accent-rgb),0.12)' }}>
                                    <Icon style={{ color: LIME }} size={20} />
                                </div>
                                <div className="flex items-center gap-1 text-xs font-bold px-2 py-1 rounded-full"
                                    style={{ background: 'rgba(var(--accent-rgb),0.12)', color: LIME }}>
                                    <ArrowUpRight size={12} />
                                    <span>Acima</span>
                                </div>
                            </div>
                            <div>
                                <h3 className="font-medium text-sm mb-1" style={{ color: TEXT_SEC }}>{card.title}</h3>
                                {isLoading ? (
                                    <div className="h-7 w-24 rounded animate-pulse" style={{ background: 'var(--bg-surface-3)' }}></div>
                                ) : (
                                    <p className="text-2xl font-black text-white">{metrics ? card.value : '...'}</p>
                                )}
                                {abrir && (
                                    <span className="mt-1 inline-flex items-center text-[11px] font-bold" style={{ color: LIME }}>
                                        Ver entradas<ChevronRight size={12} aria-hidden />
                                    </span>
                                )}
                            </div>
                        </Cartao>
                    );
                })}
            </div>

            {/* ── Acompanhamento de Metas ──────────────────────────────────── */}
            <MetasPanel
                projectId={selectedProject?.id_projeto?.toString()}
                mes={startDate ? parseInt(startDate.split('-')[1]) : (new Date().getMonth() + 1)}
                ano={startDate ? parseInt(startDate.split('-')[0]) : new Date().getFullYear()}
                receitaBruta={metrics?.receita || 0}
                caixaLiquido={metrics?.caixaLiquido || 0}
                sdrs={sdrs}
                closers={closers}
                formatBRL={formatBRL}
                versao={versaoAoVivo}
            />

            {/* ── Main Dashboard Fluid Grid ─────────────────────────────────── */}
            <DashboardGrid 
                metrics={metrics} sdrs={sdrs} closers={closers} 
                formatBRL={formatBRL} CHART_COLORS={CHART_COLORS} 
                TEXT_SEC={TEXT_SEC} LIME={LIME} tooltipStyle={tooltipStyle}
                renderTicketDonut={renderTicketDonut}
                user={user} selectedProject={selectedProject}
                isEditMode={isEditMode} onVerEntradas={abrirFaturamento}
            />

            {entradasAbertas && (
                <ListaEntradas
                    tipo={entradasAbertas.tipo} projectId={selectedProject?.id_projeto}
                    // O período dos números na tela (o filtro digitado só vale depois do Filtrar)
                    startDate={metrics?.period?.startDate} endDate={metrics?.period?.endDate}
                    recorteInicial={entradasAbertas.recorte} versao={versaoAoVivo}
                    formatBRL={formatBRL} onFechar={fecharEntradas}
                />
            )}
        </div>
    );
}
