/**
 * Ajusta o HTML colado no editor do texto da aula (pedido em 2026-12-03).
 *
 * O editor já descarta o que não conhece (cores, fontes, tamanhos) e entende o negrito e o itálico
 * do Google Docs e do Word. Falta o que eles mandam de um jeito próprio:
 * - Word no computador manda lista como parágrafos com "mso-list" e o marcador escrito à mão: viram <ul>/<ol>;
 * - Título 1 vira o nosso Título (h2) e Título 4 a 6 viram Subtítulo (h3);
 * - link do Google Docs vem com o texto sublinhado à parte: tira, porque o link já tem o próprio sublinhado.
 */
export function ajeitarColagem(html: string): string {
  if (typeof DOMParser === "undefined") return html;
  const doc = new DOMParser().parseFromString(html, "text/html");
  const corpo = doc.body;

  for (const h of Array.from(corpo.querySelectorAll("h1, h4, h5, h6"))) trocarTag(doc, h, h.tagName === "H1" ? "h2" : "h3");

  for (const el of Array.from(corpo.querySelectorAll<HTMLElement>("a [style], a u"))) {
    if (el.tagName === "U") el.replaceWith(...Array.from(el.childNodes));
    else el.style.textDecoration = "";
  }

  const itens = Array.from(corpo.querySelectorAll("p")).filter(p => /mso-list\s*:\s*l\d+\s+level\d+/i.test(p.getAttribute("style") || ""));
  if (itens.length) {
    // Parágrafos de lista seguidos formam uma lista só
    const grupos: Element[][] = [];
    for (const p of itens) {
      const ultimo = grupos[grupos.length - 1];
      if (ultimo && ultimo[ultimo.length - 1].nextElementSibling === p) ultimo.push(p);
      else grupos.push([p]);
    }
    for (const grupo of grupos) montarLista(doc, grupo);
  }
  return corpo.innerHTML;
}

function trocarTag(doc: Document, el: Element, tag: string) {
  const novo = doc.createElement(tag);
  while (el.firstChild) novo.appendChild(el.firstChild);
  el.replaceWith(novo);
}

/** Uma sequência de parágrafos de lista do Word → <ul>/<ol>, com sublistas pelo nível */
function montarLista(doc: Document, grupo: Element[]) {
  const pilha: { nivel: number; lista: HTMLElement }[] = [];
  let raiz: HTMLElement | null = null;

  for (const p of grupo) {
    const nivel = Number(/level(\d+)/i.exec(p.getAttribute("style") || "")?.[1] ?? 1);
    // O marcador ("·", "1.", "a)") vem num span com mso-list:Ignore
    const marcador = p.querySelector('[style*="mso-list:Ignore" i], [style*="mso-list: Ignore" i]');
    const textoMarcador = (marcador?.textContent ?? "").replace(/ /g, " ").trim();
    const numerada = /^\(?([0-9]+|[a-z]|[ivxlcdm]+)[.)]/i.test(textoMarcador);
    marcador?.remove();

    const li = doc.createElement("li");
    while (p.firstChild) li.appendChild(p.firstChild);

    while (pilha.length && pilha[pilha.length - 1].nivel > nivel) pilha.pop();
    if (!pilha.length && raiz) pilha.push({ nivel, lista: raiz });
    let topo = pilha[pilha.length - 1];
    if (!topo || topo.nivel < nivel) {
      const nova = doc.createElement(numerada ? "ol" : "ul");
      if (topo) (topo.lista.lastElementChild ?? topo.lista.appendChild(doc.createElement("li"))).appendChild(nova);
      else raiz = nova;
      topo = { nivel, lista: nova };
      pilha.push(topo);
    }
    topo.lista.appendChild(li);
  }
  if (raiz) grupo[0].before(raiz);
  for (const p of grupo) p.remove();
}
