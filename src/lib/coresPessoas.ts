/**
 * Cor de cada pessoa no Acompanhamento de Metas da Dashboard (pedido em 2026-11-29).
 *
 * Paleta fixa, que não depende da cor escolhida em Aparência, com tons legíveis nos modos Preto,
 * Cinza (grafite) e Branco. Sem amarelo nem dourado: o #FFD700 marca o que passou da meta.
 * Primeiro os tons fortes; os claros só entram quando o time passa de uns 12.
 */
export const PALETA_PESSOAS = [
    '#3B82F6', // azul
    '#F97316', // laranja
    '#22C55E', // verde
    '#D946EF', // magenta
    '#06B6D4', // ciano
    '#EF4444', // vermelho
    '#84CC16', // verde-limão
    '#C4B5FD', // lavanda
    '#14B8A6', // verde-água
    '#EC4899', // rosa
    '#0EA5E9', // azul-céu
    '#FCA5A5', // salmão
    '#5EEAD4', // água-marinha
    '#6366F1', // índigo
    '#94A3B8', // cinza-azulado
    '#A855F7', // roxo
    '#93C5FD', // azul claro
    '#FDBA74', // pêssego
    '#86EFAC', // verde claro
    '#F9A8D4', // rosa claro
];

/** Abaixo disso, duas cores na mesma coluna (SDRs ou closers) ficam parecidas demais (distância no espaço OKLab) */
const PARECIDAS = 0.12;

const linear = (c: number) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
function oklab(hex: string): [number, number, number] {
    const [r, g, b] = [1, 3, 5].map(i => linear(parseInt(hex.slice(i, i + 2), 16)));
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [
        0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
        1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
    ];
}
const distancia = (a: string, b: string) => {
    const x = oklab(a), y = oklab(b);
    return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
};

/**
 * Uma cor diferente para cada pessoa, SDRs e closers juntos. Vai pela ordem do id_usuario, então a
 * mesma pessoa fica com a mesma cor mesmo que a lista mude de ordem, e quem entra depois (id maior)
 * não mexe na cor de ninguém. Cada um pega a primeira cor livre da paleta que não seja parecida com
 * as que já estão na sua coluna; se nenhuma servir, a livre mais diferente delas.
 */
export function coresDasPessoas(pessoas: { id_usuario: number; tipo: string }[]): Map<number, string> {
    const cores = new Map<number, string>();
    const porColuna = new Map<string, string[]>();
    const umaVezCada = [...new Map(pessoas.map(p => [p.id_usuario, p])).values()].sort((a, b) => a.id_usuario - b.id_usuario);

    for (const p of umaVezCada) {
        const naColuna = porColuna.get(p.tipo) || [];
        const usadas = new Set(cores.values());
        const livres = PALETA_PESSOAS.filter(c => !usadas.has(c));
        let cor: string;
        if (livres.length === 0) {
            cor = PALETA_PESSOAS[cores.size % PALETA_PESSOAS.length]; // time maior que a paleta: repete
        } else {
            const maisPerto = (c: string) => (naColuna.length ? Math.min(...naColuna.map(o => distancia(c, o))) : Infinity);
            cor = livres.find(c => maisPerto(c) >= PARECIDAS)
                ?? livres.reduce((melhor, c) => (maisPerto(c) > maisPerto(melhor) ? c : melhor), livres[0]);
        }
        cores.set(p.id_usuario, cor);
        porColuna.set(p.tipo, [...naColuna, cor]);
    }
    return cores;
}
