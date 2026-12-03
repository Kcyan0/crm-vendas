"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight, Loader2, Plus } from "lucide-react";
import { useProject } from "@/context/ProjectContext";
import {
  NOME_TRILHA, colunaOrdem, lerFuncaoTrilha, montarTrilha, moverNaLista, plural, situacaoDoModulo,
  type FuncaoTrilha, type ModuloBase, type ModuloNaTrilha,
} from "@/lib/trilha";
import {
  Abas, AjudaOrdem, AreaArrastavel, Arrastavel, AvisoDesatualizado, AvisoEdicao, Barra, BotoesOrdem, Capa, Carregando, Confirmar, Erro, RED, VerComo,
  api, erroTexto, hrefAula, hrefModulo, hrefTrilha, useVerComoTime,
} from "./ui";

type Modulo = ModuloBase & { arquivos: number; proxima_aula: number | null; nas_duas: boolean };
type Resposta = {
  eu: { nome: string; gestor: boolean; trilhas: FuncaoTrilha[]; fazTrilha: FuncaoTrilha[] };
  modulos: Modulo[];
};

const resumoDoModulo = (m: Modulo) =>
  `${m.total_aulas === 0 ? "Sem aulas ainda" : plural(m.total_aulas, "aula", "aulas")} · ${m.arquivos === 0 ? "sem arquivos" : plural(m.arquivos, "arquivo", "arquivos")}`;

function TrilhaPagina() {
  const { selectedProject } = useProject();
  const projectId = selectedProject?.id_projeto;
  const router = useRouter();
  const params = useSearchParams();
  const [dados, setDados] = useState<Resposta | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [comoTime, setComoTime] = useVerComoTime();

  const [criando, setCriando] = useState(false);
  const [novoNome, setNovoNome] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [erroAcao, setErroAcao] = useState<string | null>(null);
  const [excluir, setExcluir] = useState<ModuloNaTrilha<Modulo> | null>(null);

  const carregar = useCallback(async () => {
    if (!projectId) return;
    try {
      const r = await api<Resposta>(`/api/trilha?projectId=${projectId}`);
      setDados(r);
      setErro(null);
    } catch (e) {
      setErro(erroTexto(e));
    }
  }, [projectId]);

  useEffect(() => { carregar(); }, [carregar]);

  if (!selectedProject) return <Carregando texto="Carregando..." />;
  if (erro && !dados) return <Erro texto={erro} />;
  if (!dados) return <Carregando texto="Carregando a trilha..." />;

  const { eu } = dados;
  const pedida = lerFuncaoTrilha(params.get("trilha"));
  const funcao: FuncaoTrilha | null = pedida && eu.trilhas.includes(pedida) ? pedida : eu.trilhas[0] ?? null;
  const editando = eu.gestor && !comoTime;
  const modulos = funcao ? montarTrilha(dados.modulos, funcao, editando) : [];
  const concluidos = modulos.filter(m => m.concluido).length;
  const atual = modulos.find(m => !m.rascunho && !m.concluido && !m.bloqueado);
  const mostrarContinuar = !editando && modulos.some(m => !m.rascunho) && (!!funcao && (eu.fazTrilha.includes(funcao) || eu.gestor));

  // Setas: troca o módulo com o vizinho e salva pela mesma rota do arrastar (null = já está na ponta, seta desligada)
  const idsDaOrdem = modulos.map(m => m.id_modulo);
  const mover = (id: number, passo: -1 | 1) => {
    const nova = moverNaLista(idsDaOrdem, id, passo);
    return nova ? () => { reordenar(nova); } : null;
  };

  const mudarTrilha = (f: FuncaoTrilha) => { setCriando(false); router.replace(hrefTrilha(f), { scroll: false }); };

  const criar = async () => {
    if (!funcao) return;
    if (!novoNome.trim()) { setErroAcao("Escreva o nome do módulo."); return; }
    setOcupado(true); setErroAcao(null);
    try {
      await api("/api/trilha", "POST", { projectId, titulo: novoNome, funcao });
      setCriando(false); setNovoNome("");
      await carregar();
    } catch (e) { setErroAcao(erroTexto(e)); } finally { setOcupado(false); }
  };

  const confirmarExclusao = async () => {
    if (!excluir) return;
    setOcupado(true); setErroAcao(null);
    try {
      await api(`/api/trilha/modulos/${excluir.id_modulo}`, "DELETE");
      setExcluir(null);
      await carregar();
    } catch (e) { setErroAcao(erroTexto(e)); } finally { setOcupado(false); }
  };

  // Arrastar: a tela já mostra a ordem nova; se a rota recusar, volta como estava
  const reordenar = async (ids: number[]) => {
    if (!funcao) return;
    const col = colunaOrdem(funcao);
    const antes = dados;
    setDados({ ...dados, modulos: dados.modulos.map(m => (ids.includes(m.id_modulo) ? { ...m, [col]: ids.indexOf(m.id_modulo) + 1 } : m)) });
    setErroAcao(null);
    try {
      await api("/api/trilha/ordem", "PUT", { tipo: "modulos", projectId, funcao, ids });
    } catch (e) {
      setDados(antes);
      setErroAcao(erroTexto(e));
    }
  };

  return (
    <div className="pt-4 flex flex-col gap-6 pb-10">
      <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h2 className="text-3xl font-black tracking-tight" style={{ color: "var(--text-pri)" }}>Trilha</h2>
          <p className="mt-1 text-sm leading-relaxed" style={{ color: "var(--text-sec)" }}>
            Módulos e aulas para cada função, com vídeos, PDFs e áudios dentro. Um módulo libera quando o anterior é concluído.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {eu.trilhas.length > 1 && funcao && (
            <Abas rotulo="Trilha" valor={funcao} onMudar={mudarTrilha}
              opcoes={eu.trilhas.map(f => ({ valor: f, texto: NOME_TRILHA[f] }))} />
          )}
          {eu.gestor && <VerComo comoTime={comoTime} onMudar={setComoTime} />}
        </div>
      </header>

      {editando && <AvisoEdicao />}
      <AvisoDesatualizado erro={erro} />
      {erroAcao && !excluir && <p role="alert" className="text-sm font-semibold" style={{ color: RED }}>{erroAcao}</p>}

      {!funcao ? (
        <div className="h-32 border-2 border-dashed border-str rounded-xl flex items-center justify-center text-sm font-medium text-sec px-4 text-center">
          A trilha é para SDR e Closer. Sua função neste projeto não tem trilha.
        </div>
      ) : (
        <>
          {mostrarContinuar && (
            <section aria-label="Continuar" className="glass-panel border-str p-5 md:px-6 flex flex-wrap items-center gap-4 md:gap-7">
              <div className="flex-1 min-w-[240px] flex flex-col gap-1">
                <span className="text-[13px] font-semibold" style={{ color: "var(--text-sec)" }}>Continuar de onde parou</span>
                <span className="text-xl font-black" style={{ color: "var(--text-pri)" }}>
                  {atual ? atual.titulo : "Trilha concluída"}
                </span>
                <span className="text-[13px]" style={{ color: "var(--text-sec)" }}>
                  {atual ? `${atual.feitas} de ${atual.total_aulas} aulas feitas neste módulo` : "Todas as aulas feitas"}
                </span>
              </div>
              {atual?.proxima_aula && (
                <Link href={hrefAula(atual.id_modulo, atual.proxima_aula, funcao)}
                  className="flex items-center gap-2 min-h-[44px] px-5 rounded-xl text-sm font-bold" style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
                  Continuar <ArrowRight size={18} />
                </Link>
              )}
            </section>
          )}

          <section aria-labelledby="titulo-modulos" className="flex flex-col gap-4">
            <div className="flex flex-wrap justify-between items-baseline gap-2">
              <h3 id="titulo-modulos" className="text-xl font-black" style={{ color: "var(--text-pri)" }}>Trilha do {NOME_TRILHA[funcao]}</h3>
              <span className="text-[13px]" style={{ color: "var(--text-sec)" }}>
                {plural(modulos.length, "módulo", "módulos")} · {plural(concluidos, "concluído", "concluídos")}
              </span>
            </div>

            {modulos.length === 0 && !editando && (
              <div className="h-32 border-2 border-dashed border-str rounded-xl flex items-center justify-center text-sm font-medium text-sec">
                Ainda não há módulos nesta trilha.
              </div>
            )}

            {editando && modulos.length > 1 && (
              <AjudaOrdem texto="A ordem aqui é a ordem que o time vê e em que os módulos liberam. Arraste pela alça ou use as setas." />
            )}

            <AreaArrastavel grade ids={idsDaOrdem} onReordenar={reordenar}>
              <div className="grid gap-[18px]" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))" }}>
                {modulos.map(m => (
                  <Arrastavel key={m.id_modulo} id={m.id_modulo} ativo={editando} className="flex">
                    {alca => (
                      <article className="glass-panel border-str overflow-hidden flex flex-col w-full" style={{ borderRadius: 16 }}>
                        <Link href={hrefModulo(m.id_modulo, funcao)} className="flex flex-col flex-1">
                          <Capa cor={m.cor_capa} bloqueado={m.bloqueado} concluido={m.concluido} />
                          <div className="px-[18px] pt-4 pb-[18px] flex flex-col gap-2 flex-1">
                            <h4 className="text-[17px] font-black leading-snug" style={{ color: "var(--text-pri)" }}>{m.titulo}</h4>
                            <span className="text-[13px]" style={{ color: "var(--text-sec)" }}>
                              {resumoDoModulo(m)}{editando && m.nas_duas ? " · SDR e Closer" : ""}
                            </span>
                            <div className="mt-auto pt-2 flex flex-col gap-1.5">
                              <Barra feitas={m.feitas} total={m.total_aulas} concluido={m.concluido} />
                              <span className="text-xs font-bold" style={{ color: "var(--text-pri)" }}>{situacaoDoModulo(m)}</span>
                            </div>
                          </div>
                        </Link>
                        {editando && (
                          <div className="flex flex-col gap-2 px-3.5 py-3 border-t border-str" style={{ background: "var(--bg-surface-2)" }}>
                            {modulos.length > 1 && (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold mr-auto" style={{ color: "var(--text-sec)" }}>Ordem</span>
                                {alca}
                                <BotoesOrdem eixo="lado" nome={m.titulo}
                                  antes={mover(m.id_modulo, -1)} depois={mover(m.id_modulo, 1)} />
                              </div>
                            )}
                            <div className="flex gap-2">
                              <Link href={hrefModulo(m.id_modulo, funcao)} className="flex-1 min-h-[44px] flex items-center justify-center rounded-xl text-sm font-bold"
                                style={{ background: "var(--bg-surface-3)", color: "var(--text-pri)" }}>Editar</Link>
                              <button type="button" onClick={() => { setErroAcao(null); setExcluir(m); }}
                                className="flex-1 min-h-[44px] rounded-xl text-sm font-bold" style={{ border: "1px solid rgba(239,68,68,0.6)", color: "#FCA5A5" }}>
                                Excluir
                              </button>
                            </div>
                          </div>
                        )}
                      </article>
                    )}
                  </Arrastavel>
                ))}

                {editando && (
                  <div className="min-h-[300px] rounded-2xl border-2 border-dashed border-str flex flex-col items-center justify-center gap-3.5 p-6 text-center">
                    {!criando ? (
                      <button type="button" onClick={() => { setCriando(true); setNovoNome(""); setErroAcao(null); }}
                        className="flex flex-col items-center gap-2.5 px-5 py-4 rounded-xl" style={{ color: "var(--text-pri)" }}>
                        <span className="w-12 h-12 rounded-full flex items-center justify-center" style={{ background: "var(--accent)", color: "var(--accent-text)" }}>
                          <Plus size={22} strokeWidth={2.6} />
                        </span>
                        <span className="text-base font-black">Novo módulo</span>
                        <span className="text-[13px] font-medium" style={{ color: "var(--text-sec)" }}>Entra no fim da trilha. Depois você adiciona as aulas.</span>
                      </button>
                    ) : (
                      <form className="w-full flex flex-col gap-2.5 text-left" onSubmit={e => { e.preventDefault(); criar(); }}>
                        <label htmlFor="nome-modulo" className="text-sm font-bold" style={{ color: "var(--text-pri)" }}>Nome do módulo</label>
                        <input id="nome-modulo" type="text" autoFocus maxLength={120} value={novoNome} onChange={e => setNovoNome(e.target.value)}
                          placeholder="Ex.: Pós-venda" className="min-h-[44px] w-full" />
                        <p className="text-xs" style={{ color: "var(--text-muted)" }}>Entra na trilha do {NOME_TRILHA[funcao]}. Nas configurações do módulo dá para pôr nas duas.</p>
                        <div className="flex gap-2">
                          <button type="button" onClick={() => setCriando(false)} disabled={ocupado}
                            className="flex-1 min-h-[44px] rounded-xl text-sm font-bold border border-str" style={{ color: "var(--text-pri)" }}>Cancelar</button>
                          <button type="submit" disabled={ocupado} className="btn-primary flex-1 min-h-[44px] text-sm flex items-center justify-center gap-2 disabled:opacity-60">
                            {ocupado && <Loader2 size={14} className="animate-spin" />}Criar módulo
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}
              </div>
            </AreaArrastavel>
          </section>
        </>
      )}

      {excluir && (
        <Confirmar
          titulo={`Excluir “${excluir.titulo}”?`}
          texto="As aulas e os arquivos deste módulo somem para todo o time, e o progresso de quem já fez também. Não dá para desfazer."
          botao="Excluir módulo" ocupado={ocupado} erro={erroAcao}
          onCancelar={() => setExcluir(null)} onConfirmar={confirmarExclusao}
        />
      )}
    </div>
  );
}

export default function TrilhaPage() {
  return (
    <Suspense fallback={<Carregando texto="Carregando a trilha..." />}>
      <TrilhaPagina />
    </Suspense>
  );
}
