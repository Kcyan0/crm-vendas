"use client";

/** Peças das telas da Trilha (lista de módulos, módulo e aula) */

import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type TextareaHTMLAttributes } from "react";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Check, GripVertical, Loader2, Lock } from "lucide-react";
import type { FuncaoTrilha } from "@/lib/trilha";

export const RED = "#ef4444";

/** Chamada às rotas /api/trilha: devolve o JSON ou lança o erro que a rota mandou */
export async function api<T = Record<string, unknown>>(url: string, metodo: "GET" | "POST" | "PUT" | "PATCH" | "DELETE" = "GET", corpo?: unknown): Promise<T> {
  const res = await fetch(url, {
    method: metodo,
    headers: corpo === undefined ? undefined : { "Content-Type": "application/json" },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `Erro ${res.status}`);
  return data as T;
}

export const erroTexto = (e: unknown) => (e instanceof Error ? e.message : "Algo deu errado");

// ── Endereços ───────────────────────────────────────────────────────────────────
const param = (f: FuncaoTrilha | null | undefined) => (f ? `?trilha=${f.toLowerCase()}` : "");
export const hrefTrilha = (f?: FuncaoTrilha | null) => `/trilha${param(f)}`;
export const hrefModulo = (id: number, f?: FuncaoTrilha | null) => `/trilha/${id}${param(f)}`;
export const hrefAula = (idModulo: number, idAula: number, f?: FuncaoTrilha | null) => `/trilha/${idModulo}/${idAula}${param(f)}`;

// ── "Ver como" (Admin/Expert): conferir a tela como o time vê, sem os botões de edição ──
const CHAVE_VER_COMO = "trilha_ver_como_time";
const EVENTO_VER_COMO = "trilha-ver-como";
function lerVerComo() {
  try { return localStorage.getItem(CHAVE_VER_COMO) === "1"; } catch { return false; }
}
function assinarVerComo(aviso: () => void) {
  window.addEventListener(EVENTO_VER_COMO, aviso);
  window.addEventListener("storage", aviso);
  return () => { window.removeEventListener(EVENTO_VER_COMO, aviso); window.removeEventListener("storage", aviso); };
}
export function useVerComoTime(): [boolean, (v: boolean) => void] {
  const valor = useSyncExternalStore(assinarVerComo, lerVerComo, () => false);
  const mudar = (v: boolean) => {
    try { localStorage.setItem(CHAVE_VER_COMO, v ? "1" : "0"); } catch { /* sem armazenamento: vale só nesta tela */ }
    window.dispatchEvent(new Event(EVENTO_VER_COMO));
  };
  return [valor, mudar];
}

const estiloAba = (ativa: boolean): React.CSSProperties => ativa
  ? { background: "var(--accent)", color: "var(--accent-text)" }
  : { background: "transparent", color: "var(--text-sec)" };

export function Abas<T extends string>({ rotulo, opcoes, valor, onMudar, prefixo }: {
  rotulo: string; opcoes: { valor: T; texto: string }[]; valor: T; onMudar: (v: T) => void; prefixo?: string;
}) {
  return (
    <div role="group" aria-label={rotulo} className="flex items-center gap-1 p-1 rounded-xl" style={{ background: "var(--bg-sidebar)" }}>
      {prefixo && <span className="text-xs font-bold pl-2 pr-1" style={{ color: "var(--text-sec)" }}>{prefixo}</span>}
      {opcoes.map(o => (
        <button key={o.valor} type="button" aria-pressed={valor === o.valor} onClick={() => onMudar(o.valor)}
          className="min-h-[40px] px-4 rounded-lg text-sm font-bold transition-colors" style={estiloAba(valor === o.valor)}>
          {o.texto}
        </button>
      ))}
    </div>
  );
}

/** Botão "Ver como Membro / Admin" do desenho */
export function VerComo({ comoTime, onMudar }: { comoTime: boolean; onMudar: (v: boolean) => void }) {
  return (
    <Abas rotulo="Ver como" prefixo="Ver como" valor={comoTime ? "membro" : "admin"} onMudar={v => onMudar(v === "membro")}
      opcoes={[{ valor: "membro", texto: "Membro" }, { valor: "admin", texto: "Admin" }]} />
  );
}

export function AvisoEdicao() {
  return (
    <div role="status" className="flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-semibold"
      style={{ background: "rgba(var(--accent-rgb),0.10)", border: "1px solid rgba(var(--accent-rgb),0.45)", color: "var(--text-pri)" }}>
      Modo edição: só Admin e Expert veem estes botões. O time vê a trilha pronta, sem nada para editar.
    </div>
  );
}

// ── Capa, barra, selo ───────────────────────────────────────────────────────────
// Capa só com a cor: os módulos não têm número na tela, o título diz qual é (pedido em 2026-12-03)
export function Capa({ cor, bloqueado, concluido, className = "", tamanho = "cartao" }: {
  cor: string; bloqueado?: boolean; concluido?: boolean; className?: string; tamanho?: "cartao" | "quadrado";
}) {
  const estilo: React.CSSProperties = bloqueado
    ? { background: "var(--bg-surface-3)", color: "var(--text-pri)" }
    : { background: cor, color: "#0A0A0A" };
  return (
    <div className={`flex ${tamanho === "cartao" ? "h-[88px] items-end justify-end px-4 pb-3.5" : "w-16 h-16 rounded-2xl items-center justify-center flex-none"} ${className}`} style={estilo}>
      {tamanho === "cartao" && bloqueado && <Lock size={22} aria-label="Bloqueado" />}
      {tamanho === "cartao" && concluido && <Check size={24} strokeWidth={3} aria-label="Concluído" />}
    </div>
  );
}

export function Barra({ feitas, total, concluido, grossa }: { feitas: number; total: number; concluido?: boolean; grossa?: boolean }) {
  const pct = total ? Math.round((feitas / total) * 100) : 0;
  return (
    <div className={`${grossa ? "h-2" : "h-1.5"} rounded-full overflow-hidden`} style={{ background: "var(--bg-surface-3)" }}
      role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={feitas} aria-label={`${feitas} de ${total} aulas feitas`}>
      <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: concluido ? "#4ADE80" : "var(--accent)" }} />
    </div>
  );
}

const COR_TAG: Record<string, React.CSSProperties> = {
  "Prática": { background: "rgba(251,146,60,0.22)", color: "#FED7AA" },
  "Medido pelo CRM": { background: "rgba(74,222,128,0.18)", color: "#BBF7D0" },
  "Texto": { background: "var(--bg-surface-3)", color: "var(--text-pri)" },
};
export function Tag({ rotulo }: { rotulo: string }) {
  return (
    <span className="px-2.5 py-1 rounded-full text-xs font-bold whitespace-nowrap selo-trilha"
      style={COR_TAG[rotulo] ?? { background: "rgba(96,165,250,0.22)", color: "#BFDBFE" }}>
      {rotulo}
    </span>
  );
}

/** Círculo da aula: ✓ feita, número, ou destaque na atual */
export function MarcaAula({ numero, feita, atual, pequena }: { numero: number; feita?: boolean; atual?: boolean; pequena?: boolean }) {
  const estilo: React.CSSProperties = feita
    ? { background: "var(--text-pri)", color: "var(--bg-app)" }
    : atual ? { background: "var(--accent)", color: "var(--accent-text)" } : { background: "var(--bg-surface-3)", color: "var(--text-pri)" };
  return (
    <span className={`${pequena ? "w-7 h-7 text-xs" : "w-8 h-8 text-[13px]"} flex-none rounded-full flex items-center justify-center font-black`} style={estilo}
      aria-label={feita ? "Feita" : undefined}>
      {feita ? <Check size={pequena ? 14 : 16} strokeWidth={3} /> : numero}
    </span>
  );
}

// ── Confirmação de exclusão ─────────────────────────────────────────────────────
export function Confirmar({ titulo, texto, botao, ocupado, erro, onCancelar, onConfirmar }: {
  titulo: string; texto: string; botao: string; ocupado: boolean; erro: string | null; onCancelar: () => void; onConfirmar: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={() => !ocupado && onCancelar()}>
      <div role="dialog" aria-modal="true" aria-labelledby="titulo-confirmar" className="modal-surface glass-panel w-full max-w-md p-6 border border-str rounded-2xl shadow-2xl flex flex-col gap-4"
        onClick={e => e.stopPropagation()}>
        <h2 id="titulo-confirmar" className="text-xl font-black" style={{ color: "var(--text-pri)" }}>{titulo}</h2>
        <p className="text-[15px] leading-relaxed" style={{ color: "var(--text-sec)" }}>{texto}</p>
        {erro && <p className="text-sm" style={{ color: RED }}>{erro}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" autoFocus onClick={onCancelar} disabled={ocupado}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold border border-str" style={{ color: "var(--text-pri)" }}>Cancelar</button>
          <button type="button" onClick={onConfirmar} disabled={ocupado}
            className="min-h-[44px] px-4 rounded-xl text-sm font-bold flex items-center gap-2 disabled:opacity-60" style={{ background: "#DC2626", color: "#fff" }}>
            {ocupado && <Loader2 size={14} className="animate-spin" />}
            {botao}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Arrastar para mudar a ordem (dnd-kit) ───────────────────────────────────────
export function AreaArrastavel({ ids, grade, onReordenar, children }: {
  ids: number[]; grade?: boolean; onReordenar: (novaOrdem: number[]) => void; children: ReactNode;
}) {
  const sensores = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const aoSoltar = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const de = ids.indexOf(Number(active.id));
    const para = ids.indexOf(Number(over.id));
    if (de < 0 || para < 0) return;
    onReordenar(arrayMove(ids, de, para));
  };
  return (
    <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={aoSoltar}>
      <SortableContext items={ids} strategy={grade ? rectSortingStrategy : verticalListSortingStrategy}>{children}</SortableContext>
    </DndContext>
  );
}

/**
 * Setas para mudar a ordem sem arrastar (no celular arrastar é ruim). Na grade de módulos ← →, na lista de aulas ↑ ↓.
 * Desligadas na ponta: antes = null no primeiro, depois = null no último.
 */
export function BotoesOrdem({ eixo, antes, depois, nome }: {
  eixo: "lado" | "cima"; antes: (() => void) | null; depois: (() => void) | null; nome: string;
}) {
  const botao = (acao: (() => void) | null, rotulo: string, Icone: typeof ArrowLeft) => (
    <button type="button" onClick={acao ?? undefined} disabled={!acao} aria-label={`${rotulo}: ${nome}`} title={rotulo}
      className="w-11 min-h-[44px] flex-none rounded-xl border border-str flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed"
      style={{ color: "var(--text-pri)" }}>
      <Icone size={18} aria-hidden />
    </button>
  );
  return eixo === "lado"
    ? <>{botao(antes, "Mover para antes", ArrowLeft)}{botao(depois, "Mover para depois", ArrowRight)}</>
    : <>{botao(antes, "Mover para cima", ArrowUp)}{botao(depois, "Mover para baixo", ArrowDown)}</>;
}

/** Linha de ajuda acima de uma lista que dá para reordenar (só no modo de edição) */
export function AjudaOrdem({ texto }: { texto: string }) {
  return <p className="text-[13px] font-medium" style={{ color: "var(--text-sec)" }}>{texto}</p>;
}

/** Item que se arrasta pela alça (o resto do item continua clicável) */
export function Arrastavel({ id, ativo, className, children }: {
  id: number; ativo: boolean; className?: string; children: (alca: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled: !ativo });
  const alca = ativo ? (
    <button type="button" aria-label="Arrastar para mudar a ordem" title="Arrastar para mudar a ordem" {...attributes} {...listeners}
      className="w-11 min-h-[44px] flex-none rounded-xl border border-str flex items-center justify-center touch-none"
      style={{ color: "var(--text-pri)", cursor: isDragging ? "grabbing" : "grab" }}>
      <GripVertical size={18} />
    </button>
  ) : null;
  return (
    <div ref={setNodeRef} className={className}
      style={{ transform: CSS.Transform.toString(transform), transition, position: "relative", zIndex: isDragging ? 20 : undefined, opacity: isDragging ? 0.85 : undefined }}>
      {children(alca)}
    </div>
  );
}

/**
 * Caixa de texto que cresce junto com o texto, até 70% da altura da tela; daí em diante rola por dentro.
 * A altura inicial vem do min-height da className. O canto continua puxável: se a pessoa aumentou a
 * caixa na mão, ela não encolhe sozinha depois.
 */
export function CaixaTexto({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const alturaQuePus = useRef<number | null>(null);
  const alturaDaPessoa = useRef(0);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || el.offsetParent === null) return; // escondida: não dá para medir
    const atual = el.offsetHeight;
    if (alturaQuePus.current !== null && Math.abs(atual - alturaQuePus.current) > 1) alturaDaPessoa.current = atual;

    // Medir com altura automática encolhe a página por um instante: guarda as rolagens para a tela não pular
    const rolagens: [HTMLElement, number][] = [];
    for (let p = el.parentElement; p; p = p.parentElement) if (p.scrollTop) rolagens.push([p, p.scrollTop]);
    el.style.height = "auto";
    const cabe = el.scrollHeight + (el.offsetHeight - el.clientHeight);
    el.style.height = `${Math.max(Math.min(cabe, Math.round(window.innerHeight * 0.7)), alturaDaPessoa.current)}px`;
    for (const [p, topo] of rolagens) p.scrollTop = topo;
    alturaQuePus.current = el.offsetHeight;
  }, [props.value]);

  return <textarea ref={ref} {...props} className={`resize-y leading-relaxed ${className}`} />;
}

export function Carregando({ texto }: { texto: string }) {
  return (
    <div className="flex items-center gap-2 text-sm pt-6" style={{ color: "var(--text-sec)" }}>
      <Loader2 size={16} className="animate-spin" /> {texto}
    </div>
  );
}

/** A tela já estava carregada e a atualização falhou: avisa que o que aparece pode estar velho */
export function AvisoDesatualizado({ erro }: { erro: string | null }) {
  if (!erro) return null;
  return (
    <p role="alert" className="text-sm font-semibold px-4 py-3 rounded-xl" style={{ color: RED, border: "1px solid rgba(239,68,68,0.5)" }}>
      Não deu para atualizar a tela ({erro}). Recarregue a página.
    </p>
  );
}

export function Erro({ texto }: { texto: string }) {
  return <div className="glass-panel p-5 text-sm mt-4" style={{ color: RED }}>{texto}</div>;
}
