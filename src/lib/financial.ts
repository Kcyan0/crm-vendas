/**
 * true quando um pagamento do formulário de venda ficaria "pago" com data depois de hoje.
 * Isso faria o valor entrar no caixa sozinho quando a data chegasse; dinheiro futuro deve ficar Pendente.
 * A entrada (quando há) é sempre gravada como paga na data da venda.
 * Datas no formato YYYY-MM-DD.
 */
export function pagoComDataFutura(
    p: { valor?: string | number; valor_entrada?: string | number; status_pagamento?: string; data_recebimento_custom?: string },
    dataVenda: string,
    hoje: string
): boolean {
    const valorTotal = parseFloat(String(p.valor ?? '')) || 0;
    const entrada = parseFloat(String(p.valor_entrada ?? '')) || 0;
    const temEntrada = entrada > 0 && entrada < valorTotal;
    const pago = (p.status_pagamento || 'pago') === 'pago';
    const recebimento = pago ? (p.data_recebimento_custom || dataVenda) : null;
    return (temEntrada && dataVenda > hoje) || (!!recebimento && recebimento > hoje);
}

// Strip "(Entrada)" / "(Parcelas)" suffixes so we get the base gateway name
export function baseGateway(forma: string): string {
    return (forma || 'PIX').replace(/ \(Entrada\)| \(Parcelas\)/g, '').trim();
}

/**
 * Calculate how much of a venda row's caixa falls within [startDate, endDate].
 * Uses data_recebimento (plain YYYY-MM-DD) as the date of the FIRST installment.
 * Each subsequent installment lands on the same day of month, 1 month later.
 * Comparison is date-aware (YYYY-MM-DD), so day-level filters work correctly.
 */
export function caixaInPeriod(row: any, startDate: string, endDate: string): number {
    let total = 0;
    for (const p of parcelasNoPeriodo(row, startDate, endDate)) total += p.valor;
    return total;
}

/**
 * As parcelas de uma linha de venda que caem em [startDate, endDate], com data e valor líquido:
 * a conta do caixaInPeriod, parcela por parcela (a lista de entradas do caixa na Dashboard mostra cada uma).
 */
export function parcelasNoPeriodo(
    row: {
        numero_parcelas?: number | null; valor_liquido_caixa?: number | string | null; valor_bruto?: number | string | null;
        data_recebimento?: string | null; data_venda?: string | null;
    },
    startDate: string, endDate: string,
): { numero: number; dia: string; valor: number }[] {
    const parcelas = row.numero_parcelas || 1;
    const totalLiq = row.valor_liquido_caixa != null
        ? parseFloat(String(row.valor_liquido_caixa))
        : (parseFloat(String(row.valor_bruto)) || 0);
    const valorParcela = totalLiq / parcelas;

    // data_recebimento is stored as YYYY-MM-DD (local date, no TZ)
    const rawDate = (row.data_recebimento || (row.data_venda || '').substring(0, 10));
    if (!rawDate) return [];

    const dateParts = rawDate.split('-');
    if (dateParts.length < 3) return [];

    const [y, m, d] = dateParts.map(Number);

    const noPeriodo: { numero: number; dia: string; valor: number }[] = [];
    for (let i = 0; i < parcelas; i++) {
        // Compute Y-M-D of this installment: same day, i months later
        let instY = y;
        let instM = m - 1 + i; // zero-indexed
        instY += Math.floor(instM / 12);
        instM = instM % 12;

        // Build YYYY-MM-DD string for this installment
        const instDateStr = `${instY}-${String(instM + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;

        // Compare as strings — lexicographic date comparison works for YYYY-MM-DD
        if (instDateStr >= startDate && instDateStr <= endDate) {
            noPeriodo.push({ numero: i + 1, dia: instDateStr, valor: valorParcela });
        }
    }
    return noPeriodo;
}
