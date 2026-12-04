/**
 * Texto da aula na tela de quem assiste (pedido em 2026-12-03).
 *
 * No editor, um <br> no fim do parágrafo (Shift+Enter no fim da linha, ou texto colado) aparece como uma linha
 * em branco: o editor põe um <br> a mais para essa linha existir. O navegador ignora o último <br> de um bloco,
 * e a linha sumia na aula. Aqui o <br> do fim de parágrafo, item, título ou citação ganha um <br> a mais,
 * e a aula fica com as mesmas linhas em branco do editor.
 *
 * Só na exibição: o que está gravado e o que o editor carrega e salva não mudam
 * (se mudasse no que o editor carrega, cada edição somaria uma linha).
 * Recebe o HTML já limpo pelo servidor (src/lib/textoAula.ts); só acrescenta <br>.
 */
const BR_NO_FIM_DO_BLOCO = /(<br\s*\/?>)((?:\s|<\/(?:strong|em|u|a)>)*<\/(?:p|li|h2|h3|blockquote)>)/gi;

export function htmlParaTela(html: string): string {
    return html.replace(BR_NO_FIM_DO_BLOCO, '$1<br />$2');
}
