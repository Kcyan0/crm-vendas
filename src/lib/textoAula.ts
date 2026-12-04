/**
 * Texto da aula da Trilha com formatação (pedido em 2026-12-03).
 *
 * O Admin escreve num editor visual; o texto vai para o banco como HTML e aparece para todo o time.
 * Por isso o HTML é limpo no servidor duas vezes: ao salvar (PATCH) e ao entregar para a tela (GET).
 * Só passam as tags da lista abaixo; link só http/https, sempre em aba nova.
 *
 * Aulas antigas têm texto puro com quebras de linha: cada linha vira um parágrafo na hora de mostrar,
 * sem mexer no banco. Só quando o Admin salva de novo é que o texto passa a ser guardado como HTML.
 *
 * Só para o servidor (usa sanitize-html). O ajuste do <br> no fim do parágrafo, só para a tela do membro,
 * fica em src/lib/textoAulaTela.ts (aqui não: o editor carrega este mesmo HTML).
 */
import sanitizeHtml from 'sanitize-html';

/** Tags que o texto da aula pode ter (o que a barra do editor faz) */
export const TAGS_DO_TEXTO = ['p', 'br', 'strong', 'em', 'u', 'h2', 'h3', 'ul', 'ol', 'li', 'blockquote', 'a'];

/** Limite de texto visível, o mesmo da caixa antiga */
export const LIMITE_TEXTO_AULA = 20000;
/** Limite do HTML guardado (texto + formatação), só para barrar abuso */
export const LIMITE_HTML_AULA = 120000;

const LINK_VALIDO = /^https?:\/\/[^\s<>"']+$/i;

const OPCOES: sanitizeHtml.IOptions = {
    allowedTags: TAGS_DO_TEXTO,
    allowedAttributes: { a: ['href', 'target', 'rel'] },
    allowedSchemes: ['http', 'https'],
    allowedSchemesAppliedToAttributes: ['href'],
    allowProtocolRelative: false,
    disallowedTagsMode: 'discard',
    transformTags: {
        b: 'strong',
        i: 'em',
        h1: 'h2',
        h4: 'h3',
        h5: 'h3',
        h6: 'h3',
        // Link fora de http/https vira texto (span não está na lista, então só o texto fica)
        a: (_tag, attribs): sanitizeHtml.Tag => {
            const href = (attribs.href || '').trim();
            if (!LINK_VALIDO.test(href)) return { tagName: 'span', attribs: {} };
            return { tagName: 'a', attribs: { href, target: '_blank', rel: 'noopener noreferrer' } };
        },
    },
};

const PARAGRAFO_VAZIO = '<p>(?:\\s|&nbsp;|<br\\s*/?>)*</p>';
const VAZIOS_NAS_PONTAS = new RegExp(`^(?:\\s|${PARAGRAFO_VAZIO})+|(?:\\s|${PARAGRAFO_VAZIO})+$`, 'g');

/** O texto já é HTML do editor? (o editor sempre começa com um bloco: parágrafo, título, lista ou citação) */
export function ehHtmlDoEditor(s: string): boolean {
    return /^\s*<(p|h[1-6]|ul|ol|blockquote)[\s>]/i.test(s);
}

function escapar(s: string): string {
    return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * Texto puro (aulas antigas) → HTML: cada linha vira um parágrafo e linha em branco vira parágrafo vazio.
 * Os parágrafos não têm espaço entre si, então o texto fica igual ao que aparecia antes.
 */
export function textoParaHtml(texto: string): string {
    return texto.replace(/\r\n?/g, '\n').trim().split('\n')
        .map(linha => (linha.trim() ? `<p>${escapar(linha)}</p>` : '<p></p>'))
        .join('');
}

/** Limpa o HTML com a lista fechada de tags e tira parágrafos vazios do começo e do fim */
export function limparHtmlDaAula(html: string): string {
    return sanitizeHtml(html, OPCOES).replace(VAZIOS_NAS_PONTAS, '');
}

/** Quantos caracteres de texto o HTML tem (sem as tags) */
export function tamanhoVisivel(html: string): number {
    const texto = sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} });
    return texto.replace(/&(?:amp|lt|gt|quot|nbsp|#39|#x27);/g, '_').trim().length;
}

/** Texto da aula como chega na tela: sempre HTML limpo; texto antigo vira parágrafos. Vazio → null */
export function htmlDaAula(texto: string | null | undefined): string | null {
    if (!texto || !texto.trim()) return null;
    const limpo = limparHtmlDaAula(ehHtmlDoEditor(texto) ? texto : textoParaHtml(texto));
    return limpo ? limpo : null;
}
