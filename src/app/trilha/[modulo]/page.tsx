"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Loader2, Lock, Plus } from "lucide-react";
import {
  CORES_CAPA, FUNCOES_TRILHA, NOME_TRILHA, lerFuncaoTrilha, plural, rotuloDaAula, rotuloDoArquivo,
  liberaAoConcluir, moverNaLista, type Conclusao, type FuncaoTrilha, type TipoArquivo,
} from "@/lib/trilha";
import {
  AjudaOrdem, AreaArrastavel, Arrastavel, AvisoDesatualizado, AvisoEdicao, Barra, BotoesOrdem, CaixaTexto, Capa, Carregando, Confirmar, Erro, MarcaAula, RED, Tag, VerComo,
  api, erroTexto, hrefAula, hrefTrilha, useVerComoTime,
} from "../ui";

type Aula = { id_aula: number; titulo: string; conclusao: Conclusao; tipoPrincipal: TipoArquivo | null; materiais: number; feita: boolean };
type Pessoa = { id_usuario: number; nome: string; funcoes: FuncaoTrilha[]; feitas: number[] };
type Resposta = {
  eu: { id_usuario: number; gestor: boolean; fazTrilha: FuncaoTrilha[] };
  trilha: FuncaoTrilha;
  modulo: {
    id_modulo: number; titulo: string; descricao: string | null; cor_capa: string; funcoes: FuncaoTrilha[];
    libera_apos_anterior: boolean; rascunho: boolean; concluido: boolean; bloqueado: boolean; tituloAnterior: string | null;
    total_aulas: number; feitas: number; proxima_aula: number | null; acessivel: boolean; souMembro: boolean;
  };
  aulas: Aula[];
  time: Pessoa[] | null;
};

function detalheDaAula(a: Aula, editando: boolean) {
  const partes: string[] = [];
  if (a.tipoPrincipal) partes.push(rotuloDoArquivo(a.tipoPrincipal));
  if (a.materiais) partes.push(plural(a.materiais, "material para baixar", "materiais para baixar"));
  if (partes.length) return partes.join(" · ");
  return editando ? "Sem conteúdo ainda: clique em Editar" : "Aula em texto";
}

function ModuloPagina() {
  const { modulo: idParam } = useParams<{ modulo: string }>();
  const idModulo = Number(idParam);
  const params = useSearchParams();
  const pedida = lerFuncaoTrilha(params.get("trilha"));
  const router = useRouter();
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [comoTime, setComoTime] = useVerComoTime();

  const [ocupado, setOcupado] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [editandoInfo, setEditandoInfo] = useState(false);
  const [form, setForm] = useState({ titulo: "", descricao: "", cor_capa: CORES_CAPA[0] });
  const [criando, setCriando] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [excluir, setExcluir] = useState<{ tipo: "modulo" } | { tipo: "aula"; aula: Aula } | null>(null);
  const [configSalva, setConfigSalva] = useState<string | null>(null);
  const [aberta, setAberta] = useState<number | null>(null);

  const carregar = useCallback(async () => {
    try {
      const busca = new URLSearchParams();
      if (pedida) busca.set("trilha", pedida.toLowerCase());
      if (comoTime) busca.set("como", "time");
      const r = await api<Resposta>(`/api/trilha/modulos/${idModulo}?${busca}`);
      setDados(r);
      setErro(null);
    } catch (e) {
      setErro(erroTexto(e));
    }
  }, [idModulo, pedida, comoTime]);

  useEffect(() => { carregar(); }, [carregar]);

  if (erro && !dados) return (
    <div className="pt-4">
      <Link href={hrefTrilha(pedida)} className="inline-flex items-center gap-2 text-sm font-bold" style={{ color: "var(--text-sec)" }}><ArrowLeft size={16} /> Voltar para a trilha</Link>
      <Erro texto={erro} />
    </div>
  );
  if (!dados) return <Carregando texto="Carregando o módulo..." />;

  const { eu, modulo, aulas, trilha } = dados;
  const editando = eu.gestor && !comoTime;
  const bloqueado = !modulo.acessivel;
  const idxAtual = aulas.findIndex(a => !a.feita);

  const salvarModulo = async (campos: Record<string, unknown>, aviso?: string) => {
    setOcupado(true); setErroAcao(null); setConfigSalva(null);
    try {
      await api(`/api/trilha/modulos/${idModulo}`, "PATCH", campos);
      await carregar();
      if (aviso) setConfigSalva(aviso);
      return true;
    } catch (e) { setErroAcao(erroTexto(e)); return false; } finally { setOcupado(false); }
  };

  const abrirEdicao = () => {
    setForm({ titulo: modulo.titulo, descricao: modulo.descricao ?? "", cor_capa: modulo.cor_capa });
    setErroAcao(null);
    setEditandoInfo(true);
  };

  const alternarFuncao = (f: FuncaoTrilha) => {
    const novas = modulo.funcoes.includes(f) ? modulo.funcoes.filter(x => x !== f) : [...modulo.funcoes, f];
    if (novas.length === 0) { setErroAcao("O módulo precisa estar em ao menos uma trilha."); return; }
    salvarModulo({ funcoes: novas }, "Salvo.");
  };

  const criarAula = async () => {
    if (!novoNome.trim()) { setErroAcao("Escreva o nome da aula."); return; }
    setOcupado(true); setErroAcao(null);
    try {
      await api("/api/trilha/aulas", "POST", { id_modulo: idModulo, titulo: novoNome });
      setCriando(false); setNovoNome("");
      await carregar();
    } catch (e) { setErroAcao(erroTexto(e)); } finally { setOcupado(false); }
  };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    setOcupado(true); setErroAcao(null);
    try {
      if (excluir.tipo === "modulo") {
        await api(`/api/trilha/modulos/${idModulo}`, "DELETE");
        router.push(hrefTrilha(trilha));
        return;
      }
      await api(`/api/trilha/aulas/${excluir.aula.id_aula}`, "DELETE");
      setExcluir(null);
      await carregar();
    } catch (e) { setErroAcao(erroTexto(e)); } finally { setOcupado(false); }
  };

  const reordenar = async (ids: number[]) => {
    const antes = dados;
    setDados({ ...dados, aulas: ids.map(id => aulas.find(a => a.id_aula === id)!) });
    setErroAcao(null);
    try {
      await api("/api/trilha/ordem", "PUT", { tipo: "aulas", id_modulo: idModulo, ids });
    } catch (e) {
      setDados(antes);
      setErroAcao(erroTexto(e));
    }
  };

  // Setas: troca a aula com a vizinha e salva pela mesma rota do arrastar (null = já está na ponta)
  const moverAula = (id: number, passo: -1 | 1) => {
    const nova = moverNaLista(aulas.map(a => a.id_aula), id, passo);
    return nova ? () => { reordenar(nova); } : null;
  };

  // Admin/Expert marca a aula por alguém do time (ex.: depois do roleplay)
  const marcarPor = async (pessoa: Pessoa, idAula: number, feita: boolean) => {
    const antes = dados;
    setDados({
      ...dados,
      time: (dados.time ?? []).map(p => p.id_usuario !== pessoa.id_usuario ? p
        : { ...p, feitas: feita ? [...p.feitas, idAula] : p.feitas.filter(x => x !== idAula) }),
    });
    setErroAcao(null);
    try {
      await api("/api/trilha/progresso", "PUT", { id_aula: idAula, feita, id_usuario: pessoa.id_usuario });
      if (pessoa.id_usuario === eu.id_usuario) await carregar();
    } catch (e) {
      setDados(antes);
      setErroAcao(erroTexto(e));
    }
  };

  const situacaoPessoa = (p: Pessoa) => {
    const n = aulas.filter(a => p.feitas.includes(a.id_aula)).length;
    if (aulas.length && n >= aulas.length) return "Concluído";
    return n === 0 ? "Não começou" : `${n} de ${aulas.length} aulas`;
  };

  return (
    <div className="pt-4 flex flex-col gap-6 pb-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href={hrefTrilha(trilha)} className="inline-flex items-center gap-2 min-h-[44px] text-sm font-bold" style={{ color: "var(--text-sec)" }}>
          <ArrowLeft size={16} /> Trilha do {NOME_TRILHA[trilha]}
        </Link>
        {eu.gestor && <VerComo comoTime={comoTime} onMudar={setComoTime} />}
      </div>

      {editando && <AvisoEdicao />}
      <AvisoDesatualizado erro={erro} />

      <header className="flex flex-wrap items-start gap-6">
        <Capa tamanho="quadrado" cor={modulo.cor_capa} bloqueado={bloqueado} className="rounded-2xl" />
        <div className="flex-1 min-w-[260px] flex flex-col gap-2">
          <span className="text-xs font-bold tracking-wide" style={{ color: "var(--text-sec)" }}>
            TRILHA DO {NOME_TRILHA[trilha].toUpperCase()}{modulo.rascunho ? " · RASCUNHO" : ""}
          </span>
          {!editandoInfo ? (
            <>
              <h1 className="text-3xl font-black tracking-tight" style={{ color: "var(--text-pri)" }}>{modulo.titulo}</h1>
              {modulo.descricao && <p className="text-[15px] leading-relaxed max-w-3xl whitespace-pre-wrap" style={{ color: "var(--text-sec)" }}>{modulo.descricao}</p>}
              {editando && (
                <div className="flex flex-wrap gap-2 mt-2">
                  <button type="button" onClick={abrirEdicao} className="min-h-[44px] px-4 rounded-xl text-sm font-bold" style={{ background: "var(--bg-surface-3)", color: "var(--text-pri)" }}>
                    Editar nome, texto e capa
                  </button>
                  <button type="button" onClick={() => { setErroAcao(null); setExcluir({ tipo: "modulo" }); }}
                    className="min-h-[44px] px-4 rounded-xl text-sm font-bold" style={{ border: "1px solid rgba(239,68,68,0.6)", color: "#FCA5A5" }}>
                    Excluir módulo
                  </button>
                </div>
              )}
            </>
          ) : (
            <form className="glass-panel border-str p-4 flex flex-col gap-3 max-w-2xl" onSubmit={async e => {
              e.preventDefault();
              if (await salvarModulo({ titulo: form.titulo, descricao: form.descricao, cor_capa: form.cor_capa })) setEditandoInfo(false);
            }}>
              <label className="flex flex-col gap-1.5 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
                Nome do módulo
                <input type="text" required maxLength={120} value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} className="min-h-[44px] font-normal" />
              </label>
              <label className="flex flex-col gap-1.5 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
                Descrição
                <CaixaTexto maxLength={2000} value={form.descricao} onChange={e => setForm({ ...form, descricao: e.target.value })}
                  className="font-normal min-h-[120px]" placeholder="O que a pessoa aprende neste módulo" />
              </label>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-bold mb-1.5" style={{ color: "var(--text-pri)" }}>Cor da capa</legend>
                <div className="flex flex-wrap gap-2">
                  {CORES_CAPA.map(c => (
                    <button key={c} type="button" aria-label={`Cor ${c}`} aria-pressed={form.cor_capa === c} onClick={() => setForm({ ...form, cor_capa: c })}
                      className="w-11 h-11 rounded-xl flex items-center justify-center text-sm font-black"
                      style={{ background: c, color: "#0A0A0A", boxShadow: form.cor_capa === c ? "0 0 0 3px var(--text-pri)" : undefined }}>
                      {form.cor_capa === c && <Check size={20} strokeWidth={3} aria-hidden />}
                    </button>
                  ))}
                </div>
              </fieldset>
              <div className="flex gap-2 justify-end">
                <button type="button" onClick={() => setEditandoInfo(false)} disabled={ocupado} className="min-h-[44px] px-4 rounded-xl text-sm font-bold border border-str" style={{ color: "var(--text-pri)" }}>Cancelar</button>
                <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] text-sm flex items-center gap-2 disabled:opacity-60">
                  {ocupado && <Loader2 size={14} className="animate-spin" />}Salvar
                </button>
              </div>
            </form>
          )}
        </div>
      </header>

      {erroAcao && !excluir && <p role="alert" className="text-sm font-semibold" style={{ color: RED }}>{erroAcao}</p>}

      {bloqueado && (
        <div role="status" className="glass-panel border-str p-4 flex items-center gap-3 text-sm font-semibold" style={{ color: "var(--text-pri)" }}>
          <Lock size={18} /> Este módulo {liberaAoConcluir(modulo.tituloAnterior).replace(/^Libera/, "libera")}.
          <Link href={hrefTrilha(trilha)} className="underline ml-auto" style={{ color: "var(--accent)" }}>Ver a trilha</Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] items-start">
        {/* Aulas */}
        <section aria-labelledby="titulo-aulas" className="flex flex-col gap-3">
          <div className="flex flex-wrap justify-between items-baseline gap-2">
            <h2 id="titulo-aulas" className="text-xl font-black" style={{ color: "var(--text-pri)" }}>Aulas</h2>
            <span className="text-[13px]" style={{ color: "var(--text-sec)" }}>
              {plural(aulas.length, "aula", "aulas")}{modulo.souMembro && !editando ? ` · ${modulo.feitas} feitas` : ""}
            </span>
          </div>

          {aulas.length === 0 && (
            <div className="h-24 border-2 border-dashed border-str rounded-xl flex items-center justify-center text-sm font-medium text-sec px-4 text-center">
              {editando ? "Nenhuma aula ainda. O time só vê o módulo depois da primeira aula." : "Nenhuma aula ainda."}
            </div>
          )}

          {editando && aulas.length > 1 && (
            <AjudaOrdem texto="A ordem aqui é a ordem das aulas para o time. Arraste pela alça ou use as setas." />
          )}

          <AreaArrastavel ids={aulas.map(a => a.id_aula)} onReordenar={reordenar}>
            <div className="flex flex-col gap-2.5">
              {aulas.map((a, i) => {
                const rotulo = rotuloDaAula(a.conclusao, a.tipoPrincipal);
                const conteudo = (
                  <>
                    <span className="block text-[15px] font-bold leading-snug" style={{ color: "var(--text-pri)" }}>{a.titulo}</span>
                    <span className="block text-[13px] mt-0.5" style={{ color: "var(--text-sec)" }}>{detalheDaAula(a, editando)}</span>
                  </>
                );
                return (
                  <Arrastavel key={a.id_aula} id={a.id_aula} ativo={editando}>
                    {alca => (
                      <div className="glass-panel border-str flex flex-wrap items-center gap-3 px-4 py-3" style={i === idxAtual && modulo.souMembro && !editando ? { boxShadow: "inset 3px 0 0 var(--accent)" } : undefined}>
                        {alca}
                        {editando && aulas.length > 1 && (
                          <BotoesOrdem eixo="cima" nome={a.titulo} antes={moverAula(a.id_aula, -1)} depois={moverAula(a.id_aula, 1)} />
                        )}
                        <MarcaAula numero={i + 1} feita={modulo.souMembro && a.feita} atual={modulo.souMembro && !editando && i === idxAtual && !bloqueado} />
                        {bloqueado ? <div className="flex-1 min-w-[180px]">{conteudo}</div> : (
                          <Link href={hrefAula(idModulo, a.id_aula, trilha)} className="flex-1 min-w-[180px] min-h-[44px] flex flex-col justify-center">{conteudo}</Link>
                        )}
                        <Tag rotulo={rotulo} />
                        {editando && (
                          <div className="flex gap-2">
                            <Link href={hrefAula(idModulo, a.id_aula, trilha)} className="min-h-[44px] px-4 rounded-xl text-sm font-bold flex items-center"
                              style={{ background: "var(--bg-surface-3)", color: "var(--text-pri)" }}>Editar</Link>
                            <button type="button" onClick={() => { setErroAcao(null); setExcluir({ tipo: "aula", aula: a }); }}
                              className="min-h-[44px] px-4 rounded-xl text-sm font-bold" style={{ border: "1px solid rgba(239,68,68,0.6)", color: "#FCA5A5" }}>
                              Excluir
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </Arrastavel>
                );
              })}
            </div>
          </AreaArrastavel>

          {editando && (
            !criando ? (
              <button type="button" onClick={() => { setCriando(true); setNovoNome(""); setErroAcao(null); }}
                className="min-h-[52px] rounded-xl border-2 border-dashed border-str flex items-center justify-center gap-2 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
                <Plus size={18} /> Nova aula
              </button>
            ) : (
              <form className="glass-panel border-str p-4 flex flex-wrap items-end gap-2" onSubmit={e => { e.preventDefault(); criarAula(); }}>
                <label className="flex-1 min-w-[220px] flex flex-col gap-1.5 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
                  Nome da aula
                  <input type="text" autoFocus maxLength={160} value={novoNome} onChange={e => setNovoNome(e.target.value)} placeholder="Ex.: Como confirmar a call" className="min-h-[44px] font-normal" />
                </label>
                <button type="button" onClick={() => setCriando(false)} disabled={ocupado} className="min-h-[44px] px-4 rounded-xl text-sm font-bold border border-str" style={{ color: "var(--text-pri)" }}>Cancelar</button>
                <button type="submit" disabled={ocupado} className="btn-primary min-h-[44px] text-sm flex items-center gap-2 disabled:opacity-60">
                  {ocupado && <Loader2 size={14} className="animate-spin" />}Criar aula
                </button>
              </form>
            )
          )}
        </section>

        {/* Lateral */}
        <aside className="flex flex-col gap-4">
          {editando && (
            <section aria-labelledby="titulo-config" className="glass-panel border-str p-5 flex flex-col gap-4">
              <h2 id="titulo-config" className="text-lg font-black" style={{ color: "var(--text-pri)" }}>Configurações do módulo</h2>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-sm font-bold mb-1" style={{ color: "var(--text-pri)" }}>Quem vê este módulo</legend>
                {FUNCOES_TRILHA.map(f => (
                  <label key={f} className="flex items-center gap-3 min-h-[40px] text-sm font-semibold cursor-pointer" style={{ color: "var(--text-pri)" }}>
                    <input type="checkbox" className="w-5 h-5" checked={modulo.funcoes.includes(f)} disabled={ocupado} onChange={() => alternarFuncao(f)} />
                    {NOME_TRILHA[f]}
                  </label>
                ))}
              </fieldset>
              <label className="flex flex-col gap-1.5 text-sm font-bold" style={{ color: "var(--text-pri)" }}>
                Quando libera
                <select className="min-h-[44px] font-normal" disabled={ocupado} value={modulo.libera_apos_anterior ? "anterior" : "comeco"}
                  onChange={e => salvarModulo({ libera_apos_anterior: e.target.value === "anterior" }, "Salvo.")}>
                  <option value="anterior">{modulo.tituloAnterior ? `Depois de concluir “${modulo.tituloAnterior}”` : "Depois de concluir o módulo anterior"}</option>
                  <option value="comeco">Liberado desde o começo</option>
                </select>
              </label>
              {configSalva && <span role="status" className="text-xs font-bold" style={{ color: "#4ADE80" }}>{configSalva}</span>}
            </section>
          )}

          {eu.gestor && !comoTime && dados.time && (
            <section aria-labelledby="titulo-time" className="glass-panel border-str p-5 flex flex-col gap-3">
              <h2 id="titulo-time" className="text-lg font-black" style={{ color: "var(--text-pri)" }}>Time neste módulo</h2>
              {dados.time.length === 0 ? (
                <p className="text-sm" style={{ color: "var(--text-sec)" }}>Ninguém do time faz {modulo.funcoes.length > 1 ? "estas trilhas" : `a trilha do ${NOME_TRILHA[modulo.funcoes[0]]}`} ainda.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {dados.time.map(p => {
                    const abertaAqui = aberta === p.id_usuario;
                    const situacao = situacaoPessoa(p);
                    return (
                      <li key={p.id_usuario} className="flex flex-col">
                        <button type="button" aria-expanded={abertaAqui} onClick={() => setAberta(abertaAqui ? null : p.id_usuario)}
                          className="flex items-center gap-2 min-h-[44px] px-2 rounded-lg text-left hover:bg-surface-2">
                          {abertaAqui ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                          <span className="flex-1 min-w-0 truncate text-sm font-bold" style={{ color: "var(--text-pri)" }}>{p.nome}</span>
                          <span className="text-xs font-bold" style={{ color: situacao === "Concluído" ? "#4ADE80" : "var(--text-sec)" }}>{situacao}</span>
                        </button>
                        {abertaAqui && (
                          <div className="flex flex-col gap-1 pl-8 pr-2 pb-2">
                            {aulas.length === 0 && <span className="text-xs" style={{ color: "var(--text-sec)" }}>Sem aulas.</span>}
                            {aulas.map((a, i) => (
                              <label key={a.id_aula} className="flex items-start gap-2.5 min-h-[36px] py-1 text-[13px] cursor-pointer" style={{ color: "var(--text-pri)" }}>
                                <input type="checkbox" className="w-4 h-4 mt-0.5 flex-none" checked={p.feitas.includes(a.id_aula)}
                                  onChange={e => marcarPor(p, a.id_aula, e.target.checked)} />
                                <span>
                                  {i + 1}. {a.titulo}
                                  {a.conclusao === "lider" && <span className="block text-[11px] font-bold" style={{ color: "#FDBA74" }}>O líder marca depois de conferir</span>}
                                </span>
                              </label>
                            ))}
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-xs" style={{ color: "var(--text-muted)" }}>Abra uma pessoa para marcar as aulas que ela concluiu, como o roleplay conferido.</p>
            </section>
          )}

          {modulo.souMembro && !editando && (
            <section aria-labelledby="titulo-progresso" className="glass-panel border-str p-5 flex flex-col gap-3">
              <h2 id="titulo-progresso" className="text-lg font-black" style={{ color: "var(--text-pri)" }}>Seu progresso</h2>
              <Barra feitas={modulo.feitas} total={modulo.total_aulas} concluido={modulo.concluido} grossa />
              <span className="text-sm font-semibold" style={{ color: "var(--text-pri)" }}>
                {modulo.concluido ? "Módulo concluído" : `${modulo.feitas} de ${modulo.total_aulas} aulas feitas`}
              </span>
              {!bloqueado && modulo.proxima_aula && idxAtual >= 0 && (
                <Link href={hrefAula(idModulo, modulo.proxima_aula, trilha)} className="min-h-[44px] rounded-xl flex items-center justify-center text-sm font-bold"
                  style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
                  {modulo.feitas === 0 ? "Começar a aula 1" : `Continuar a aula ${idxAtual + 1}`}
                </Link>
              )}
            </section>
          )}
        </aside>
      </div>

      {excluir && (
        <Confirmar
          titulo={excluir.tipo === "modulo" ? `Excluir “${modulo.titulo}”?` : "Excluir a aula?"}
          texto={excluir.tipo === "modulo"
            ? "As aulas e os arquivos deste módulo somem para todo o time, e o progresso de quem já fez também. Não dá para desfazer."
            : `“${excluir.aula.titulo}” e os arquivos dela somem para todo o time. Não dá para desfazer.`}
          botao={excluir.tipo === "modulo" ? "Excluir módulo" : "Excluir aula"}
          ocupado={ocupado} erro={erroAcao}
          onCancelar={() => setExcluir(null)} onConfirmar={confirmarExclusao}
        />
      )}
    </div>
  );
}

export default function ModuloPage() {
  return (
    <Suspense fallback={<Carregando texto="Carregando o módulo..." />}>
      <ModuloPagina />
    </Suspense>
  );
}
