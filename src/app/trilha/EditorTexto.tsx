"use client";

/**
 * Editor visual do texto da aula (pedido em 2026-12-03): negrito aparece como negrito enquanto se escreve.
 * Guarda HTML; o servidor limpa ao salvar e de novo ao mostrar (src/lib/textoAula.ts).
 * Carregado só no modo Admin (next/dynamic), para não pesar a tela de quem só assiste.
 */
import { useEffect, useId, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState, type ChainedCommands } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Placeholder } from "@tiptap/extensions";
import { Bold, Italic, Link2, List, ListOrdered, RemoveFormatting, TextQuote, Underline, type LucideIcon } from "lucide-react";
import { ajeitarColagem } from "./colagem";
import { RED } from "./ui";

/** Link digitado → endereço http/https; sem esquema, ganha https://. Outro esquema ou endereço sem ponto → null */
export function normalizarLink(bruto: string): string | null {
  let s = bruto.trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s.replace(/^\/+/, "")}`;
  if (!/^https?:\/\/[^\s<>"']+$/i.test(s)) return null;
  try {
    const u = new URL(s);
    return u.hostname.includes(".") ? s : null;
  } catch {
    return null;
  }
}

type Botao = {
  id: string;
  rotulo: string;
  texto?: string;
  icone?: LucideIcon;
  atalho?: string;
  acao: (c: ChainedCommands) => ChainedCommands;
};

const GRUPOS: Botao[][] = [
  [
    { id: "bold", rotulo: "Negrito", icone: Bold, atalho: "B", acao: c => c.toggleBold() },
    { id: "italic", rotulo: "Itálico", icone: Italic, atalho: "I", acao: c => c.toggleItalic() },
    { id: "underline", rotulo: "Sublinhado", icone: Underline, atalho: "U", acao: c => c.toggleUnderline() },
  ],
  [
    { id: "h2", rotulo: "Título", texto: "Título", acao: c => c.toggleHeading({ level: 2 }) },
    { id: "h3", rotulo: "Subtítulo", texto: "Subtítulo", acao: c => c.toggleHeading({ level: 3 }) },
  ],
  [
    { id: "ul", rotulo: "Lista com marcadores", icone: List, acao: c => c.toggleBulletList() },
    { id: "ol", rotulo: "Lista numerada", icone: ListOrdered, acao: c => c.toggleOrderedList() },
    { id: "quote", rotulo: "Citação", icone: TextQuote, acao: c => c.toggleBlockquote() },
  ],
];

export default function EditorTexto({ valorInicial, onMudar, idRotulo, placeholder }: {
  valorInicial: string;
  onMudar: (html: string) => void;
  idRotulo: string;
  placeholder: string;
}) {
  const [link, setLink] = useState<{ url: string; erro: string | null } | null>(null);
  const idLink = useId();
  const onMudarRef = useRef(onMudar);
  const abrirLinkRef = useRef<() => void>(() => {});

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        code: false,
        codeBlock: false,
        strike: false,
        horizontalRule: false,
        link: {
          openOnClick: false,
          // Sem autolink: com ele o link "puxa" o texto digitado logo depois. Link colado continua virando link.
          autolink: false,
          linkOnPaste: true,
          defaultProtocol: "https",
          isAllowedUri: (url, { defaultValidate }) => {
            const s = url.trim();
            return defaultValidate(s) && (!/^[a-z][a-z0-9+.-]*:/i.test(s) || /^https?:/i.test(s));
          },
          HTMLAttributes: { target: "_blank", rel: "noopener noreferrer", class: null },
        },
      }),
      Placeholder.configure({ placeholder }),
    ],
    content: valorInicial,
    editorProps: {
      attributes: {
        class: "texto-aula min-h-[230px] md:min-h-[340px] px-3 py-2.5 outline-none",
        role: "textbox",
        "aria-multiline": "true",
        "aria-labelledby": idRotulo,
      },
      transformPastedHTML: html => ajeitarColagem(html),
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === "k") {
          event.preventDefault();
          abrirLinkRef.current();
          return true;
        }
        return false;
      },
    },
    onUpdate: ({ editor: e }) => onMudarRef.current(e.isEmpty ? "" : e.getHTML()),
  });

  const ativo = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? {
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      underline: e.isActive("underline"),
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      ul: e.isActive("bulletList"),
      ol: e.isActive("orderedList"),
      quote: e.isActive("blockquote"),
      link: e.isActive("link"),
    } as Record<string, boolean> : null),
  });

  const abrirLink = () => {
    if (!editor) return;
    setLink({ url: (editor.getAttributes("link").href as string | undefined) ?? "", erro: null });
  };
  useEffect(() => {
    onMudarRef.current = onMudar;
    abrirLinkRef.current = abrirLink;
  });

  // Volta o foco ao texto só depois do evento de tecla: o Enter que aplicou o link não pode cair no texto e abrir uma linha
  const voltarAoTexto = () => setTimeout(() => editor?.commands.focus(), 0);

  const fecharLink = () => {
    setLink(null);
    voltarAoTexto();
  };

  const aplicarLink = () => {
    if (!editor || !link) return;
    const url = normalizarLink(link.url);
    if (!url) {
      setLink({ ...link, erro: "Use o endereço de um site, como https://exemplo.com.br" });
      return;
    }
    if (editor.state.selection.empty && !editor.isActive("link")) {
      // Nada selecionado: escreve o próprio endereço como link, com um espaço depois para o texto seguinte não virar link
      editor.chain().insertContent([
        { type: "text", text: url, marks: [{ type: "link", attrs: { href: url } }] },
        { type: "text", text: " " },
      ]).run();
    } else {
      editor.chain().extendMarkRange("link").setLink({ href: url }).run();
    }
    fecharLink();
  };

  const tirarLink = () => {
    editor?.chain().extendMarkRange("link").unsetLink().run();
    fecharLink();
  };

  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.userAgent);
  const tecla = (letra: string) => (mac ? `⌘${letra}` : `Ctrl+${letra}`);

  const botao = (b: Botao) => {
    const Icone = b.icone;
    const dica = b.atalho ? `${b.rotulo} (${tecla(b.atalho)})` : b.rotulo;
    return (
      <button key={b.id} type="button" disabled={!editor}
        aria-label={b.rotulo} title={dica} aria-pressed={!!ativo?.[b.id]}
        aria-keyshortcuts={b.atalho ? `${mac ? "Meta" : "Control"}+${b.atalho}` : undefined}
        // Sem tirar o foco do texto: a seleção continua onde estava
        onMouseDown={e => e.preventDefault()}
        onClick={() => { if (editor) b.acao(editor.chain().focus()).run(); }}
        className={Icone ? "w-10" : "px-2.5 text-[13px] font-bold"}>
        {Icone ? <Icone size={17} strokeWidth={2.4} aria-hidden /> : b.texto}
      </button>
    );
  };

  return (
    <div className="editor-aula flex flex-col">
      {/* No celular os grupos se separam por espaço (sem a linha) e a barra fica em 2 linhas */}
      <div role="group" aria-label="Formatação do texto" className="barra-formato flex flex-wrap items-center gap-x-2 gap-y-1 sm:gap-x-1 p-1.5">
        {GRUPOS.map((g, i) => (
          <div key={i} className="flex items-center gap-1">
            {g.map(botao)}
            <span className="divisor hidden sm:block" aria-hidden />
          </div>
        ))}
        <div className="flex items-center gap-1">
          <button type="button" disabled={!editor} aria-label="Link" title={`Link (${tecla("K")})`} aria-pressed={!!ativo?.link || !!link}
            aria-expanded={!!link} aria-controls={link ? idLink : undefined}
            onMouseDown={e => e.preventDefault()} onClick={() => (link ? fecharLink() : abrirLink())} className="w-10">
            <Link2 size={17} strokeWidth={2.4} aria-hidden />
          </button>
          {/* Tira negrito, itálico, sublinhado, títulos, listas e citação; o link fica (não é formatação) */}
          <button type="button" disabled={!editor} aria-label="Limpar formatação" title="Limpar formatação"
            onMouseDown={e => e.preventDefault()} onClick={() => editor?.chain().focus().unsetBold().unsetItalic().unsetUnderline().clearNodes().run()} className="w-10">
            <RemoveFormatting size={17} strokeWidth={2.4} aria-hidden />
          </button>
        </div>
      </div>

      {link && (
        <div id={idLink} className="painel-link flex flex-wrap items-center gap-2 p-2">
          <label htmlFor={`${idLink}-url`} className="text-[13px] font-bold" style={{ color: "var(--text-pri)" }}>Link</label>
          {/* type="text": um type="url" com endereço sem https:// barraria o "Salvar aula" do formulário */}
          <input id={`${idLink}-url`} type="text" inputMode="url" autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false}
            autoFocus value={link.url} placeholder="https://..." aria-invalid={!!link.erro} aria-describedby={link.erro ? `${idLink}-erro` : undefined}
            onChange={e => setLink({ url: e.target.value, erro: null })}
            onKeyDown={e => {
              if (e.key === "Enter") { e.preventDefault(); aplicarLink(); }
              if (e.key === "Escape") { e.preventDefault(); fecharLink(); }
            }}
            className="flex-1 min-w-[160px] min-h-[40px] text-sm font-normal" />
          <button type="button" onClick={aplicarLink} className="btn-primary min-h-[40px] text-sm">Aplicar</button>
          {ativo?.link && (
            <button type="button" onClick={tirarLink} className="min-h-[40px] px-3 rounded-lg text-sm font-bold" style={{ border: "1px solid var(--border-str)", color: "var(--text-pri)" }}>
              Tirar link
            </button>
          )}
          <button type="button" onClick={fecharLink} className="min-h-[40px] px-3 rounded-lg text-sm font-bold" style={{ color: "var(--text-sec)" }}>Cancelar</button>
          {link.erro && <p id={`${idLink}-erro`} role="alert" className="w-full text-xs font-semibold" style={{ color: RED }}>{link.erro}</p>}
        </div>
      )}

      {/* Cresce com o texto até uns 70% da tela; daí em diante rola por dentro */}
      <div className="max-h-[70dvh] overflow-y-auto">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}
