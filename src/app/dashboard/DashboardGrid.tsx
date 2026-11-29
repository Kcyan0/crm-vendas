"use client";
import React, { useState, useEffect, useRef } from 'react';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragEndEvent,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    rectSortingStrategy,
} from '@dnd-kit/sortable';
import { SortableItem } from './SortableItem';
import { FaturamentoPeriodo } from './FaturamentoPeriodo';
import { CLASSE_LARGURA, larguraPadrao, lerLarguras, type Largura } from './larguraQuadro';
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

const DEFAULT_LAYOUT = [
    'faturamentoPeriodo', 'statusLeads', 'sdrsPeriodo', 'closersPeriodo', 'conversaoSdr', 'conversaoCloser',
    'tmFatCloser', 'tmCaixaCloser', 'tmFatSdr', 'tmCaixaSdr',
    'recFat', 'recCaixa', 'recCloser', 'recSdr', 'reembolsos', 'comissaoCloser', 'comissaoSdr',
    'pagamentosPendentes', 'produtosRanking', 'produtosFaturamento', 'produtosTicket'
];


export function DashboardGrid({
    metrics, sdrs, closers, formatBRL, CHART_COLORS, TEXT_SEC, LIME, tooltipStyle, renderTicketDonut,
    user, selectedProject, isEditMode, onVerEntradas
}: any) {
    const [layoutOrder, setLayoutOrder] = useState<string[]>(DEFAULT_LAYOUT);
    // Quadros ocultos no modo Layout, por usuário e por projeto, guardados ao lado da ordem (prefs["ocultos:<projeto>"])
    const [ocultos, setOcultos] = useState<string[]>([]);
    // Largura de cada quadro (1 a 4 colunas), também por usuário e por projeto (prefs["larguras:<projeto>"])
    const [larguras, setLarguras] = useState<Record<string, Largura>>({});
    const key = selectedProject?.id_projeto ? selectedProject.id_projeto.toString() : 'global';
    const chaveOcultos = `ocultos:${key}`;
    const chaveLarguras = `larguras:${key}`;

    useEffect(() => {
        if (user?.email) {
            fetch(`/api/users/preferences?email=${user.email}`)
                .then(r => r.json())
                .then(data => {
                    const prefs = data.prefs || {};
                    setOcultos(Array.isArray(prefs[chaveOcultos]) ? prefs[chaveOcultos] : []);
                    setLarguras(lerLarguras(prefs[chaveLarguras]));
                    if (prefs[key] && prefs[key].length > 0) {
                        // Widget novo entra na posição dele no layout padrão (antes ia para o fim da grade)
                        const merged = [...prefs[key]];
                        for (const id of DEFAULT_LAYOUT) {
                            if (!merged.includes(id)) merged.splice(Math.min(DEFAULT_LAYOUT.indexOf(id), merged.length), 0, id);
                        }
                        setLayoutOrder(merged);
                    } else {
                        setLayoutOrder(DEFAULT_LAYOUT);
                    }
                })
                .catch(err => console.error("Error fetching prefs:", err));
        }
    }, [key, chaveOcultos, chaveLarguras, user?.email]);

    // Uma gravação por vez: dois cliques seguidos não podem ler as prefs antes da gravação anterior terminar
    const filaPrefs = useRef<Promise<void>>(Promise.resolve());
    const salvarPrefs = (parcial: Record<string, unknown>) => {
        if (!user?.email) return;
        filaPrefs.current = filaPrefs.current.then(async () => {
            try {
                const res = await fetch(`/api/users/preferences?email=${user.email}`);
                const data = await res.json();
                const prefs = { ...(data.prefs || {}), ...parcial };
                await fetch('/api/users/preferences', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ email: user.email, prefs })
                });
            } catch (error) {
                console.error("Error saving prefs:", error);
            }
        });
    };

    const saveLayout = (newOrder: string[]) => {
        setLayoutOrder(newOrder);
        salvarPrefs({ [key]: newOrder });
    };

    const alternarOculto = (id: string) => {
        const novos = ocultos.includes(id) ? ocultos.filter(o => o !== id) : [...ocultos, id];
        setOcultos(novos);
        salvarPrefs({ [chaveOcultos]: novos });
    };

    const mudarLargura = (id: string, nova: Largura) => {
        const novas = { ...larguras, [id]: nova };
        setLarguras(novas);
        salvarPrefs({ [chaveLarguras]: novas });
    };

    const restaurarLarguras = () => {
        setLarguras({});
        salvarPrefs({ [chaveLarguras]: {} });
    };

    const sensors = useSensors(
        useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
        useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
    );

    const handleDragEnd = (event: DragEndEvent) => {
        const { active, over } = event;
        if (active.id !== over?.id) {
            const oldIndex = layoutOrder.indexOf(active.id as string);
            const newIndex = layoutOrder.indexOf(over?.id as string);
            const newOrder = arrayMove(layoutOrder, oldIndex, newIndex);
            saveLayout(newOrder);
        }
    };

    // --- Component Dictionary ---
    const BLOCKS: Record<string, { colSpan: string; render: () => React.ReactNode }> = {
        faturamentoPeriodo: {
            colSpan: "col-span-1 md:col-span-2 xl:col-span-4",
            render: () => metrics ? (
                <FaturamentoPeriodo serie={metrics.faturamentoSerie} formatBRL={formatBRL}
                    tooltipContentStyle={tooltipStyle.contentStyle} TEXT_SEC={TEXT_SEC}
                    // No modo Layout o clique é para arrastar o quadro, não abre a lista
                    onVerEntradas={isEditMode ? undefined : onVerEntradas} />
            ) : null
        },
        statusLeads: {
            colSpan: "col-span-1 md:col-span-2 xl:col-span-4",
            render: () => metrics?.statusLeads && metrics.statusLeads.length > 0 ? (
                <div className="glass-panel p-4 sm:p-5 bg-[#151515] border border-white/5 rounded-2xl h-full flex flex-col">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-1">Status dos Leads</h3>
                    <p className="text-[10px] text-sec mb-4">Distribuição de todos os leads por status no fluxo.</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-y-3 gap-x-6">
                        {metrics.statusLeads.map(({ status, count, pct }: any) => {
                            const STATUS_COLORS: Record<string, string> = {
                                'Venda': 'var(--accent)', 'Loss': '#f472b6', 'Remarcado': '#facc15',
                                'No-show': '#fb923c', 'Novo': '#60a5fa', 'Reembolsado': '#a78bfa', 'Follow-up': '#34d399'
                            };
                            const color = STATUS_COLORS[status] || '#888';
                            return (
                                <div key={status} className="flex items-center gap-3">
                                    <div className="flex justify-between items-center w-full max-w-[120px] shrink-0">
                                        <div className="flex items-center gap-1.5 truncate">
                                            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />
                                            <span className="text-white font-semibold text-xs truncate" title={status}>
                                                {status === 'Loss' ? 'Loss' : status}
                                            </span>
                                        </div>
                                        <span className="text-sec text-[10px] ml-1">({count})</span>
                                    </div>
                                    <div className="flex-1 h-2 bg-app rounded-full overflow-hidden">
                                        <div className="h-full rounded-full transition-all duration-700" style={{ width: `${pct}%`, backgroundColor: color }} />
                                    </div>
                                    <span className="text-white font-bold shrink-0 text-[10px] text-right w-8">{pct}%</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            ) : null
        },
        sdrsPeriodo: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => (
                <div className="glass-panel p-4 sm:p-5 border border-white/5 rounded-xl flex flex-col">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-4">SDRs (Período)</h3>
                    <div className="w-full" style={{ height: 260 }}>
                        {sdrs.length > 0 ? (
                            <ResponsiveContainer width="100%" height={260}>
                                <BarChart data={sdrs} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.06)" />
                                    <XAxis dataKey="nome" axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} />
                                    <Tooltip {...tooltipStyle} />
                                    <Legend wrapperStyle={{ paddingTop: '8px', color: TEXT_SEC, fontSize: 10 }} />
                                    <Bar dataKey="conversasIniciadas" name="Conversas" fill={LIME} radius={[4, 4, 0, 0]} />
                                    <Bar dataKey="leadsQualificados" name="Qualificados" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                                    <Bar dataKey="callMarcada" name="Calls" fill="#A78BFA" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="h-full flex items-center justify-center border-2 border-dashed rounded-xl text-xs" style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>Sem dados no período</div>
                        )}
                    </div>
                </div>
            )
        },
        closersPeriodo: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => (
                <div className="glass-panel p-4 sm:p-5 border border-white/5 rounded-xl flex flex-col">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-4">Closers (Período)</h3>
                    <div className="w-full" style={{ height: 260 }}>
                        {closers.length > 0 ? (
                            <ResponsiveContainer width="100%" height={260}>
                                <BarChart data={closers} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.06)" />
                                    <XAxis dataKey="nome" axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} />
                                    <Tooltip {...tooltipStyle} />
                                    <Legend wrapperStyle={{ paddingTop: '8px', color: TEXT_SEC, fontSize: 10 }} />
                                    <Bar dataKey="totalCalls" name="Total Calls" fill="#888888" radius={[4, 4, 0, 0]} />
                                    <Bar dataKey="vendas" name="Vendas" fill={LIME} radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="h-full flex items-center justify-center border-2 border-dashed rounded-xl text-xs" style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>Sem dados no período</div>
                        )}
                    </div>
                </div>
            )
        },
        conversaoSdr: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => (
                <div className="glass-panel p-4 sm:p-5 bg-black/20 border border-white/5 rounded-xl flex flex-col h-full overflow-hidden">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-1">Conversão SDR</h3>
                    <p className="text-[10px] text-sec mb-4">Performance do time de prospecção.</p>
                    <div className="w-full overflow-x-auto overflow-y-auto flex-1 max-h-[250px] custom-scrollbar">
                        <table className="w-full text-left text-xs text-sec min-w-[280px]">
                            <thead>
                                <tr className="border-b border-white/10 pb-2">
                                    <th className="font-medium pb-2 text-[10px] xl:text-xs">Membro</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Leads</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Vendas</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Conv.</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Reemb.</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {sdrs.map((sdr: any, idx: number) => {
                                    const leads = sdr.conversasIniciadas || 0;
                                    const vendas = sdr.vendasFechadas || 0;
                                    const reembolsos = sdr.reembolsos || 0;
                                    const taxaConv = leads > 0 ? ((vendas / leads) * 100).toFixed(1) : "0.0";
                                    const taxaReemb = leads > 0 ? ((reembolsos / leads) * 100).toFixed(1) : "0.0";
                                    const c = ['#fff', 'var(--accent)', '#22D3EE', '#A78BFA', '#F472B6'][idx % 5];
                                    return (
                                        <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                                            <td className="py-2.5 flex items-center gap-2 text-white">
                                                <div className="w-4 h-4 rounded-full flex items-center justify-center font-bold text-[8px] text-black shrink-0" style={{ background: c }}>{sdr.nome.charAt(0).toUpperCase()}</div>
                                                <span className="truncate max-w-[120px] text-[10px] xl:text-xs">{sdr.nome}</span>
                                            </td>
                                            <td className="py-2.5 text-center text-white text-[10px] xl:text-xs">{leads}</td>
                                            <td className="py-2.5 text-center text-white text-[10px] xl:text-xs">{vendas}</td>
                                            <td className="py-2.5 text-center text-[#22D3EE] font-bold text-[10px] xl:text-xs">{taxaConv}%</td>
                                            <td className={`py-2.5 text-center font-bold text-[10px] xl:text-xs ${reembolsos > 0 ? 'text-red-500' : 'text-muted'}`}>{taxaReemb}%</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )
        },
        conversaoCloser: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => (
                <div className="glass-panel p-4 sm:p-5 bg-black/20 border border-white/5 rounded-xl flex flex-col h-full overflow-hidden">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-1">Conversão Closer</h3>
                    <p className="text-[10px] text-sec mb-4">Performance do time de vendas.</p>
                    <div className="w-full overflow-x-auto overflow-y-auto flex-1 max-h-[250px] custom-scrollbar">
                        <table className="w-full text-left text-xs text-sec min-w-[280px]">
                            <thead>
                                <tr className="border-b border-white/10 pb-2">
                                    <th className="font-medium pb-2 text-[10px] xl:text-xs">Membro</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Leads</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Vendas</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Conv.</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">Reemb.</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {closers.map((closer: any, idx: number) => {
                                    const leads = closer.totalCalls || 0;
                                    const vendas = closer.vendas || 0;
                                    const reembolsos = closer.reembolsos || 0;
                                    const taxaConv = leads > 0 ? ((vendas / leads) * 100).toFixed(1) : "0.0";
                                    const taxaReemb = leads > 0 ? ((reembolsos / leads) * 100).toFixed(1) : "0.0";
                                    const c = ['#A78BFA', '#22D3EE', 'var(--accent)', '#F472B6', '#fff'][idx % 5];
                                    return (
                                        <tr key={idx} className="hover:bg-white/[0.02] transition-colors">
                                            <td className="py-2.5 flex items-center gap-2 text-white">
                                                <div className="w-4 h-4 rounded-full flex items-center justify-center font-bold text-[8px] text-black shrink-0" style={{ background: c }}>{closer.nome.charAt(0).toUpperCase()}</div>
                                                <span className="truncate max-w-[120px] text-[10px] xl:text-xs">{closer.nome}</span>
                                            </td>
                                            <td className="py-2.5 text-center text-white text-[10px] xl:text-xs">{leads}</td>
                                            <td className="py-2.5 text-center text-white text-[10px] xl:text-xs">{vendas}</td>
                                            <td className="py-2.5 text-center text-[#22D3EE] font-bold text-[10px] xl:text-xs">{taxaConv}%</td>
                                            <td className={`py-2.5 text-center font-bold text-[10px] xl:text-xs ${reembolsos > 0 ? 'text-red-500' : 'text-muted'}`}>{taxaReemb}%</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            )
        },
        tmFatCloser: { colSpan: "col-span-1", render: () => renderTicketDonut("Ticket Médio (Faturamento) por Closer", metrics?.tmFaturamentoCloser) },
        tmCaixaCloser: { colSpan: "col-span-1", render: () => renderTicketDonut("Ticket Médio (Caixa) por Closer", metrics?.tmCaixaCloser) },
        tmFatSdr: { colSpan: "col-span-1", render: () => renderTicketDonut("Ticket Médio (Faturamento) por SDR", metrics?.tmFaturamentoSdr) },
        tmCaixaSdr: { colSpan: "col-span-1", render: () => renderTicketDonut("Ticket Médio (Caixa) por SDR", metrics?.tmCaixaSdr) },
        recFat: { colSpan: "col-span-1", render: () => renderTicketDonut("Rec. Formas de Pagamento (Fat.)", metrics?.receitaPorPagamentoFaturamento) },
        recCaixa: { colSpan: "col-span-1", render: () => renderTicketDonut("Rec. Formas de Pagamento (Caixa)", metrics?.receitaPorPagamentoCaixa) },
        pagamentosPendentes: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => {
                const total = metrics?.pagamentosPendentes || 0;
                const detalhes = metrics?.pendentesPorCloser || [];
                return (
                    <div className="glass-panel p-4 sm:p-5 bg-black/20 border border-white/5 rounded-xl flex flex-col h-full">
                        <div className="flex items-center justify-between mb-1">
                            <h4 className="text-xs sm:text-sm font-bold text-white">Pagamentos Pendentes</h4>
                            <span className="text-xs font-black text-white">{formatBRL(total)}</span>
                        </div>
                        <p className="text-[10px] text-sec mb-4">Vendas confirmadas ainda não liquidadas, por closer.</p>
                        <div className="w-full overflow-x-auto overflow-y-auto flex-1 max-h-[250px] custom-scrollbar">
                            {detalhes.length > 0 ? (
                                <table className="w-full text-left text-xs text-sec min-w-[220px]">
                                    <thead>
                                        <tr className="border-b border-white/10">
                                            <th className="font-medium pb-2 text-[10px] xl:text-xs">Membro</th>
                                            <th className="font-medium pb-2 text-right text-[10px] xl:text-xs">Pendente</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-white/5">
                                        {detalhes.map((d: any, index: number) => {
                                            const c = ['#A78BFA', '#22D3EE', 'var(--accent)', '#F472B6', '#fff'][index % 5];
                                            return (
                                                <tr key={d.nome} className="hover:bg-white/[0.02] transition-colors">
                                                    <td className="py-2.5 flex items-center gap-2 text-white">
                                                        <div className="w-4 h-4 rounded-full flex justify-center items-center font-bold text-[8px] text-black shrink-0" style={{ background: c }}>
                                                            {d.nome.charAt(0).toUpperCase()}
                                                        </div>
                                                        <span className="truncate max-w-[130px] text-[10px] xl:text-xs">{d.nome}</span>
                                                    </td>
                                                    <td className="py-2.5 text-right text-white font-bold text-[10px] xl:text-xs">{formatBRL(d.valor)}</td>
                                                </tr>
                                            );
                                        })}
                                        <tr className="border-t border-white/10">
                                            <td className="pt-2.5 text-[10px] text-muted font-medium">Total Pendente</td>
                                            <td className="pt-2.5 text-right text-white font-black text-[10px] xl:text-xs">{formatBRL(total)}</td>
                                        </tr>
                                    </tbody>
                                </table>
                            ) : (
                                <div className="h-full flex items-center justify-center border-2 border-dashed rounded-xl text-[10px]"
                                    style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>
                                    Nenhum pagamento pendente 🎉
                                </div>
                            )}
                        </div>
                    </div>
                );
            }
        },
        recCloser: {
            colSpan: "col-span-1",
            render: () => (
                <div className="glass-panel p-4 rounded-xl flex flex-col border border-white/5">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-2">Receita por Closer</h3>
                    <div className="w-full" style={{ height: 200 }}>
                        {metrics?.receitaPorCloser && metrics.receitaPorCloser.length > 0 ? (
                            <ResponsiveContainer width="100%" height={200}>
                                <BarChart data={metrics.receitaPorCloser} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.06)" />
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} tickFormatter={(val) => `R$${val/1000}k`} />
                                    <Tooltip {...tooltipStyle} formatter={(value: any) => formatBRL(value)} />
                                    <Bar dataKey="value" name="Receita" fill="#A78BFA" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="h-full flex items-center justify-center border-2 border-dashed rounded-xl text-xs" style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>Sem vendas</div>
                        )}
                    </div>
                </div>
            )
        },
        recSdr: {
            colSpan: "col-span-1",
            render: () => (
                <div className="glass-panel p-4 rounded-xl flex flex-col border border-white/5">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-2">Receita por SDR</h3>
                    <div className="w-full" style={{ height: 200 }}>
                        {metrics?.receitaPorSdr && metrics.receitaPorSdr.length > 0 ? (
                            <ResponsiveContainer width="100%" height={200}>
                                <BarChart data={metrics.receitaPorSdr} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(255,255,255,0.06)" />
                                    <XAxis dataKey="name" axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} />
                                    <YAxis axisLine={false} tickLine={false} tick={{ fill: TEXT_SEC, fontSize: 10 }} tickFormatter={(val) => `R$${val/1000}k`} />
                                    <Tooltip {...tooltipStyle} formatter={(value: any) => formatBRL(value)} />
                                    <Bar dataKey="value" name="Receita" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                                </BarChart>
                            </ResponsiveContainer>
                        ) : (
                            <div className="h-full flex items-center justify-center border-2 border-dashed rounded-xl text-xs" style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>Sem vendas</div>
                        )}
                    </div>
                </div>
            )
        },
        reembolsos: {
            colSpan: "col-span-1",
            render: () => {
                const totalPerdido = metrics?.valorPerdidoReembolso || 0;
                const totalQtd = metrics?.totalReembolsados || (metrics?.recentRefundReasons?.length || 0);
                const detalhes = metrics?.detalhesReembolsos || [];

                return (
                    <div className="glass-panel p-4 rounded-xl flex flex-col h-full border border-white/5">
                        <div className="flex justify-between items-center mb-2">
                            <h3 className="text-xs sm:text-sm font-bold text-white">Reembolsos & Prejuízo</h3>
                            <span className="text-[10px] font-black px-2 py-0.5 rounded-lg"
                                style={totalQtd > 0 ? { background: '#ef4444', color: '#fff' } : { background: 'var(--bg-surface-2)', color: 'var(--text-sec)' }}>
                                {metrics?.chargebackRate || '0.0'}% tx
                            </span>
                        </div>

                        {/* Card de Valor Total Perdido */}
                        <div className="mb-3 p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 flex items-center justify-between">
                            <div>
                                <span className="text-[10px] uppercase font-bold tracking-wider text-red-300/80 block">Total Perdido</span>
                                <span className="text-sm sm:text-base font-black text-red-400">
                                    {formatBRL(totalPerdido)}
                                </span>
                            </div>
                            <div className="text-right">
                                <span className="text-[10px] uppercase font-bold tracking-wider text-sec block">Ocorrências</span>
                                <span className="text-xs sm:text-sm font-bold text-white">
                                    {totalQtd} {totalQtd === 1 ? 'lead' : 'leads'}
                                </span>
                            </div>
                        </div>

                        {/* Lista com detalhes dos motivos e valores */}
                        <div className="flex-1 w-full min-h-[100px] max-h-[140px] overflow-y-auto space-y-1.5 custom-scrollbar">
                            {detalhes.length > 0 ? (
                                detalhes.map((item: any, i: number) => (
                                    <div key={i} className="flex flex-col p-2 rounded-lg bg-app border border-str text-[10px] space-y-1">
                                        <div className="flex items-center justify-between">
                                            <span className="font-semibold text-white truncate max-w-[130px]">{item.nome}</span>
                                            {item.valor > 0 && (
                                                <span className="font-bold text-red-400 shrink-0">-{formatBRL(item.valor)}</span>
                                            )}
                                        </div>
                                        <p className="text-[9px] text-[#aaa] italic line-clamp-2">"{item.motivo}"</p>
                                    </div>
                                ))
                            ) : metrics?.recentRefundReasons && metrics.recentRefundReasons.length > 0 ? (
                                metrics.recentRefundReasons.map((reason: string, i: number) => (
                                    <div key={i} className="flex items-start gap-2 p-2 rounded-lg bg-app border border-str">
                                        <span className="text-red-400 mt-0.5 shrink-0 text-[10px]">⚠</span>
                                        <p className="text-[10px] text-[#cccccc]">{reason}</p>
                                    </div>
                                ))
                            ) : (
                                <div className="h-full flex items-center justify-center border-2 border-dashed rounded-xl text-[10px] py-4" style={{ borderColor: 'rgba(255,255,255,0.08)', color: TEXT_SEC }}>
                                    Nenhum reembolso 🎉
                                </div>
                            )}
                        </div>
                    </div>
                );
            }
        },
        comissaoCloser: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => metrics?.comissaoCloserDetalhes && metrics.comissaoCloserDetalhes.length > 0 ? (
                <div className="glass-panel p-4 sm:p-5 bg-black/20 border border-white/5 rounded-xl flex flex-col h-full">
                    <h4 className="text-xs sm:text-sm font-bold text-white mb-1">Comissão Closer</h4>
                    <p className="text-[10px] text-sec mb-4">Calculado sobre caixa recebido.</p>
                    <div className="w-full overflow-x-auto overflow-y-auto flex-1 max-h-[250px] custom-scrollbar">
                        <table className="w-full text-left text-xs text-sec min-w-[260px]">
                            <thead>
                                <tr className="border-b border-white/10">
                                    <th className="font-medium pb-2 text-[10px] xl:text-xs">Membro</th>
                                    <th className="font-medium pb-2 text-right text-[10px] xl:text-xs">Caixa</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">%</th>
                                    <th className="font-medium pb-2 text-right text-[10px] xl:text-xs">Comissão</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {metrics.comissaoCloserDetalhes.map((d: any, index: number) => {
                                    const c = ['#A78BFA', '#22D3EE', 'var(--accent)', '#F472B6', '#fff'][index % 5];
                                    return (
                                        <tr key={d.nome} className="hover:bg-white/[0.02] transition-colors">
                                            <td className="py-2.5 flex items-center gap-2 text-white">
                                                <div className="w-4 h-4 rounded-full flex justify-center items-center font-bold text-[8px] text-black shrink-0" style={{ background: c }}>{d.nome.charAt(0).toUpperCase()}</div>
                                                <span className="truncate max-w-[110px] text-[10px] xl:text-xs">{d.nome}</span>
                                            </td>
                                            <td className="py-2.5 text-right text-white text-[10px] xl:text-xs">{formatBRL(d.caixa)}</td>
                                            <td className="py-2.5 text-center text-[#A78BFA] font-bold text-[10px] xl:text-xs">{d.pct}%</td>
                                            <td className="py-2.5 text-right text-[#A78BFA] font-black text-[10px] xl:text-xs">{formatBRL(d.comissao)}</td>
                                        </tr>
                                    );
                                })}
                                <tr className="border-t border-white/10">
                                    <td colSpan={3} className="pt-2.5 text-[10px] text-muted font-medium">Total Closers</td>
                                    <td className="pt-2.5 text-right text-[#A78BFA] font-black text-xs">{formatBRL(metrics.comissaoCloserTotal || 0)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null
        },
        comissaoSdr: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => metrics?.comissaoSdrDetalhes && metrics.comissaoSdrDetalhes.length > 0 ? (
                <div className="glass-panel p-4 sm:p-5 bg-black/20 border border-white/5 rounded-xl flex flex-col h-full">
                    <h4 className="text-xs sm:text-sm font-bold text-white mb-1">Comissão SDR</h4>
                    <p className="text-[10px] text-sec mb-4">Calculado sobre caixa recebido.</p>
                    <div className="w-full overflow-x-auto overflow-y-auto flex-1 max-h-[250px] custom-scrollbar">
                        <table className="w-full text-left text-xs text-sec min-w-[260px]">
                            <thead>
                                <tr className="border-b border-white/10">
                                    <th className="font-medium pb-2 text-[10px] xl:text-xs">Membro</th>
                                    <th className="font-medium pb-2 text-right text-[10px] xl:text-xs">Caixa</th>
                                    <th className="font-medium pb-2 text-center text-[10px] xl:text-xs">%</th>
                                    <th className="font-medium pb-2 text-right text-[10px] xl:text-xs">Comissão</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {metrics.comissaoSdrDetalhes.map((d: any, index: number) => {
                                    const c = ['#22D3EE', 'var(--accent)', '#F472B6', '#A78BFA', '#fff'][index % 5];
                                    return (
                                        <tr key={d.nome} className="hover:bg-white/[0.02] transition-colors">
                                            <td className="py-2.5 flex items-center gap-2 text-white">
                                                <div className="w-4 h-4 rounded-full flex justify-center items-center font-bold text-[8px] text-black shrink-0" style={{ background: c }}>{d.nome.charAt(0).toUpperCase()}</div>
                                                <span className="truncate max-w-[110px] text-[10px] xl:text-xs">{d.nome}</span>
                                            </td>
                                            <td className="py-2.5 text-right text-white text-[10px] xl:text-xs">{formatBRL(d.caixa)}</td>
                                            <td className="py-2.5 text-center text-[#22D3EE] font-bold text-[10px] xl:text-xs">{d.pct}%</td>
                                            <td className="py-2.5 text-right text-[#22D3EE] font-black text-[10px] xl:text-xs">{formatBRL(d.comissao)}</td>
                                        </tr>
                                    );
                                })}
                                <tr className="border-t border-white/10">
                                    <td colSpan={3} className="pt-2.5 text-[10px] text-muted font-medium">Total SDRs</td>
                                    <td className="pt-2.5 text-right text-[#22D3EE] font-black text-xs">{formatBRL(metrics.comissaoSdrTotal || 0)}</td>
                                </tr>
                            </tbody>
                        </table>
                    </div>
                </div>
            ) : null
        },

        // ─── Widgets de Produto ───────────────────────────────────────────────────
        produtosRanking: {
            colSpan: "col-span-1 md:col-span-2 xl:col-span-4",
            render: () => metrics?.produtosMetrics && metrics.produtosMetrics.length > 0 ? (
                <div className="glass-panel p-4 sm:p-5 bg-[#151515] border border-white/5 rounded-2xl h-full flex flex-col">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-1">Ranking de Produtos</h3>
                    <p className="text-[10px] text-sec mb-4">Receita bruta por produto no período.</p>
                    <div className="flex-1 min-h-[200px]">
                        <ResponsiveContainer width="100%" height={Math.max(180, metrics.produtosMetrics.length * 48)}>
                            <BarChart
                                layout="vertical"
                                data={metrics.produtosMetrics}
                                margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
                            >
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" horizontal={false} />
                                <XAxis type="number" tick={{ fill: TEXT_SEC, fontSize: 10 }} tickFormatter={(v) => formatBRL(v)} axisLine={false} tickLine={false} />
                                <YAxis type="category" dataKey="nome" tick={{ fill: '#fff', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} width={110} />
                                <Tooltip
                                    contentStyle={tooltipStyle}
                                    formatter={(v: any) => [formatBRL(v), 'Receita']}
                                />
                                <Bar dataKey="receita" radius={[0, 6, 6, 0]} maxBarSize={28}>
                                    {metrics.produtosMetrics.map((_: any, i: number) => (
                                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    {/* Summary row */}
                    <div className="mt-3 pt-3 border-t border-white/5 grid grid-cols-2 sm:grid-cols-4 gap-3">
                        {metrics.produtosMetrics.slice(0, 4).map((p: any, i: number) => (
                            <div key={p.nome} className="flex items-center gap-2">
                                <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: CHART_COLORS[i % CHART_COLORS.length] }} />
                                <div className="min-w-0">
                                    <p className="text-[10px] text-white font-semibold truncate">{p.nome}</p>
                                    <p className="text-[10px] text-sec">{p.vendas} venda{p.vendas !== 1 ? 's' : ''}</p>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            ) : null
        },

        produtosFaturamento: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => metrics?.produtosMetrics && metrics.produtosMetrics.length > 0 ? (
                <div className="glass-panel p-4 sm:p-5 bg-[#151515] border border-white/5 rounded-2xl h-full flex flex-col">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-1">Faturamento por Produto</h3>
                    <p className="text-[10px] text-sec mb-3">Participação de cada produto na receita total.</p>
                    <div className="flex flex-col sm:flex-row items-center gap-4 flex-1">
                        <ResponsiveContainer width={160} height={160}>
                            <PieChart>
                                <Pie
                                    data={metrics.produtosMetrics}
                                    dataKey="receita"
                                    nameKey="nome"
                                    cx="50%"
                                    cy="50%"
                                    innerRadius={46}
                                    outerRadius={72}
                                    paddingAngle={3}
                                >
                                    {metrics.produtosMetrics.map((_: any, i: number) => (
                                        <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                                    ))}
                                </Pie>
                                <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [formatBRL(v), 'Receita']} />
                            </PieChart>
                        </ResponsiveContainer>
                        <div className="flex-1 space-y-2 w-full">
                            {(() => {
                                const total = metrics.produtosMetrics.reduce((s: number, p: any) => s + p.receita, 0);
                                return metrics.produtosMetrics.map((p: any, i: number) => {
                                    const pct = total > 0 ? ((p.receita / total) * 100).toFixed(1) : '0.0';
                                    return (
                                        <div key={p.nome}>
                                            <div className="flex justify-between text-[10px] mb-0.5">
                                                <span className="text-white font-medium truncate max-w-[120px]">{p.nome}</span>
                                                <span style={{ color: CHART_COLORS[i % CHART_COLORS.length] }} className="font-bold shrink-0 ml-2">{pct}%</span>
                                            </div>
                                            <div className="w-full h-1.5 rounded-full bg-white/5">
                                                <div className="h-1.5 rounded-full transition-all" style={{ width: `${pct}%`, background: CHART_COLORS[i % CHART_COLORS.length] }} />
                                            </div>
                                        </div>
                                    );
                                });
                            })()}
                        </div>
                    </div>
                </div>
            ) : null
        },

        produtosTicket: {
            colSpan: "col-span-1 md:col-span-2",
            render: () => metrics?.produtosMetrics && metrics.produtosMetrics.length > 0 ? (
                <div className="glass-panel p-4 sm:p-5 bg-[#151515] border border-white/5 rounded-2xl h-full flex flex-col">
                    <h3 className="text-xs sm:text-sm font-bold text-white mb-1">Ticket Médio por Produto</h3>
                    <p className="text-[10px] text-sec mb-4">Valor médio por venda de cada produto.</p>
                    <div className="flex-1 min-h-[160px]">
                        <ResponsiveContainer width="100%" height={Math.max(160, metrics.produtosMetrics.length * 52)}>
                            <BarChart
                                layout="vertical"
                                data={metrics.produtosMetrics}
                                margin={{ top: 0, right: 16, left: 8, bottom: 0 }}
                            >
                                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.04)" horizontal={false} />
                                <XAxis type="number" tick={{ fill: TEXT_SEC, fontSize: 10 }} tickFormatter={(v) => formatBRL(v)} axisLine={false} tickLine={false} />
                                <YAxis type="category" dataKey="nome" tick={{ fill: '#fff', fontSize: 11, fontWeight: 600 }} axisLine={false} tickLine={false} width={110} />
                                <Tooltip contentStyle={tooltipStyle} formatter={(v: any) => [formatBRL(v), 'Ticket Médio']} />
                                <Bar dataKey="ticketMedio" radius={[0, 6, 6, 0]} maxBarSize={28}>
                                    {metrics.produtosMetrics.map((_: any, i: number) => (
                                        <Cell key={i} fill={CHART_COLORS[(i + 2) % CHART_COLORS.length]} />
                                    ))}
                                </Bar>
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                    <div className="mt-3 pt-3 border-t border-white/5 grid grid-cols-2 gap-2">
                        {metrics.produtosMetrics.map((p: any, i: number) => (
                            <div key={p.nome} className="flex items-center justify-between p-2 rounded-lg bg-app">
                                <div className="flex items-center gap-1.5 min-w-0">
                                    <div className="w-2 h-2 rounded-full shrink-0" style={{ background: CHART_COLORS[(i + 2) % CHART_COLORS.length] }} />
                                    <span className="text-[10px] text-white truncate">{p.nome}</span>
                                </div>
                                <span className="text-[10px] font-bold shrink-0 ml-2" style={{ color: CHART_COLORS[(i + 2) % CHART_COLORS.length] }}>{formatBRL(p.ticketMedio)}</span>
                            </div>
                        ))}
                    </div>
                </div>
            ) : null
        },
    };

    const temLarguraPropria = Object.keys(larguras).length > 0;

    return (

        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            {isEditMode && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3 text-xs"
                    style={{ background: 'rgba(var(--accent-rgb),0.06)', border: '1px dashed rgba(var(--accent-rgb),0.35)', color: 'var(--text-sec)' }}>
                    <span>
                        Arraste pela alça para mudar a ordem, use <b style={{ color: 'var(--text-pri)' }}>−</b> e <b style={{ color: 'var(--text-pri)' }}>+</b> para a largura e o olho para ocultar. Tudo fica salvo para você.
                    </span>
                    {temLarguraPropria && (
                        <button type="button" onClick={restaurarLarguras}
                            className="px-3 py-1.5 rounded-lg font-bold border whitespace-nowrap"
                            style={{ borderColor: 'var(--border-str)', color: 'var(--text-pri)', background: 'var(--bg-surface)' }}>
                            Restaurar larguras
                        </button>
                    )}
                </div>
            )}
            <SortableContext items={layoutOrder} strategy={rectSortingStrategy}>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 sm:gap-6 pb-12 mt-4">
                    {layoutOrder.map(id => {
                        const block = BLOCKS[id];
                        if (!block) return null;
                        // Largura escolhida no modo Layout; sem escolha, a de fábrica do quadro
                        const largura = larguras[id] ?? larguraPadrao(block.colSpan);
                        return <SortableItem key={id} id={id} block={{ ...block, colSpan: CLASSE_LARGURA[largura] }} isEditMode={isEditMode}
                            oculto={ocultos.includes(id)} onAlternarOculto={alternarOculto}
                            largura={largura} onMudarLargura={mudarLargura} />;
                    })}
                </div>
            </SortableContext>
        </DndContext>
    );
}
