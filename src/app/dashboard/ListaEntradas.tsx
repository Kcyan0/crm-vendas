"use client";
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Search, X } from 'lucide-react';
import type { Entrada } from '@/lib/vendasFaturamento';
import { todayBrasilia } from '@/lib/brasilia';

/** Pedaço do período escolhido no gráfico: um dia, ou uma semana quando o período é longo */
export type RecorteEntradas = { inicio: string; fim: string };
export type TipoLista = 'faturamento' | 'caixa';

type Filtro = 'todos' | 'pago' | 'pendente';
type Ordem = 'recentes' | 'valor';
type Dados = { entradas: Entrada[]; semCaixa: number };

/** Um cartão da lista: as linhas de uma venda num mesmo dia */
type Cartao = {
    chave: string; venda: number; lead: string; dia: string;
    closer: string | null; sdr: string | null; produtos: string[];
    linhas: Entrada[]; total: number;
};

const TIPOS: Record<TipoLista, { titulo: string; regra: string; url: string }> = {
    faturamento: { titulo: 'Entradas do faturamento', regra: 'pago e pendente, pela data da venda', url: '/api/faturamento/entradas' },
    caixa: { titulo: 'Entradas do caixa', regra: 'só o pago, pela data do recebimento, já sem as taxas', url: '/api/caixa/entradas' },
};

// "YYYY-MM-DD" → "24/11"; com ano quando pedir
const diaMes = (d: string, comAno = false) => `${d.slice(8, 10)}/${d.slice(5, 7)}${comAno ? `/${d.slice(0, 4)}` : ''}`;
const diaDaSemana = (d: string) => {
    const nome = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)).replace('.', '');
    return nome.charAt(0).toUpperCase() + nome.slice(1);
};
// Soma inteira e arredonda no fim, como os cards: parcela do caixa pode ter fração de centavo
const somar = (valores: number[]) => Math.round(valores.reduce((s, v) => s + v, 0) * 100) / 100;
const normalizar = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

// Guarda o que já veio, para abrir de novo sem buscar (a chave muda quando a Dashboard atualiza sozinha)
const cache = new Map<string, Dados>();

/**
 * Lista do que soma a Receita Bruta (faturamento) ou o Caixa Líquido (caixa) no período (pedido em
 * 2026-11-29): abre ao clicar nos cards da Dashboard ou no gráfico Faturamento no período. A soma
 * é a mesma do card.
 */
export function ListaEntradas({ tipo, projectId, startDate, endDate, recorteInicial, versao, formatBRL, onFechar }: {
    tipo: TipoLista; projectId?: number; startDate?: string; endDate?: string;
    recorteInicial: RecorteEntradas | null; versao: number;
    formatBRL: (v: number) => string; onFechar: () => void;
}) {
    const { titulo, regra, url } = TIPOS[tipo];
    const chave = `${tipo}|${projectId ?? ''}|${startDate ?? ''}|${endDate ?? ''}|${versao}`;
    // Última resposta (lista ou erro) e de qual busca ela é
    const [resposta, setResposta] = useState<{ chave: string; dados?: Dados; erro?: string } | null>(null);
    const [recorte, setRecorte] = useState<RecorteEntradas | null>(recorteInicial);
    const [filtro, setFiltro] = useState<Filtro>('todos');
    const [ordem, setOrdem] = useState<Ordem>('recentes');
    const [busca, setBusca] = useState('');
    const fechar = useRef<HTMLButtonElement>(null);

    // Enquanto a Dashboard atualiza sozinha (chave nova), a lista anterior fica na tela até a nova chegar
    const dados = cache.get(chave) ?? resposta?.dados ?? null;
    const entradas = dados?.entradas ?? null;
    const erro = resposta?.chave === chave ? resposta.erro ?? null : null;

    useEffect(() => {
        if (cache.has(chave)) return;
        let cancelado = false;
        const params = new URLSearchParams();
        if (projectId) params.set('projectId', String(projectId));
        if (startDate) params.set('startDate', startDate);
        if (endDate) params.set('endDate', endDate);
        fetch(`${url}?${params}`)
            .then(async r => {
                const j = await r.json();
                if (!r.ok) throw new Error(j.error || 'Erro ao buscar as entradas');
                return { entradas: j.entradas as Entrada[], semCaixa: Number(j.semCaixa) || 0 };
            })
            .then(d => { cache.set(chave, d); if (!cancelado) setResposta({ chave, dados: d }); })
            .catch(e => { if (!cancelado) setResposta({ chave, erro: e.message }); });
        return () => { cancelado = true; };
    }, [chave, url, projectId, startDate, endDate]);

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
    const { cartoes, totais } = useMemo(() => {
        const termo = normalizar(busca.trim());
        const doRecorte = (entradas || []).filter(e => !recorte || (e.dia >= recorte.inicio && e.dia <= recorte.fim));

        // Busca por venda: achou o cliente, o closer ou um produto, vêm todas as linhas da venda
        const porVenda = new Map<number, Entrada[]>();
        for (const e of doRecorte) porVenda.set(e.venda, [...(porVenda.get(e.venda) || []), e]);
        const achadas = [...porVenda.values()]
            .filter(linhas => !termo || linhas.some(l =>
                [l.lead, l.closer, l.sdr, l.forma, ...l.produtos].some(t => t && normalizar(t).includes(termo))))
            .flat();
        const totais = {
            todos: somar(achadas.map(l => l.valor)),
            pago: somar(achadas.filter(l => l.status === 'pago').map(l => l.valor)),
            pendente: somar(achadas.filter(l => l.status === 'pendente').map(l => l.valor)),
        };

        // Um cartão por venda e dia (no caixa, as parcelas de uma venda caem em dias diferentes)
        const porCartao = new Map<string, Entrada[]>();
        for (const l of achadas) {
            if (filtro !== 'todos' && l.status !== filtro) continue;
            const k = `${l.venda}|${l.dia}`;
            porCartao.set(k, [...(porCartao.get(k) || []), l]);
        }
        const cartoes: Cartao[] = [...porCartao.entries()]
            .map(([k, linhas]) => {
                const primeira = linhas[0];
                return {
                    chave: k, venda: primeira.venda, lead: primeira.lead, dia: primeira.dia,
                    closer: primeira.closer, sdr: primeira.sdr,
                    // O produto costuma estar numa linha só da venda
                    produtos: [...new Set(linhas.flatMap(l => l.produtos))],
                    linhas, total: somar(linhas.map(l => l.valor)),
                };
            })
            .sort((a, b) => ordem === 'valor'
                ? b.total - a.total
                : (a.dia === b.dia ? b.total - a.total : (a.dia < b.dia ? 1 : -1)));
        return { cartoes, totais };
    }, [entradas, recorte, busca, filtro, ordem]);

    const totalMostrado = somar(cartoes.flatMap(c => c.linhas.map(l => l.valor)));
    const lancamentos = cartoes.reduce((n, c) => n + c.linhas.length, 0);
    const vendas = new Set(cartoes.map(c => c.venda)).size;
    const cruzaAno = !!startDate && !!endDate && startDate.slice(0, 4) !== endDate.slice(0, 4);
    const periodo = recorte
        ? (recorte.inicio === recorte.fim
            ? `${diaDaSemana(recorte.inicio)}, ${diaMes(recorte.inicio, cruzaAno)}`
            : `Semana de ${diaMes(recorte.inicio, cruzaAno)} a ${diaMes(recorte.fim, cruzaAno)}`)
        : (startDate && endDate ? (startDate === endDate ? diaMes(startDate, true) : `${diaMes(startDate, cruzaAno)} a ${diaMes(endDate, true)}`) : 'Mês atual');

    // Separador por dia, só na ordem por data
    const somaPorDia = new Map<string, number[]>();
    for (const c of cartoes) somaPorDia.set(c.dia, [...(somaPorDia.get(c.dia) || []), ...c.linhas.map(l => l.valor)]);

    const BOTOES_FILTRO: { id: Filtro; nome: string }[] = [
        { id: 'todos', nome: 'Tudo' }, { id: 'pago', nome: 'Pago' }, { id: 'pendente', nome: 'Pendente' },
    ];

    // Detalhe de cada linha: no faturamento, forma e situação; no caixa, qual parcela e de quando é a venda
    const detalhe = (l: Entrada) => {
        if (tipo === 'caixa') {
            return [
                l.forma,
                l.parcelas > 1 && l.parcela ? `parcela ${l.parcela}/${l.parcelas}` : null,
                // Taxa do gateway: mostra quanto era antes dela
                l.bruto != null && Math.abs(l.bruto - l.valor) >= 0.01 ? `bruto ${formatBRL(l.bruto)}` : null,
            ].filter(Boolean).join(' · ');
        }
        return [
            l.forma,
            l.parcelas > 1 ? `${l.parcelas}x` : null,
            l.status === 'pago' && l.recebimento && l.recebimento !== l.dia ? `recebido ${diaMes(l.recebimento)}` : null,
            // Pendente: a data de "Previsão de recebimento" do formulário da venda (pedido em 2026-11-29)
            l.status === 'pendente'
                ? (l.recebimento ? `previsão ${diaMes(l.recebimento, l.recebimento.slice(0, 4) !== l.dia.slice(0, 4))}` : 'sem previsão')
                : null,
        ].filter(Boolean).join(' · ');
    };

    // Caixa: venda num dia e dinheiro em outro fica explícito embaixo da linha (pedido em 2026-11-29).
    // Ex.: vendeu em 01/10, pagou em 17/11 → entra no caixa de 17/11, não no de outubro
    const hoje = todayBrasilia();
    const vendaEmOutroDia = (l: Entrada) => {
        if (tipo !== 'caixa' || !l.diaVenda) return null;
        const comAno = l.diaVenda.slice(0, 4) !== l.dia.slice(0, 4);
        const venda = diaMes(l.diaVenda, comAno);
        const dia = diaMes(l.dia, comAno);
        const futuro = l.dia > hoje; // parcela de cartão que ainda vai cair, num período que passa de hoje
        const pagamento = l.parcelas > 1 && l.parcela
            ? `parcela ${l.parcela}/${l.parcelas} ${futuro ? 'cai em' : 'paga em'}`
            : (futuro ? 'cai em' : 'pago em');
        return { venda, pagamento, dia, verbo: futuro ? 'entra' : 'entrou' };
    };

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
                            <h2 id="entradas-titulo" className="text-sm font-bold">{titulo}</h2>
                            <p className="text-[11px] text-sec mt-0.5">{periodo} · {regra}</p>
                            <p className="text-2xl font-black mt-2 tabular-nums">{entradas ? formatBRL(totalMostrado) : '…'}</p>
                            {tipo === 'caixa' && (dados?.semCaixa || 0) > 0 && (
                                <p className="text-[11px] text-sec mt-1">
                                    {dados!.semCaixa === 1
                                        ? '1 pagamento com taxa de 100% (como a TMB) não soma no caixa.'
                                        : `${dados!.semCaixa} pagamentos com taxa de 100% (como a TMB) não somam no caixa.`}
                                </p>
                            )}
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
                        {/* O caixa é só pago: o filtro pago/pendente é do faturamento */}
                        {tipo === 'faturamento' && (
                            <div role="group" aria-label="Situação do pagamento" className="flex gap-1.5 flex-wrap">
                                {BOTOES_FILTRO.map(b => (
                                    <button key={b.id} type="button" onClick={() => setFiltro(b.id)} aria-pressed={filtro === b.id}
                                        className={`filtro-entradas ${filtro === b.id ? 'ativo' : ''} rounded-lg px-2.5 py-1.5 text-[11px] font-semibold tabular-nums`}>
                                        {b.nome} <span className="font-black">{entradas ? formatBRL(totais[b.id]) : ''}</span>
                                    </button>
                                ))}
                            </div>
                        )}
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
                    ) : cartoes.length === 0 ? (
                        <p className="text-sm text-sec text-center py-10">
                            {busca.trim() ? 'Nenhuma venda encontrada nessa busca.' : 'Sem entradas nesse período.'}
                        </p>
                    ) : (
                        <ul className="space-y-2">
                            {cartoes.map((c, i) => {
                                const novoDia = ordem === 'recentes' && (i === 0 || cartoes[i - 1].dia !== c.dia);
                                const pessoas = [c.closer && `Closer ${c.closer}`, c.sdr && `SDR ${c.sdr}`].filter(Boolean).join(' · ');
                                return (
                                    <li key={c.chave}>
                                        {novoDia && (
                                            <div className={`flex items-center justify-between text-[10px] font-bold uppercase tracking-wide text-sec px-1 ${i === 0 ? 'mb-2' : 'mt-4 mb-2'}`}>
                                                <span>{diaDaSemana(c.dia)}, {diaMes(c.dia, cruzaAno)}</span>
                                                <span className="tabular-nums">{formatBRL(somar(somaPorDia.get(c.dia) || []))}</span>
                                            </div>
                                        )}
                                        <div className="rounded-xl p-3" style={{ background: 'var(--bg-app)', border: '1px solid var(--border-str)' }}>
                                            <div className="flex items-start justify-between gap-3">
                                                <div className="min-w-0">
                                                    <p className="text-[13px] font-bold truncate">{c.lead}</p>
                                                    <p className="text-[11px] text-sec mt-0.5">
                                                        {ordem === 'valor' && <>{diaMes(c.dia, cruzaAno)}{pessoas || c.produtos.length ? ' · ' : ''}</>}
                                                        {pessoas}
                                                        {pessoas && c.produtos.length > 0 ? ' · ' : ''}
                                                        {c.produtos.join(', ')}
                                                    </p>
                                                </div>
                                                <p className="text-[13px] font-black tabular-nums shrink-0">{formatBRL(c.total)}</p>
                                            </div>
                                            <ul className="mt-2 pt-2 border-t space-y-1" style={{ borderColor: 'var(--border)' }}>
                                                {c.linhas.map(l => {
                                                    const outroDia = vendaEmOutroDia(l);
                                                    return (
                                                        <li key={`${l.id_venda}-${l.parcela ?? 0}`} className="text-[11px]">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <span className="flex items-center gap-1.5 min-w-0 text-sec">
                                                                    <span className="truncate">{detalhe(l)}</span>
                                                                    {tipo === 'faturamento' && (
                                                                        <span className={`${l.status === 'pago' ? 'selo-pago' : 'selo-pendente'} shrink-0 rounded-full px-1.5 py-px text-[10px] font-bold`}>
                                                                            {l.status === 'pago' ? 'Pago' : 'Pendente'}
                                                                        </span>
                                                                    )}
                                                                </span>
                                                                <span className="tabular-nums font-semibold shrink-0">{formatBRL(l.valor)}</span>
                                                            </div>
                                                            {outroDia && (
                                                                <p className="text-[10px] text-sec mt-0.5">
                                                                    Venda em <span className="font-bold text-pri">{outroDia.venda}</span>
                                                                    {' · '}{outroDia.pagamento} <span className="font-bold text-pri">{outroDia.dia}</span>
                                                                    {' → '}{outroDia.verbo} no caixa de <span className="font-bold text-pri">{outroDia.dia}</span>
                                                                </p>
                                                            )}
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </div>

                {entradas && cartoes.length > 0 && (
                    <div className="px-4 sm:px-5 py-3 border-t text-[11px] text-sec flex justify-between gap-3" style={{ borderColor: 'var(--border-str)' }}>
                        <span>
                            {tipo === 'caixa'
                                ? `${lancamentos} ${lancamentos === 1 ? 'recebimento' : 'recebimentos'} · ${vendas} ${vendas === 1 ? 'venda' : 'vendas'}`
                                : `${vendas} ${vendas === 1 ? 'venda' : 'vendas'} · ${lancamentos} ${lancamentos === 1 ? 'lançamento' : 'lançamentos'}`}
                        </span>
                        <span className="tabular-nums font-bold" style={{ color: 'var(--text-pri)' }}>{formatBRL(totalMostrado)}</span>
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}
