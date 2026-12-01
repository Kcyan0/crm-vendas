/**
 * Motivos do Loss: lista fixa para dar para analisar por que as vendas se perdem.
 * O detalhe em texto é obrigatório em todos os motivos (pedido em 2026-12-01; antes só em "Outro").
 * Vale ao mover para Loss: os Loss antigos sem detalhe ficam como estão.
 * Mudar um texto daqui não muda os leads já gravados com o texto antigo.
 */
export const MOTIVO_LOSS_OUTRO = 'Outro';

export const MOTIVOS_LOSS = [
    'Sem dinheiro / preço',
    'Não é o momento',
    'Não viu valor na oferta',
    'Sumiu / parou de responder',
    'Fechou com outro',
    'Sem perfil / não qualificado',
    MOTIVO_LOSS_OUTRO,
] as const;

export const ERRO_MOTIVO_LOSS = 'Escolha o motivo do Loss';
export const ERRO_DETALHE_LOSS = 'Escreva o detalhe do Loss';

/**
 * Mensagem de erro, ou null quando motivo e detalhe estão certos. A mesma regra na tela e na API
 * (/api/leads), que é o único caminho que grava um lead em Loss. Só espaços não contam como detalhe.
 */
export function validarMotivoLoss(motivo: unknown, detalhe: unknown): string | null {
    if (typeof motivo !== 'string' || !(MOTIVOS_LOSS as readonly string[]).includes(motivo)) {
        return ERRO_MOTIVO_LOSS;
    }
    const textoDetalhe = typeof detalhe === 'string' ? detalhe.trim() : '';
    if (!textoDetalhe) {
        return ERRO_DETALHE_LOSS;
    }
    return null;
}
