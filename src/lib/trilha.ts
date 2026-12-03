/**
 * Trilha (área de membros): Trilha › Módulo › Aula (pedido em 2026-12-03). Uma trilha por projeto.
 * Regras que valem para a tela e para as rotas (db/add_trilha.sql tem as tabelas).
 *
 * - Cada módulo aparece na trilha do SDR, na do Closer ou nas duas, com uma ordem em cada (ordem_sdr, ordem_closer).
 * - Módulo sem aulas é rascunho: o time não vê, e ele não trava o seguinte.
 * - "Libera depois do anterior": fica bloqueado até o módulo anterior da mesma trilha estar concluído.
 * - Só Admin e Expert editam (conferido nas rotas).
 */
import { ehGestao, funcoesDe, type Funcao } from './funcoes';

export type FuncaoTrilha = 'SDR' | 'CLOSER';
export const FUNCOES_TRILHA: FuncaoTrilha[] = ['SDR', 'CLOSER'];
export const NOME_TRILHA: Record<FuncaoTrilha, string> = { SDR: 'SDR', CLOSER: 'Closer' };
export const colunaOrdem = (f: FuncaoTrilha) => (f === 'SDR' ? 'ordem_sdr' : 'ordem_closer');
/** "sdr" / "closer" na URL */
export const lerFuncaoTrilha = (v: unknown): FuncaoTrilha | null => {
    const s = String(v ?? '').toUpperCase();
    return s === 'SDR' || s === 'CLOSER' ? s : null;
};

export type Conclusao = 'membro' | 'lider' | 'crm';
/** O que a tela oferece hoje; 'crm' (desafio medido pelo CRM) fica para depois */
export const CONCLUSOES_NA_TELA: Conclusao[] = ['membro', 'lider'];

export type TipoArquivo = 'video' | 'pdf' | 'imagem' | 'audio' | 'planilha' | 'link';

/** Capas dos módulos (texto escuro por cima) */
export const CORES_CAPA = ['#60A5FA', '#FB923C', '#A78BFA', '#4ADE80', '#F472B6', '#22D3EE', '#F87171', '#94A3B8'];
export const ehCorCapa = (c: unknown): c is string => typeof c === 'string' && /^#[0-9A-Fa-f]{6}$/.test(c);

/** Supabase grátis: 50 MB por arquivo e 1 GB no total */
export const LIMITE_ARQUIVO_BYTES = 50 * 1024 * 1024;
export const LIMITE_TOTAL_BYTES = 1024 * 1024 * 1024;
export const BUCKET_TRILHA = 'trilha';

/** Os mesmos tipos aceitos pelo bucket (db/add_trilha.sql). Vídeo só entra como link. */
const TIPO_POR_MIME: Record<string, Exclude<TipoArquivo, 'video' | 'link'>> = {
    'application/pdf': 'pdf',
    'image/png': 'imagem', 'image/jpeg': 'imagem', 'image/webp': 'imagem', 'image/gif': 'imagem',
    'audio/mpeg': 'audio', 'audio/mp4': 'audio', 'audio/x-m4a': 'audio', 'audio/aac': 'audio',
    'audio/wav': 'audio', 'audio/x-wav': 'audio', 'audio/ogg': 'audio', 'audio/webm': 'audio',
    'text/csv': 'planilha', 'application/vnd.ms-excel': 'planilha',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'planilha',
};
const MIME_POR_EXTENSAO: Record<string, string> = {
    pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
    mp3: 'audio/mpeg', m4a: 'audio/mp4', aac: 'audio/aac', wav: 'audio/wav', ogg: 'audio/ogg',
    csv: 'text/csv', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
/** Para o seletor de arquivos */
export const ACEITA_ARQUIVOS = Object.keys(MIME_POR_EXTENSAO).map(e => `.${e}`).join(',');

export const extensaoDe = (nome: string) => (nome.includes('.') ? nome.split('.').pop()!.toLowerCase() : '');

/** O tipo MIME aceito para o arquivo, ou null. O navegador às vezes não diz o tipo: aí vale a extensão. */
export function mimeAceito(nome: string, tipoDoNavegador: string): string | null {
    if (tipoDoNavegador && TIPO_POR_MIME[tipoDoNavegador]) return tipoDoNavegador;
    const pelaExtensao = MIME_POR_EXTENSAO[extensaoDe(nome)];
    return pelaExtensao ?? null;
}
export const tipoDoMime = (mime: string) => TIPO_POR_MIME[mime] ?? null;

/** Link http(s) válido (nada de javascript: e afins) */
export function linkSeguro(valor: unknown): string | null {
    if (typeof valor !== 'string') return null;
    try {
        const u = new URL(valor.trim());
        return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : null;
    } catch {
        return null;
    }
}

/**
 * Endereço para mostrar o vídeo dentro da aula: YouTube (sem cookies), Vimeo, Loom e Google Drive.
 * Outro link: null (a aula mostra um botão para abrir).
 */
export function embedDoVideo(url: string): string | null {
    let u: URL;
    try { u = new URL(url); } catch { return null; }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.replace(/^(www\.|m\.)/, '');
    const idOk = (id: string | null | undefined): id is string => !!id && /^[\w-]{6,}$/.test(id);

    if (host === 'youtu.be') {
        const id = u.pathname.split('/')[1];
        return idOk(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
        const id = u.pathname === '/watch' ? u.searchParams.get('v') : u.pathname.match(/^\/(?:embed|shorts|live)\/([\w-]+)/)?.[1];
        return idOk(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
    }
    if (host === 'vimeo.com') {
        // vimeo.com/123456 ou, não listado, vimeo.com/123456/abcdef
        const [, id, hash] = u.pathname.split('/');
        if (!/^\d+$/.test(id || '')) return null;
        return `https://player.vimeo.com/video/${id}${hash && /^[\w]+$/.test(hash) ? `?h=${hash}` : ''}`;
    }
    if (host === 'player.vimeo.com' && /^\/video\/\d+/.test(u.pathname)) return u.toString();
    if (host === 'loom.com') {
        const id = u.pathname.match(/^\/(?:share|embed)\/([\w-]+)/)?.[1];
        return idOk(id) ? `https://www.loom.com/embed/${id}` : null;
    }
    if (host === 'drive.google.com') {
        const id = u.pathname.match(/^\/file\/d\/([\w-]+)/)?.[1] ?? u.searchParams.get('id');
        return idOk(id) ? `https://drive.google.com/file/d/${id}/preview` : null;
    }
    return null;
}

const ROTULO_TIPO: Record<TipoArquivo, string> = {
    video: 'Vídeo', pdf: 'PDF', imagem: 'Imagem', audio: 'Áudio', planilha: 'Planilha', link: 'Link',
};
export const rotuloDoArquivo = (t: TipoArquivo) => ROTULO_TIPO[t];

/** O tipo que aparece na lista de aulas: Prática quando o líder confere; senão, o do conteúdo principal */
export function rotuloDaAula(conclusao: Conclusao, tipoPrincipal: TipoArquivo | null): string {
    if (conclusao === 'lider') return 'Prática';
    if (conclusao === 'crm') return 'Medido pelo CRM';
    return tipoPrincipal ? ROTULO_TIPO[tipoPrincipal] : 'Texto';
}

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function formatarTamanho(bytes: number): string {
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(bytes < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',')} MB`;
    const gb = bytes / (1024 * 1024 * 1024);
    return `${Number.isInteger(gb) ? gb : gb.toFixed(2).replace('.', ',')} GB`;
}

// ── Quem é a pessoa ─────────────────────────────────────────────────────────────

export type CadastroUsuario = { id_usuario: number; nome: string; email: string | null; tipo?: string | null; funcoes?: unknown };

/**
 * O cadastro da pessoa logada no projeto: e-mail igual, sem diferença de maiúsculas e espaços
 * (comparação exata: com ilike, "_" e "%" no e-mail valeriam como curinga). Se houver mais de um
 * cadastro com o mesmo e-mail no projeto, vale o de Admin/Expert.
 */
export function cadastroDoEmail<T extends CadastroUsuario>(usuarios: T[], email: string): T | null {
    const alvo = email.trim().toLowerCase();
    if (!alvo) return null;
    const meus = usuarios.filter(u => (u.email || '').trim().toLowerCase() === alvo);
    return meus.find(u => ehGestao(u)) ?? meus[0] ?? null;
}

/** Gestor (Admin/Expert) vê e edita as duas trilhas; o resto vê as trilhas das próprias funções */
export function trilhasDaPessoa(u: CadastroUsuario): { gestor: boolean; funcoes: Funcao[]; trilhas: FuncaoTrilha[]; fazTrilha: FuncaoTrilha[] } {
    const funcoes = funcoesDe(u);
    const gestor = ehGestao(u);
    const fazTrilha = FUNCOES_TRILHA.filter(f => funcoes.includes(f));
    return { gestor, funcoes, trilhas: gestor ? [...FUNCOES_TRILHA] : fazTrilha, fazTrilha };
}

// ── Estado dos módulos numa trilha ──────────────────────────────────────────────

export type ModuloBase = {
    id_modulo: number;
    titulo: string;
    descricao: string | null;
    cor_capa: string;
    ordem_sdr: number | null;
    ordem_closer: number | null;
    libera_apos_anterior: boolean;
    total_aulas: number;
    feitas: number;
};

export type ModuloNaTrilha<M extends ModuloBase = ModuloBase> = M & {
    numero: number;
    rascunho: boolean;
    concluido: boolean;
    bloqueado: boolean;
    /** título do módulo anterior (para "Libera ao concluir “Título”"); a tela não mostra número de módulo */
    tituloAnterior: string | null;
};

export const funcoesDoModulo = (m: Pick<ModuloBase, 'ordem_sdr' | 'ordem_closer'>): FuncaoTrilha[] =>
    FUNCOES_TRILHA.filter(f => m[colunaOrdem(f)] != null);

/**
 * Os módulos de uma trilha, na ordem, com número e situação para a pessoa (feitas = aulas que ela fez).
 * comRascunhos: Admin/Expert veem os módulos sem aula; o time não.
 */
export function montarTrilha<M extends ModuloBase>(modulos: M[], funcao: FuncaoTrilha, comRascunhos: boolean): ModuloNaTrilha<M>[] {
    const col = colunaOrdem(funcao);
    const lista = modulos
        .filter(m => m[col] != null)
        .sort((a, b) => (a[col]! - b[col]!) || (a.id_modulo - b.id_modulo));
    const saida: ModuloNaTrilha<M>[] = [];
    let anterior: { titulo: string; concluido: boolean } | null = null;
    let numero = 0;
    for (const m of lista) {
        const rascunho = m.total_aulas === 0;
        if (rascunho && !comRascunhos) continue;
        numero++;
        if (rascunho) {
            saida.push({ ...m, numero, rascunho, concluido: false, bloqueado: false, tituloAnterior: anterior?.titulo ?? null });
            continue;
        }
        const concluido = m.feitas >= m.total_aulas;
        const bloqueado = !concluido && m.libera_apos_anterior && anterior !== null && !anterior.concluido;
        saida.push({ ...m, numero, rascunho, concluido, bloqueado, tituloAnterior: anterior?.titulo ?? null });
        anterior = { titulo: m.titulo, concluido };
    }
    return saida;
}

/** A lista de ids com um item trocado de lugar com o vizinho (setas de ordem); null se já está na ponta */
export function moverNaLista(ids: number[], id: number, passo: -1 | 1): number[] | null {
    const i = ids.indexOf(id);
    const j = i + passo;
    if (i < 0 || j < 0 || j >= ids.length) return null;
    const nova = [...ids];
    [nova[i], nova[j]] = [nova[j], nova[i]];
    return nova;
}

/** "Libera ao concluir “Gatilhos Mentais”": os módulos não têm número na tela, o título diz qual é (2026-12-03) */
export const liberaAoConcluir = (tituloAnterior: string | null) =>
    tituloAnterior ? `Libera ao concluir “${tituloAnterior}”` : 'Libera ao concluir o módulo anterior';

/** Texto de situação do cartão do módulo */
export function situacaoDoModulo(m: ModuloNaTrilha): string {
    if (m.rascunho) return 'Rascunho: adicione aulas';
    if (m.concluido) return 'Concluído';
    if (m.bloqueado) return liberaAoConcluir(m.tituloAnterior);
    if (m.feitas === 0) return 'Começar';
    return `${m.feitas} de ${m.total_aulas} aulas feitas`;
}

/**
 * O módulo como a pessoa o vê numa trilha (a pedida, se ela vê o módulo nela; senão a primeira em que ele aparece).
 * null: a pessoa não vê o módulo (outra função, ou rascunho para o time).
 * comoTime: Admin/Expert conferindo como o time vê; a numeração não conta os rascunhos (o próprio rascunho
 * aberto continua com número, para dar para montar).
 */
export function moduloParaMim<M extends ModuloBase>(modulos: M[], idModulo: number, eu: { gestor: boolean; trilhas: FuncaoTrilha[] }, pedida: FuncaoTrilha | null, comoTime = false):
    { trilha: FuncaoTrilha; modulo: ModuloNaTrilha<M>; acessivel: boolean } | null {
    const ordem = pedida && eu.trilhas.includes(pedida) ? [pedida, ...eu.trilhas.filter(f => f !== pedida)] : eu.trilhas;
    let primeiro: { trilha: FuncaoTrilha; modulo: ModuloNaTrilha<M> } | null = null;
    let acessivel = false;
    for (const f of ordem) {
        const m = montarTrilha(modulos, f, eu.gestor && !comoTime).find(x => x.id_modulo === idModulo)
            ?? (eu.gestor ? montarTrilha(modulos, f, true).find(x => x.id_modulo === idModulo) : undefined);
        if (!m) continue;
        if (!primeiro) primeiro = { trilha: f, modulo: m };
        if (!m.bloqueado && !m.rascunho) acessivel = true;
    }
    if (!primeiro) return null;
    // Admin/Expert abrem qualquer módulo (inclusive rascunho, para montar)
    return { ...primeiro, acessivel: eu.gestor || acessivel };
}
