"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import type { EntradaFaturamento } from '@/lib/vendasFaturamento';

/** Pedaço do período escolhido no gráfico: um dia, ou uma semana quando o período é longo */
export type RecorteEntradas = { inicio: string; fim: string };

type Filtro = 'todos' | 'pago' | 'pendente';
type Ordem = 'recentes' | 'valor';

type Venda = {
    chave: number; id_lead: number; lead: string; dia: string;
    closer: string | null; sdr: string | null; produtos: string[];
    linhas: EntradaFaturamento[]; total: number;
};

// "YYYY-MM-DD" → "24/11"; com ano quando pedir
const diaMes = (d: string, comAno = false) => `${d.slice(8, 10)}/${d.slice(5, 7)}${comAno ? `/${d.slice(0, 4)}` : ''}`;
const diaDaSemana = (d: string) => {
    const nome = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace('.', '');
    return nome.charAt(0).toUpperCase() + nome.slice(1);
};
const somar = (valores: number[]) => valores.reduce((s, v) => s + Math.round(v * 100), 0) / 100;
const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Guarda o que já veio, para abrir de novo sem buscar (a chave muda quando a Dashboard atualiza sozinha)
const cache = new Map<string, EntradaFaturamento[]>();

/**
 * Lista das vendas que somam o faturamento do período (pedido em 2026-11-29): abre ao clicar na
 * Receita Bruta ou no gráfico Faturamento no período. A soma é a mesma da Receita Bruta.
 */
export function EntradasFaturamento({ projectId, startDate, endDate, recorteInicial, versao, formatBRL, onFechar }: {
    projectId?: number; startDate?: string; endDate?: string;
    recorteInicial: RecorteEntradas | null; versao: number;
    formatBRL: (v: number) => string; onFechar: () => void;
}) {
    const chave = `${projectId ?? ''}|${startDate ?? ''}|${endDate ?? ''}|${versao}`;
    // Última resposta (lista ou erro) e de qual busca ela é
    const [resposta, setResposta] = useState<{ chave: string; entradas?: EntradaFaturamento[]; erro?: string } | null>(null);
    const [recorte, setRecorte] = useState<RecorteEntradas | null>(recorteInicial);
    const [filtro, setFiltro] = useState<Filtro>('todos');
    const [ordem, setOrdem] = useState<Ordem>('recentes');
    const [busca, setBusca] = useState('');
    const fechar = useRef<HTMLButtonElement>(null);

    // Enquanto a Dashboard atualiza sozinha (chave nova), a lista anterior fica na tela até a nova chegar
    const entradas = cache.get(chave) ?? resposta?.entradas ?? null;
    const erro = resposta?.chave === chave ? resposta.erro ?? null : null;

    useEffect(() => {
        if (cache.has(chave)) return;
        let cancelado = false;
        const params = new URLSearchParams();
        if (projectId) params.set('projectId', String(projectId));
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        fetch(`/api/faturamento/entradas?${params}`)
            .then(async r => {
                const j = await r.json();
                if (!r.ok) throw new Error(j.error || 'Erro ao buscar as entradas');
                return j.entradas as EntradaFaturamento[];
            })
            .then(lista => { cache.set(chave, lista); if (!cancelado) setResposta({ chave, entradas: lista }); })
            .catch(e => { if (!cancelado) setResposta({ chave, erro: e.message }); });
        return () => { cancelado = true; };
    }, [chave, projectId, startDate, endDate]);

    // Esc fecha; a página por trás não rola enquanto a lista está aberta
    useEffect(() => {
        fechar.current?.focus();
        const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onFechar(); };
        document.addEventListener('keydown', tecla);
        const overflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', tecla); document.body.style.overflow = overflow; };
    }, [onFechar]);

    // Recorte do gráfico e busca valem para os totais dos filtros; o filtro pago/pendente vem depois
    const { vendas, totais } = useMemo(() => {
        const termo = normalizar(busca.trim());
        const doRecorte = (entradas || []).filter(e => !recorte || (e.dia >= recorte.inicio && e.dia <= recorte.fim));

        // Linhas da mesma venda juntas (como a Receita Bruta conta as vendas)
        const porVenda = new Map<number, EntradaFaturamento[]>();
        for (const e of doRecorte) porVenda.set(e.venda, [...(porVenda.get(e.venda) || []), e]);

        const achadas = [...porVenda.values()].filter(linhas => !termo || linhas.some(l =>
            [l.lead, l.closer, l.sdr, l.forma, ...l.produtos].some(t => t && normalizar(t).includes(termo))));
        const todasLinhas = achadas.flat();
        const totais = {
            todos: somar(todasLinhas.map(l => l.valor)),
            pago: somar(todasLinhas.filter(l => l.status === 'pago').map(l => l.valor)),
            pendente: somar(todasLinhas.filter(l => l.status === 'pendente').map(l => l.valor)),
        };

        const vendas: Venda[] = achadas
            .map(linhas => linhas.filter(l => filtro === 'todos' || l.status === filtro))
            .filter(linhas => linhas.length > 0)
            .map(linhas => {
                const primeira = linhas[0];
                return {
                    chave: primeira.venda, id_lead: primeira.id_lead, lead: primeira.lead,
                    dia: linhas.reduce((d, l) => (l.dia < d ? l.dia : d), primeira.dia),
                    closer: primeira.closer, sdr: primeira.sdr,
                    // O produto costuma estar numa linha só da venda
                    produtos: [...new Set(linhas.flatMap(l => l.produtos))],
                    linhas, total: somar(linhas.map(l => l.valor)),
                };
            })
            .sort((a, b) => ordem === 'valor'
                ? b.total - a.total
                : (a.dia === b.dia ? b.total - a.total : (a.dia < b.dia ? 1 : -1)));
        return { vendas, totais };
    }, [entradas, recorte, busca, filtro, ordem]);

    const totalMostrado = somar(vendas.map(v => v.total));
    const lancamentos = vendas.reduce((n, v) => n + v.linhas.length, 0);
    const cruzaAno = !!startDate && !!endDate && startDate.slice(0, 4) !== endDate.slice(0, 4);
    const periodo = recorte
        ? (recorte.inicio === recorte.fim
            ? `${diaDaSemana(recorte.inicio)}, ${diaMes(recorte.inicio, cruzaAno)}`
            : `Semana de ${diaMes(recorte.inicio, cruzaAno)} a ${diaMes(recorte.fim, cruzaAno)}`)
        : (startDate && endDate ? (startDate === endDate ? diaMes(startDate, true) : `${diaMes(startDate, cruzaAno)} a ${diaMes(endDate, true)}`) : 'Mês atual');

    // Separador por dia, só na ordem por data
    const somaPorDia = new Map<string, number>();
    for (const v of vendas) somaPorDia.set(v.dia, somar([somaPorDia.get(v.dia) || 0, v.total]));

    const BOTOES_FILTRO: { id: Filtro; nome: string }[] = [
        { id: 'todos', nome: 'Tudo' }, { id: 'pago', nome: 'Pago' }, { id: 'pendente', nome: 'Pendente' },
    ];

    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center sm:p-4 bg-black/60" onClick={onFechar}>
            <div role="dialog" aria-modal="true" aria-labelledby="entradas-titulo"
                className="modal-surface w-full sm:max-w-3xl max-h-[92vh] sm:max-h-[85vh] rounded-t-2xl sm:rounded-2xl flex flex-col"
                style={{ border: '1px solid var(--border-str)', color: 'var(--text-pri)' }}
                onClick={e => e.stopPropagation()}>

                {/* Cabeçalho: período, total e filtros */}
                <div className="p-4 sm:p-5 border-b" style={{ borderColor: 'var(--border-str)' }}>
                    <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                            <h2 id="entradas-titulo" className="text-sm font-bold">Entradas do faturamento</h2>
                            <p className="text-[11px] text-sec mt-0.5">{periodo} · pago e pendente, pela data da venda</p>
                            <p className="text-2xl font-black mt-2 tabular-nums">{entradas ? formatBRL(totalMostrado) : '…'}</p>
                        </div>
                        <button ref={fechar} type="button" onClick={onFechar} aria-label="Fechar"
                            className="p-1.5 -mr-1.5 rounded-lg text-sec hover:text-pri transition-colors">
                            <X size={20} />
                        </button>
                    </div>

                    {recorte && (
                        <button type="button" onClick={() => setRecorte(null)}
                            className="filtro-entradas ativo mt-3 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold">
                            {recorte.inicio === recorte.fim ? `Só ${diaMes(recorte.inicio)}` : `Só a semana de ${diaMes(recorte.inicio)}`}
                            <X size={12} aria-hidden />
                            <span className="sr-only">: ver o período todo</span>
                        </button>
                    )}

                    {/* Filtros e busca na mesma linha quando cabem; senão a busca desce */}
                    <div className="mt-3 flex flex-wrap gap-2 items-center">
                        <div role="group" aria-label="Situação do pagamento" className="flex gap-1.5 flex-wrap">
                            {BOTOES_FILTRO.map(b => (
                                <button key={b.id} type="button" onClick={() => setFiltro(b.id)} aria-pressed={filtro === b.id}
                                    className={`filtro-entradas ${filtro === b.id ? 'ativo' : ''} rounded-lg px-2.5 py-1.5 text-[11px] font-semibold tabular-nums`}>
                                    {b.nome} <span className="font-black">{entradas ? formatBRL(totais[b.id]) : ''}</span>
                                </button>
                            ))}
                        </div>
                        {/* Campos com o estilo de todo o CRM (globals.css); o padding menor vai inline porque a regra global passa por cima do Tailwind */}
                        <div className="flex gap-2 ml-auto w-full sm:w-auto">
                            <div className="relative flex-1 sm:w-40 sm:flex-none">
                                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-sec pointer-events-none" aria-hidden />
                                <input type="search" value={busca} onChange={e => setBusca(e.target.value)}
                                    placeholder="Cliente, closer, produto" aria-label="Buscar nas entradas"
                                    className="campo-com-icone w-full min-w-0 text-[12px]" style={{ paddingTop: 5, paddingBottom: 5 }} />
                            </div>
                            <select value={ordem} onChange={e => setOrdem(e.target.value as Ordem)} aria-label="Ordem"
                                className="text-[11px] font-semibold" style={{ paddingTop: 5, paddingBottom: 5, paddingLeft: 8, paddingRight: 8 }}>
                                <option value="recentes">Mais recentes</option>
                                <option value="valor">Maior valor</option>
                            </select>
                        </div>
                    </div>
                </div>

                {/* Lista das vendas */}
                <div className="flex-1 overflow-y-auto custom-scrollbar p-3 sm:p-4">
                    {erro ? (
                        <p className="text-sm text-center py-10" style={{ color: '#f87171' }}>{erro}</p>
                    ) : !entradas ? (
                        <div className="space-y-2">
                            {[0, 1, 2, 3].map(i => <div key={i} className="h-16 rounded-xl animate-pulse" style={{ background: 'var(--bg-surface-3)' }} />)}
                        </div>
                    ) : vendas.length === 0 ? (
                        <p className="text-sm text-sec text-center py-10">
                            {busca.trim() ? 'Nenhuma venda encontrada nessa busca.' : 'Sem entradas nesse período.'}
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {vendas.map((v, i) => {
                                const novoDia = ordem === 'recentes' && (i === 0 || vendas[i - 1].dia !== v.dia);
                                const pessoas = [v.closer && `Closer ${v.closer}`, v.sdr && `SDR ${v.sdr}`].filter(Boolean).join(' · ');
                                return (
                                    <li key={v.chave}>
                                        {novoDia && (
                                            <div className={`flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-sec px-1 ${i === 0 ? 'mb-2' : 'mt-4 mb-2'}`}>
                                                <span>{diaDaSemana(v.dia)}, {diaMes(v.dia, cruzaAno)}</span>
                                                <span className="tabular-nums">{formatBRL(somaPorDia.get(v.dia) || 0)}</span>
                                            </div>
                                        )}
                                        <div className="rounded-xl p-3" style={{ background: 'var(--bg-app)', border: '1px solid var(--border-str)' }}>
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-bold truncate">{v.lead}</p>
                                                    <p className="text-[11px] text-sec mt-0.5">
                                                        {ordem === 'valor' && <>{diaMes(v.dia, cruzaAno)}{pessoas || v.produtos.length ? ' · ' : ''}</>}
                                                        {pessoas}
                                                        {pessoas && v.produtos.length > 0 ? ' · ' : ''}
                                                        {v.produtos.join(', ')}
                                                    </p>
                                                </div>
                                                <p className="text-[13px] font-black tabular-nums shrink-0">{formatBRL(v.total)}</p>
                                            </div>
                                            <ul className="mt-2 pt-2 border-t space-y-1" style={{ borderColor: 'var(--border)' }}>
                                                {v.linhas.map(l => (
                                                    <li key={l.id_venda} className="flex items-center justify-between gap-2 text-[11px]">
                                                        <span className="flex items-center gap-1.5 min-w-0 text-sec">
                                                            <span className="truncate">
                                                                {l.forma}{l.parcelas > 1 ? ` · ${l.parcelas}x` : ''}
                                                                {l.status === 'pago' && l.recebimento && l.recebimento !== l.dia ? ` · recebido ${diaMes(l.recebimento)}` : ''}
                                                            </span>
                                                            <span className={`${l.status === 'pago' ? 'selo-pago' : 'selo-pendente'} shrink-0 rounded-full px-1.5 py-px text-[10px] font-bold`}>
                                                                {l.status === 'pago' ? 'Pago' : 'Pendente'}
                                                            </span>
                                                        </span>
                                                        <span className="tabular-nums font-semibold shrink-0">{formatBRL(l.valor)}</span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {entradas && vendas.length > 0 && (
                    <div className="px-4 sm:px-5 py-3 border-t text-[11px] text-sec flex justify-between gap-3" style={{ borderColor: 'var(--border-str)' }}>
                        <span>{vendas.length} {vendas.length === 1 ? 'venda' : 'vendas'} · {lancamentos} {lancamentos === 1 ? 'lançamento' : 'lançamentos'}</span>
                        <span className="tabular-nums font-bold" style={{ color: 'var(--text-pri)' }}>{formatBRL(totalMostrado)}</span>
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}
