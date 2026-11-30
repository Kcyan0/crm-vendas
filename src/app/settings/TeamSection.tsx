"use client";

import { useState, useEffect } from "react";
import { UserPlus, MoreVertical, CreditCard } from "lucide-react";
import { useProject } from "@/context/ProjectContext";
import { FUNCOES, NOME_FUNCAO, funcoesDe, type Funcao } from "@/lib/funcoes";

type User = {
    id_usuario: number;
    nome: string;
    email: string;
    tipo: string;
    funcoes?: string[];
    ativo: boolean;
    salario_fixo_mensal: number;
    percentual_comissao_sdr: number;
    percentual_comissao_closer: number;
};

export function TeamSection() {
    const [team, setTeam] = useState<User[]>([]);
    const [isModalOpen, setIsModalOpen] = useState(false);
    const [editingUserId, setEditingUserId] = useState<number | null>(null);
    // Funções: SDR e Closer (o trabalho) e Admin/Expert (o acesso); a pessoa pode ter várias, ao menos uma
    const [formData, setFormData] = useState({
        nome: "", email: "", funcoes: ["SDR"] as Funcao[], salario: "0", pctSdr: "0", pctCloser: "0", ativo: true, senha: ""
    });
    const [erroFuncoes, setErroFuncoes] = useState(false);
    const alternarFuncao = (f: Funcao) => {
        setErroFuncoes(false);
        setFormData(prev => ({
            ...prev,
            funcoes: prev.funcoes.includes(f) ? prev.funcoes.filter(x => x !== f) : FUNCOES.filter(x => x === f || prev.funcoes.includes(x)),
        }));
    };

    const { selectedProject } = useProject();

    const fetchUsers = () => {
        if (!selectedProject) return;
        fetch(`/api/users?projectId=${selectedProject.id_projeto}`)
            .then(res => res.json())
            .then(data => setTeam(data));
    };

    useEffect(() => {
        if (selectedProject) {
            fetchUsers();
        }
    }, [selectedProject]);

    const handleOpenCreate = () => {
        setEditingUserId(null);
        setFormData({ nome: "", email: "", funcoes: ["SDR"], salario: "0", pctSdr: "0", pctCloser: "0", ativo: true, senha: "" });
        setErroFuncoes(false);
        setIsModalOpen(true);
    };

    const handleOpenEdit = (user: User) => {
        setEditingUserId(user.id_usuario);
        setFormData({
            nome: user.nome,
            email: user.email,
            funcoes: funcoesDe(user),
            salario: user.salario_fixo_mensal?.toString() || "0",
            pctSdr: user.percentual_comissao_sdr?.toString() || "0",
            pctCloser: user.percentual_comissao_closer?.toString() || "0",
            // O banco guarda true/false; antes comparava com 1, o formulário abria desmarcado e salvar inativava a pessoa
            ativo: !!user.ativo,
            senha: ""
        });
        setErroFuncoes(false);
        setIsModalOpen(true);
    };

    const handleSaveUser = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedProject) return;
        if (formData.funcoes.length === 0) { setErroFuncoes(true); return; }
        try {
            const method = editingUserId ? "PUT" : "POST";
            const body: any = {
                id_usuario: editingUserId,
                nome: formData.nome,
                email: formData.email,
                funcoes: formData.funcoes,
                salario: parseFloat(formData.salario),
                pctSdr: parseFloat(formData.pctSdr),
                pctCloser: parseFloat(formData.pctCloser),
                ativo: formData.ativo,
                id_projeto: selectedProject.id_projeto
            };

            if (formData.senha && formData.senha.trim()) {
                body.senha = formData.senha.trim();
            }

            const res = await fetch("/api/users", {
                method,
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                alert(errData.error || "Erro ao salvar usuário.");
                return;
            }

            setIsModalOpen(false);
            fetchUsers();
        } catch (err: any) {
            console.error("Erro ao salvar usuário:", err);
            alert("Erro de conexão ao salvar usuário: " + (err.message || err));
        }
    };

    const handleDeleteUser = async () => {
        if (!editingUserId) return;
        if (!confirm('Deseja realmente remover este membro da equipe permanentemente?')) return;
        try {
            await fetch(`/api/users?id=${editingUserId}`, { method: 'DELETE' });
            setIsModalOpen(false);
            fetchUsers();
        } catch (e) {
            console.error(e);
        }
    };

    return (
        <div className="flex-1 min-h-0 flex flex-col">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-end mb-6 gap-4">
                <div>
                    <h3 className="text-xl font-bold text-white">Gestão do Time</h3>
                    <p className="text-sec mt-1">Configure permissões, comissionamentos e salários. A senha padrão inicial de novos membros é <span className="text-accent font-semibold">0000</span>.</p>
                </div>
                <button onClick={handleOpenCreate} className="w-full sm:w-auto btn-primary flex items-center justify-center gap-2">
                    <UserPlus size={18} />
                    <span>Novo Membro</span>
                </button>
            </div>

            <div className="glass-panel overflow-hidden bg-surface flex flex-col flex-1 min-h-0">
                <div className="overflow-x-auto overflow-y-auto flex-1">
                    <table className="w-full text-left border-collapse">
                        <thead className="sticky top-0 z-10">
                            <tr className="border-b border-str bg-app">
                                <th className="p-4 text-xs font-semibold text-sec tracking-wider uppercase">Nome / Cargo</th>
                                <th className="p-4 text-xs font-semibold text-sec tracking-wider uppercase">Status</th>
                                <th className="p-4 text-xs font-semibold text-sec tracking-wider uppercase">Salário Fixo</th>
                                <th className="p-4 text-xs font-semibold text-sec tracking-wider uppercase">Comissão SDR</th>
                                <th className="p-4 text-xs font-semibold text-sec tracking-wider uppercase">Comissão Closer</th>
                                <th className="p-4 text-xs font-semibold text-sec tracking-wider uppercase text-right">Ações</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {team.map((member) => (
                                <tr key={member.id_usuario} className="hover:bg-app transition-colors">
                                    <td className="p-4">
                                        <div className="flex items-center gap-3">
                                            <div className="w-10 h-10 rounded-full bg-surface flex items-center justify-center text-white font-bold border border-str">
                                                {member.nome.charAt(0)}
                                            </div>
                                            <div>
                                                <p className="font-semibold text-white">{member.nome}</p>
                                                <p className="text-xs text-sec">{member.email}</p>
                                                <div className="flex flex-wrap gap-1 mt-1">
                                                    {funcoesDe(member).map(f => (
                                                        <span key={f} className="inline-block px-2 py-0.5 rounded text-[10px] font-bold bg-orange-100 text-orange-600">
                                                            {f}
                                                        </span>
                                                    ))}
                                                </div>
                                            </div>
                                        </div>
                                    </td>
                                    <td className="p-4">
                                        <span className={`px-3 py-1 rounded-full text-xs font-bold border ${member.ativo ? 'bg-emerald-100 text-emerald-700 border-emerald-200' : 'bg-red-100 text-red-600 border-red-200'}`}>
                                            {member.ativo ? "Ativo" : "Inativo"}
                                        </span>
                                    </td>
                                    <td className="p-4">
                                        <div className="flex items-center gap-2 text-white font-bold">
                                            <CreditCard size={14} className="text-sec" />
                                            R$ {member.salario_fixo_mensal?.toFixed(2) || '0.00'}
                                        </div>
                                    </td>
                                    <td className="p-4 text-white font-bold">
                                        {member.percentual_comissao_sdr}%
                                    </td>
                                    <td className="p-4 text-white font-bold">
                                        {member.percentual_comissao_closer}%
                                    </td>
                                    <td className="p-4 text-right">
                                        <button
                                            onClick={() => handleOpenEdit(member)}
                                            className="p-2 text-orange-500 hover:text-orange-700 rounded-lg hover:bg-orange-50 transition-colors font-bold text-sm"
                                        >
                                            Editar
                                        </button>
                                    </td>
                                </tr>
                            ))}

                            {team.length === 0 && (
                                <tr>
                                    <td colSpan={6} className="p-8 text-center text-sec">
                                        Carregando membros...
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
            </div>

            {/* Modal de Membro */}
            {isModalOpen && (
                <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-slate-900/40 backdrop-blur-sm p-0 md:p-4">
                    <div className="glass-panel w-full max-w-lg p-4 md:p-6 relative bg-surface max-h-[90vh] overflow-y-auto rounded-t-2xl md:rounded-2xl">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-xl font-bold text-white">
                                {editingUserId ? "Editar Membro" : "Novo Membro"}
                            </h3>
                            <button onClick={() => setIsModalOpen(false)} className="text-sec hover:text-white">✕</button>
                        </div>

                        <form onSubmit={handleSaveUser} className="space-y-4">
                            <div>
                                <label className="block text-sm font-medium text-white mb-1">Nome Completo *</label>
                                <input required type="text" className="w-full" value={formData.nome} onChange={(e) => setFormData({ ...formData, nome: e.target.value })} />
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-white mb-1">E-mail *</label>
                                <input required type="email" className="w-full" value={formData.email} onChange={(e) => setFormData({ ...formData, email: e.target.value })} />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-white mb-1">
                                    {editingUserId ? "Alterar Senha de Acesso" : "Senha de Acesso (Login)"}
                                </label>
                                <input
                                    type="text"
                                    className="w-full bg-surface"
                                    placeholder={editingUserId ? "Deixe em branco para manter a atual" : "Padrão: 0000"}
                                    value={formData.senha}
                                    onChange={(e) => setFormData({ ...formData, senha: e.target.value })}
                                />
                                <p className="text-[11px] text-sec mt-1">
                                    {editingUserId
                                        ? "Preencha apenas se quiser redefinir a senha do membro no login."
                                        : "Se deixar em branco, a senha padrão será 0000."}
                                </p>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <fieldset>
                                    <legend className="block text-sm font-medium text-white mb-1">Cargo *</legend>
                                    <div className="grid grid-cols-2 gap-x-3 gap-y-2 pt-1">
                                        {FUNCOES.map(f => (
                                            <label key={f} className="flex items-center gap-2 cursor-pointer text-white text-sm">
                                                <input type="checkbox" className="w-4 h-4 rounded border-slate-300 focus:ring-orange-500"
                                                    checked={formData.funcoes.includes(f)} onChange={() => alternarFuncao(f)} />
                                                {NOME_FUNCAO[f]}
                                            </label>
                                        ))}
                                    </div>
                                    <p className="text-[11px] mt-1.5" style={{ color: erroFuncoes ? '#f87171' : 'var(--text-sec)' }}>
                                        {erroFuncoes ? 'Marque ao menos uma função.' : 'Pode marcar mais de uma. Admin e Expert dão acesso a tudo do projeto.'}
                                    </p>
                                </fieldset>
                                <div className="flex items-end pb-2">
                                    <label className="flex items-center gap-2 cursor-pointer text-white">
                                        <input type="checkbox" className="w-4 h-4 rounded border-slate-300 focus:ring-orange-500" checked={formData.ativo} onChange={(e) => setFormData({ ...formData, ativo: e.target.checked })} />
                                        Usuário Ativo
                                    </label>
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4 pt-4 border-t border-[#222222]">
                                <div>
                                    <label className="block text-sm font-medium text-white mb-1">Salário (R$)</label>
                                    <input type="number" step="0.01" className="w-full bg-surface" value={formData.salario} onChange={(e) => setFormData({ ...formData, salario: e.target.value })} />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-white mb-1">% SDR</label>
                                    <input type="number" step="0.1" className="w-full bg-surface" value={formData.pctSdr} onChange={(e) => setFormData({ ...formData, pctSdr: e.target.value })} />
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-white mb-1">% Closer</label>
                                    <input type="number" step="0.1" className="w-full bg-surface" value={formData.pctCloser} onChange={(e) => setFormData({ ...formData, pctCloser: e.target.value })} />
                                </div>
                            </div>

                            <div className="flex justify-between items-center mt-8 pt-4 border-t border-[#222222] flex-col-reverse md:flex-row gap-4">
                                {editingUserId ? (
                                    <button type="button" onClick={handleDeleteUser} className="w-full md:w-auto px-4 py-2 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors font-bold justify-center flex items-center">
                                        Excluir Membro
                                    </button>
                                ) : <div className="hidden md:block"></div>}

                                <div className="flex gap-3 w-full md:w-auto">
                                    <button type="button" onClick={() => setIsModalOpen(false)} className="flex-1 md:flex-none px-4 py-2 text-sec hover:text-white transition-colors">Cancelar</button>
                                    <button type="submit" className="flex-1 md:flex-none btn-primary justify-center">{editingUserId ? "Salvar" : "Criar Membro"}</button>
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
