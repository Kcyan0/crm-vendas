"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Download, ExternalLink, FileText, Info, Link2, Loader2, Upload } from "lucide-react";
import { createClient } from "@/lib/supabase/browser";
import {
  ACEITA_ARQUIVOS, BUCKET_TRILHA, LIMITE_ARQUIVO_BYTES, formatarTamanho, lerFuncaoTrilha, mimeAceito, rotuloDoArquivo,
  type Conclusao, type FuncaoTrilha, type TipoArquivo,
} from "@/lib/trilha";
import { htmlParaTela } from "@/lib/textoAulaTela";
import {
  AvisoDesatualizado, AvisoEdicao, Barra, Carregando, Erro, MarcaAula, RED, Tag, VerComo,
  api, erroTexto, hrefAula, hrefModulo, useVerComoTime,
} from "../../ui";

// O editor (TipTap) só carrega no modo Admin: quem só assiste à aula não baixa ele
const EditorTexto = dynamic(() => import("../../EditorTexto"), {
  ssr: false,
  loading: () => <div className="editor-aula min-h-[282px] md:min-h-[392px]" aria-hidden />,
});

type Arquivo = { id_arquivo: number; nome: string; tipo: TipoArquivo; tamanho_bytes: number | null; externo: boolean; url: string | null; embed: string | null };
type Resposta = {
  eu: { id_usuario: number; gestor: boolean; souMembro: boolean };
  trilha: FuncaoTrilha;
  modulo: { id_modulo: number; titulo: string };
  aula: { id_aula: number; titulo: string; texto: string | null; conclusao: Conclusao; feita: boolean; numero: number; total: number; rotulo: string };
  principal: Arquivo | null;
  materiais: Arquivo[];
  lista: { id_aula: number; titulo: string; rotulo: string; feita: boolean }[];
  anterior: number | null;
  proxima: number | null;
  uso: { usados: number; limite: number; limiteArquivo: number } | null;
};

/** Manda um arquivo para o bucket: a rota confere e dá um link de envio; o navegador envia direto ao Supabase */
async function enviarArquivo(idAula: number, arquivo: File, principal: boolean) {
  const mime = mimeAceito(arquivo.name, arquivo.type);
  if (!mime) throw new Error(`"${arquivo.name}" não é PDF, imagem, áudio nem planilha. Vídeo entra como link.`);
  if (arquivo.size > LIMITE_ARQUIVO_BYTES) throw new Error(`"${arquivo.name}" tem ${formatarTamanho(arquivo.size)}; o limite é ${formatarTamanho(LIMITE_ARQUIVO_BYTES)} por arquivo.`);
  const preparo = await api<{ path: string; token: string; mime: string }>("/api/trilha/arquivos", "POST",
    { acao: "preparar", id_aula: idAula, nome: arquivo.name, tamanho: arquivo.size, mime });
  const { error } = await createClient().storage.from(BUCKET_TRILHA).uploadToSignedUrl(preparo.path, preparo.token, arquivo, { contentType: preparo.mime });
  if (error) throw new Error(`Não deu para enviar "${arquivo.name}": ${error.message}`);
  await api("/api/trilha/arquivos", "POST", { acao: "confirmar", id_aula: idAula, principal, nome: arquivo.name, path: preparo.path, tamanho: arquivo.size });
}

const linkExterno = { target: "_blank", rel: "noopener noreferrer" } as const;
const botaoSec = "min-h-[44px] px-4 rounded-xl text-sm font-bold inline-flex items-center gap-2";
const estiloSec: React.CSSProperties = { background: "var(--bg-surface-3)", color: "var(--text-pri)" };

function ConteudoPrincipal({ arquivo, titulo }: { arquivo: Arquivo; titulo: string }) {
  if (!arquivo.url) {
    return <div className="glass-panel border-str p-6 text-sm" style={{ color: "var(--text-sec)" }}>Não deu para abrir o arquivo agora. Recarregue a página.</div>;
  }
  if (arquivo.tipo === "video" && arquivo.embed) {
    return (
      <div className="rounded-2xl overflow-hidden bg-black aspect-video">
        <iframe src={arquivo.embed} title={titulo} className="w-full h-full" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
      </div>
    );
  }
  if (arquivo.tipo === "pdf") {
    return (
      <div className="flex flex-col gap-2">
        <iframe src={arquivo.url} title={arquivo.nome} className="w-full rounded-2xl border border-str" style={{ height: "70vh", background: "#fff" }} />
        <a href={arquivo.url} {...linkExterno} className="self-start inline-flex items-center gap-2 min-h-[40px] text-sm font-bold" style={{ color: "var(--accent)" }}>
          <ExternalLink size={16} /> Abrir PDF em outra aba
        </a>
      </div>
    );
  }
  if (arquivo.tipo === "imagem") {
    return (
      <div className="flex flex-col gap-2">
        {/* eslint-disable-next-line @next/next/no-img-element -- link assinado do Supabase, que expira */}
        <img src={arquivo.url} alt={arquivo.nome} className="w-full rounded-2xl border border-str object-contain" style={{ maxHeight: "70vh", background: "var(--bg-surface)" }} />
        <a href={arquivo.url} {...linkExterno} className="self-start inline-flex items-center gap-2 min-h-[40px] text-sm font-bold" style={{ color: "var(--accent)" }}>
          <ExternalLink size={16} /> Ver em tela cheia
        </a>
      </div>
    );
  }
  if (arquivo.tipo === "audio") {
    return (
      <div className="glass-panel border-str p-5 flex flex-col gap-3">
        <span className="text-sm font-bold" style={{ color: "var(--text-pri)" }}>{arquivo.nome}</span>
        <audio controls src={arquivo.url} className="w-full" />
      </div>
    );
  }
  // planilha, link ou vídeo de um site que não dá para mostrar aqui
  const externo = arquivo.externo;
  return (
    <div className="glass-panel border-str p-6 flex flex-wrap items-center gap-4">
      <FileText size={28} style={{ color: "var(--text-sec)" }} />
      <div className="flex-1 min-w-[200px]">
        <span className="block font-bold" style={{ color: "var(--text-pri)" }}>{arquivo.nome}</span>
        <span className="block text-[13px]" style={{ color: "var(--text-sec)" }}>{rotuloDoArquivo(arquivo.tipo)}{arquivo.tamanho_bytes ? ` · ${formatarTamanho(arquivo.tamanho_bytes)}` : ""}</span>
      </div>
      <a href={arquivo.url} {...linkExterno} className={botaoSec} style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
        {externo ? <><ExternalLink size={16} /> {arquivo.tipo === "video" ? "Abrir vídeo" : "Abrir link"}</> : <><Download size={16} /> Baixar</>}
      </a>
    </div>
  );
}

/** Edição da aula (Admin/Expert). Recriada a cada aula (key), então começa com os dados dela. */
function EdicaoAula({ dados, onMudou }: { dados: Resposta; onMudou: () => Promise<void> }) {
  const { aula, principal, materiais, uso } = dados;
  const [form, setForm] = useState({ titulo: aula.titulo, texto: aula.texto ?? "", conclusao: aula.conclusao === "lider" ? "lider" : "membro" });
  const [salvando, setSalvando] = useState(false);
  const [salvo, setSalvo] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [linkPrincipal, setLinkPrincipal] = useState<string | null>(null);
  const [novoLink, setNovoLink] = useState<{ nome: string; url: string } | null>(null);
  const arquivoPrincipal = useRef<HTMLInputElement>(null);
  const arquivosMateriais = useRef<HTMLInputElement>(null);

  const salvar = async (e: React.FormEvent) => {
    e.preventDefault();
    setSalvando(true); setErro(null); setSalvo(false);
    try {
      await api(`/api/trilha/aulas/${aula.id_aula}`, "PATCH", form);
      setSalvo(true);
      await onMudou();
    } catch (er) { setErro(erroTexto(er)); } finally { setSalvando(false); }
  };

  const enviar = async (lista: FileList | null, principalNovo: boolean) => {
    const arquivos = Array.from(lista ?? []);
    if (!arquivos.length) return;
    setErro(null);
    try {
      for (let i = 0; i < arquivos.length; i++) {
        setEnviando(`Enviando ${arquivos[i].name}${arquivos.length > 1 ? ` (${i + 1} de ${arquivos.length})` : ""}...`);
        await enviarArquivo(aula.id_aula, arquivos[i], principalNovo);
      }
    } catch (er) {
      setErro(erroTexto(er));
    } finally {
      setEnviando(null);
      if (arquivoPrincipal.current) arquivoPrincipal.current.value = "";
      if (arquivosMateriais.current) arquivosMateriais.current.value = "";
      await onMudou();
    }
  };

  const salvarLink = async (principalNovo: boolean, url: string, nome?: string) => {
    setEnviando("Salvando o link..."); setErro(null);
    try {
      await api("/api/trilha/arquivos", "POST", { acao: "link", id_aula: aula.id_aula, principal: principalNovo, url, nome });
      setLinkPrincipal(null); setNovoLink(null);
      await onMudou();
    } catch (er) { setErro(erroTexto(er)); } finally { setEnviando(null); }
  };

  const remover = async (a: Arquivo) => {
    setEnviando(`Removendo ${a.nome}...`); setErro(null);
    try {
      await api(`/api/trilha/arquivos/${a.id_arquivo}`, "DELETE");
      await onMudou();
    } catch (er) { setErro(erroTexto(er)); } finally { setEnviando(null); }
  };

  const ocupado = salvando || !!enviando;
  const limiteTexto = uso
    ? `Até ${formatarTamanho(uso.limiteArquivo)} por arquivo · ${formatarTamanho(uso.usados)} usados de ${formatarTamanho(uso.limite)} · vídeo só por link (YouTube não listado, Vimeo, Drive, Loom)`
    : null;

  return (
    <section aria-labelledby="titulo-editar" className="glass-panel p-5 flex flex-col gap-4" style={{ border: "1px solid rgba(var(--accent-rgb),0.45)" }}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titulo-editar" className="text-lg font-black" style={{ color: "var(--text-pri)" }}>Editar aula</h2>
        <span className="text-xs font-semibold" style={{ color: "var(--text-sec)" }}>Só Admin e Expert veem esta parte</span>
      </div>

      <form onSubmit={salvar} className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
          Nome da aula
          <input type="text" required maxLength={160} value={form.titulo} onChange={e => { setForm({ ...form, titulo: e.target.value }); setSalvo(false); }} className="min-h-[44px] font-normal" />
        </label>
        <div className="flex flex-col gap-1.5">
          <span id="rotulo-texto-aula" className="text-sm font-bold" style={{ color: "var(--text-pri)" }}>Texto da aula</span>
          {/* Editor com formatação (pedido em 2026-12-03). Uns 14 linhas no computador e 8 no celular;
              cresce com o texto até uns 70% da tela e depois rola por dentro */}
          <EditorTexto valorInicial={aula.texto ?? ""} idRotulo="rotulo-texto-aula"
            placeholder="O que fazer nesta aula, o que observar, o próximo passo"
            onMudar={html => { setForm(f => ({ ...f, texto: html })); setSalvo(false); }} />
        </div>
        <label className="flex flex-col gap-1.5 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
          Quem marca a aula como concluída
          <select value={form.conclusao} onChange={e => { setForm({ ...form, conclusao: e.target.value }); setSalvo(false); }} className="min-h-[44px] font-normal">
            <option value="membro">O próprio membro</option>
            <option value="lider">O líder, depois de conferir</option>
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] text-sm flex items-center gap-2 disabled:opacity-60">
            {salvando && <Loader2 size={14} className="animate-spin" />}Salvar aula
          </button>
          {salvo && <span role="status" className="text-sm font-bold" style={{ color: "#4ADE80" }}>Salvo. O time já vê a versão nova.</span>}
        </div>
      </form>

      <div className="border-t border-str pt-4 flex flex-col gap-2.5">
        <span className="text-sm font-bold" style={{ color: "var(--text-pri)" }}>Conteúdo principal</span>
        <div className="flex flex-wrap items-center gap-2 p-3 rounded-xl" style={{ background: "var(--bg-surface-2)" }}>
          <span className="flex-1 min-w-[180px] text-sm" style={{ color: "var(--text-pri)" }}>
            {principal ? <>{principal.nome} <span style={{ color: "var(--text-sec)" }}>· {rotuloDoArquivo(principal.tipo)}{principal.tamanho_bytes ? ` · ${formatarTamanho(principal.tamanho_bytes)}` : ""}</span></> : <span style={{ color: "var(--text-sec)" }}>Nenhum: a aula fica só com o texto</span>}
          </span>
          <button type="button" disabled={ocupado} onClick={() => arquivoPrincipal.current?.click()} className={botaoSec} style={estiloSec}>
            <Upload size={16} /> {principal && !principal.externo ? "Trocar arquivo" : "Enviar arquivo"}
          </button>
          <button type="button" disabled={ocupado} onClick={() => setLinkPrincipal(linkPrincipal === null ? "" : null)} className={botaoSec} style={estiloSec}>
            <Link2 size={16} /> Usar link
          </button>
          {principal && (
            <button type="button" disabled={ocupado} onClick={() => remover(principal)} className={botaoSec} style={{ border: "1px solid rgba(239,68,68,0.6)", color: "#FCA5A5" }}>Remover</button>
          )}
          <input ref={arquivoPrincipal} type="file" accept={ACEITA_ARQUIVOS} className="hidden" onChange={e => enviar(e.target.files, true)} />
        </div>
        {linkPrincipal !== null && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); salvarLink(true, linkPrincipal); }}>
            <label className="flex-1 min-w-[240px] flex flex-col gap-1.5 text-[13px] font-bold" style={{ color: "var(--text-pri)" }}>
              Link do vídeo (ou de outra página)
              <input type="url" required autoFocus value={linkPrincipal} onChange={e => setLinkPrincipal(e.target.value)} placeholder="https://youtu.be/..." className="min-h-[44px] font-normal" />
            </label>
            <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] text-sm">Salvar link</button>
          </form>
        )}
      </div>

      <div className="border-t border-str pt-4 flex flex-col gap-2.5">
        <span className="text-sm font-bold" style={{ color: "var(--text-pri)" }}>Materiais para baixar</span>
        {materiais.length === 0 && <span className="text-sm" style={{ color: "var(--text-sec)" }}>Nenhum material ainda.</span>}
        {materiais.map(m => (
          <div key={m.id_arquivo} className="flex flex-wrap items-center gap-2 p-3 rounded-xl" style={{ background: "var(--bg-surface-2)" }}>
            <span className="flex-1 min-w-[180px] text-sm break-all" style={{ color: "var(--text-pri)" }}>
              {m.nome} <span style={{ color: "var(--text-sec)" }}>· {rotuloDoArquivo(m.tipo)}{m.tamanho_bytes ? ` · ${formatarTamanho(m.tamanho_bytes)}` : ""}</span>
            </span>
            <button type="button" disabled={ocupado} onClick={() => remover(m)} className={botaoSec} style={{ border: "1px solid rgba(239,68,68,0.6)", color: "#FCA5A5" }}>Remover</button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={ocupado} onClick={() => arquivosMateriais.current?.click()} className={botaoSec} style={estiloSec}>
            <Upload size={16} /> Escolher arquivos
          </button>
          <button type="button" disabled={ocupado} onClick={() => setNovoLink(novoLink ? null : { nome: "", url: "" })} className={botaoSec} style={estiloSec}>
            <Link2 size={16} /> Adicionar link
          </button>
          <input ref={arquivosMateriais} type="file" multiple accept={ACEITA_ARQUIVOS} className="hidden" onChange={e => enviar(e.target.files, false)} />
        </div>
        {novoLink && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); salvarLink(false, novoLink.url, novoLink.nome); }}>
            <label className="flex-1 min-w-[180px] flex flex-col gap-1.5 text-[13px] font-bold" style={{ color: "var(--text-pri)" }}>
              Nome
              <input type="text" maxLength={160} value={novoLink.nome} onChange={e => setNovoLink({ ...novoLink, nome: e.target.value })} placeholder="Ex.: Versão interativa do fluxo" className="min-h-[44px] font-normal" />
            </label>
            <label className="flex-[2] min-w-[220px] flex flex-col gap-1.5 text-[13px] font-bold" style={{ color: "var(--text-pri)" }}>
              Link
              <input type="url" required value={novoLink.url} onChange={e => setNovoLink({ ...novoLink, url: e.target.value })} placeholder="https://..." className="min-h-[44px] font-normal" />
            </label>
            <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] text-sm">Adicionar</button>
          </form>
        )}
        {limiteTexto && <p className="text-xs" style={{ color: "var(--text-muted)" }}>PDF, imagem, áudio ou planilha. {limiteTexto}.</p>}
      </div>

      {enviando && <p role="status" className="text-sm font-semibold flex items-center gap-2" style={{ color: "var(--text-pri)" }}><Loader2 size={14} className="animate-spin" />{enviando}</p>}
      {erro && <p role="alert" className="text-sm font-semibold" style={{ color: RED }}>{erro}</p>}
    </section>
  );
}

function AulaPagina() {
  const { modulo: idModuloParam, aula: idAulaParam } = useParams<{ modulo: string; aula: string }>();
  const idAula = Number(idAulaParam);
  const params = useSearchParams();
  const pedida = lerFuncaoTrilha(params.get("trilha"));
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [marcando, setMarcando] = useState(false);
  const [comoTime, setComoTime] = useVerComoTime();

  const carregar = useCallback(async () => {
    try {
      const busca = new URLSearchParams();
      if (pedida) busca.set("trilha", pedida.toLowerCase());
      if (comoTime) busca.set("como", "time");
      const r = await api<Resposta>(`/api/trilha/aulas/${idAula}?${busca}`);
      setDados(r);
      setErro(null);
    } catch (e) {
      setErro(erroTexto(e));
    }
  }, [idAula, pedida, comoTime]);

  useEffect(() => { carregar(); }, [carregar]);

  const voltar = (
    <Link href={hrefModulo(Number(idModuloParam), pedida)} className="inline-flex items-center gap-2 min-h-[44px] text-sm font-bold" style={{ color: "var(--text-sec)" }}>
      <ArrowLeft size={16} /> Voltar para o módulo
    </Link>
  );
  if (erro && dados?.aula.id_aula !== idAula) return <div className="pt-4">{voltar}<Erro texto={erro} /></div>;
  if (!dados || dados.aula.id_aula !== idAula) return <Carregando texto="Carregando a aula..." />;

  const { eu, aula, modulo, trilha, principal, materiais, lista } = dados;
  const editando = eu.gestor && !comoTime;
  const feitasNoModulo = lista.filter(a => a.feita).length;
  const mostraProgresso = eu.souMembro && !editando;

  const alternarFeita = async () => {
    const feita = !aula.feita;
    setMarcando(true); setErroAcao(null);
    setDados({ ...dados, aula: { ...aula, feita }, lista: lista.map(a => (a.id_aula === aula.id_aula ? { ...a, feita } : a)) });
    try {
      await api("/api/trilha/progresso", "PUT", { id_aula: aula.id_aula, feita });
    } catch (e) {
      setErroAcao(erroTexto(e));
      await carregar();
    } finally { setMarcando(false); }
  };

  const aviso = aula.conclusao === "lider"
    ? (aula.feita ? "Concluída: o líder confirmou" : "O líder marca como concluída depois do roleplay")
    : aula.conclusao === "crm" ? (aula.feita ? "Concluída pelo CRM" : "Conclui sozinha quando o CRM bater o número") : null;

  return (
    <div className="pt-4 flex flex-col gap-5 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={hrefModulo(modulo.id_modulo, trilha)} className="inline-flex items-center gap-2 min-h-[44px] text-sm font-bold" style={{ color: "var(--text-sec)" }}>
          <ArrowLeft size={16} /> {modulo.titulo}
        </Link>
        {eu.gestor && <VerComo comoTime={comoTime} onMudar={setComoTime} />}
      </div>

      {editando && <AvisoEdicao />}
      <AvisoDesatualizado erro={erro} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px] items-start">
        <div className="flex flex-col gap-5 min-w-0">
          {principal && <ConteudoPrincipal arquivo={principal} titulo={aula.titulo} />}

          <div className="glass-panel border-str p-5 md:p-6 flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <Tag rotulo={aula.rotulo} />
                <span className="text-xs font-bold tracking-wide" style={{ color: "var(--text-sec)" }}>AULA {aula.numero} DE {aula.total}</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-black tracking-tight" style={{ color: "var(--text-pri)" }}>{aula.titulo}</h1>
              {/* HTML limpo pelo servidor (lista fechada de tags) ao salvar e de novo ao entregar.
                  htmlParaTela: a linha em branco de um <br> no fim do parágrafo aparece aqui como no editor */}
              {aula.texto && <div className="texto-aula" dangerouslySetInnerHTML={{ __html: htmlParaTela(aula.texto) }} />}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {eu.souMembro && aula.conclusao === "membro" && (
                <button type="button" onClick={alternarFeita} disabled={marcando} aria-pressed={aula.feita}
                  className="min-h-[44px] px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
                  style={aula.feita
                    ? { border: "1px solid rgba(74,222,128,0.6)", background: "rgba(74,222,128,0.14)", color: "#4ADE80" }
                    : { background: "var(--accent)", color: "var(--accent-text)" }}>
                  {aula.feita ? <><Check size={16} strokeWidth={3} /> Concluída</> : "Marcar como concluída"}
                </button>
              )}
              {aviso && (eu.souMembro || editando) && (
                <span className="inline-flex items-center gap-2 text-sm font-semibold" style={{ color: aula.feita ? "#4ADE80" : "#FDBA74" }}>
                  <Info size={16} /> {aviso}
                </span>
              )}
              <div className="flex-1" />
              {dados.anterior && (
                <Link href={hrefAula(modulo.id_modulo, dados.anterior, trilha)} className={botaoSec} style={estiloSec}>
                  <ArrowLeft size={16} /> Aula anterior
                </Link>
              )}
              {dados.proxima && (
                <Link href={hrefAula(modulo.id_modulo, dados.proxima, trilha)} className={botaoSec} style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
                  Próxima aula <ArrowRight size={16} />
                </Link>
              )}
            </div>
            {erroAcao && <p role="alert" className="text-sm font-semibold" style={{ color: RED }}>{erroAcao}</p>}

            <section aria-labelledby="titulo-materiais" className="border-t border-str pt-4 flex flex-col gap-2.5">
              <h2 id="titulo-materiais" className="text-base font-black" style={{ color: "var(--text-pri)" }}>Materiais da aula</h2>
              {materiais.length === 0 ? (
                <span className="text-sm" style={{ color: "var(--text-sec)" }}>Esta aula não tem arquivos para baixar.</span>
              ) : (
                <div className="flex flex-col gap-2">
                  {materiais.map(m => (
                    <a key={m.id_arquivo} href={m.url ?? undefined} {...linkExterno}
                      className="flex items-center gap-3 min-h-[52px] px-4 rounded-xl" style={{ background: "var(--bg-surface-2)", color: "var(--text-pri)" }}>
                      {m.externo ? <ExternalLink size={18} /> : <Download size={18} />}
                      <span className="flex-1 min-w-0 text-sm font-bold break-all">{m.nome}</span>
                      <span className="text-xs font-semibold" style={{ color: "var(--text-sec)" }}>{rotuloDoArquivo(m.tipo)}{m.tamanho_bytes ? ` · ${formatarTamanho(m.tamanho_bytes)}` : ""}</span>
                    </a>
                  ))}
                </div>
              )}
            </section>
          </div>

          {editando && <EdicaoAula key={aula.id_aula} dados={dados} onMudou={carregar} />}
        </div>

        <aside aria-labelledby="titulo-lista" className="glass-panel border-str p-5 flex flex-col gap-3 lg:sticky lg:top-4">
          <h2 id="titulo-lista" className="text-lg font-black leading-snug" style={{ color: "var(--text-pri)" }}>{modulo.titulo}</h2>
          {mostraProgresso && (
            <div className="flex flex-col gap-1.5">
              <Barra feitas={feitasNoModulo} total={lista.length} concluido={lista.length > 0 && feitasNoModulo >= lista.length} />
              <span className="text-xs font-bold" style={{ color: "var(--text-pri)" }}>{feitasNoModulo} de {lista.length} aulas feitas</span>
            </div>
          )}
          <nav className="flex flex-col gap-1" aria-label="Aulas do módulo">
            {lista.map((a, i) => {
              const atual = a.id_aula === aula.id_aula;
              return (
                <Link key={a.id_aula} href={hrefAula(modulo.id_modulo, a.id_aula, trilha)} aria-current={atual ? "step" : undefined}
                  className="flex items-start gap-3 min-h-[52px] px-3 py-2.5 rounded-xl"
                  style={atual ? { background: "var(--bg-surface-3)", boxShadow: "inset 3px 0 0 var(--accent)" } : undefined}>
                  <MarcaAula pequena numero={i + 1} feita={mostraProgresso && a.feita} atual={atual} />
                  <span className="flex flex-col min-w-0">
                    <span className="text-sm font-bold leading-snug" style={{ color: "var(--text-pri)" }}>{a.titulo}</span>
                    <span className="text-xs" style={{ color: "var(--text-sec)" }}>{a.rotulo}</span>
                  </span>
                </Link>
              );
            })}
          </nav>
        </aside>
      </div>
    </div>
  );
}

export default function AulaPage() {
  return (
    <Suspense fallback={<Carregando texto="Carregando a aula..." />}>
      <AulaPagina />
    </Suspense>
  );
}
