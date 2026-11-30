"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';

type Projeto = {
    id_projeto: number;
    nome: string;
    descricao?: string;
};

type UserType = {
    email: string;
    tipo?: string | null;   // função principal: 'ADMIN' | 'EXPERT' | 'CLOSER' | 'SDR' | null
    funcoes?: Funcao[];     // todas as funções (a pessoa pode ter várias, ex.: Admin + Closer)
} | null;

type ProjectContextType = {
    projetos: Projeto[];
    selectedProject: Projeto | null;
    setSelectedProject: (projeto: Projeto) => void;
    isLoading: boolean;
    user: UserType;
    isAdmin: boolean;   // true for ADMIN or EXPERT roles
    userName: string;   // display name for activity logs
};

const ProjectContext = createContext<ProjectContextType | undefined>(undefined);

import { createClient } from '@/lib/supabase/browser';
import { ehGestao, funcoesDe, tipoPrincipal, type Funcao } from '@/lib/funcoes';

export function ProjectProvider({ children }: { children: ReactNode }) {
    const [projetos, setProjetos] = useState<Projeto[]>([]);
    const [selectedProject, setSelectedProject] = useState<Projeto | null>(null);
    const [isLoading, setIsLoading] = useState(true);
    const [user, setUser] = useState<UserType>(null);

    useEffect(() => {
        const fetchUserDataAndProjects = async () => {
            const loadUser = async () => {
                const supabase = createClient();
                // Crachá guardado no aparelho, sem perguntar ao serviço de login (que consulta o banco).
                // Só serve para mostrar nome e cargo; quem confere o login de verdade é o servidor.
                const { data: { session } } = await supabase.auth.getSession();
                const authUser = session?.user;
                if (authUser && authUser.email) {
                    // Look up the user's role AND name in our usuarios table.
                    // Todas as colunas: funcoes só existe depois da migração, e pedir uma coluna que não existe
                    // voltaria vazio, o que abaixo vira "dono do sistema" (Admin) para todo mundo
                    const { data: dbUser } = await supabase
                        .from('usuarios')
                        .select('*')
                        .ilike('email', authUser.email.trim())  // case-insensitive
                        .maybeSingle();
                    // If NOT in the team table → system owner → treat as ADMIN
                    const funcoes: Funcao[] = dbUser ? funcoesDe(dbUser) : ['ADMIN'];
                    const tipo = dbUser ? (funcoes.length ? tipoPrincipal(funcoes) : null) : 'ADMIN';
                    // Display name: from table if found, else email prefix
                    const nome = dbUser?.nome ?? authUser.email.split('@')[0];
                    setUser({ email: authUser.email, tipo, funcoes, nome } as any);
                }
            };

            const loadProjects = async () => {
                const res = await fetch('/api/projetos');
                const data = await res.json();

                if (data.projetos && data.projetos.length > 0) {
                    setProjetos(data.projetos);

                    // Verifica se já existe um projeto salvo no localStorage e usa ele
                    const savedId = localStorage.getItem('feracrm_selected_project');
                    if (savedId) {
                        const project = data.projetos.find((p: Projeto) => p.id_projeto === parseInt(savedId));
                        if (project) {
                            setSelectedProject(project);
                        } else {
                            setSelectedProject(data.projetos[0]);
                        }
                    } else {
                        setSelectedProject(data.projetos[0]);
                    }
                }
            };

            try {
                // Em paralelo: as telas só precisam do projeto para começar a carregar os dados
                const results = await Promise.allSettled([loadUser(), loadProjects()]);
                for (const r of results) {
                    if (r.status === 'rejected') console.error("Erro ao carregar sessão e projetos", r.reason);
                }
            } finally {
                setIsLoading(false);
            }
        };

        fetchUserDataAndProjects();
    }, []);

    const handleSelectProject = (projeto: Projeto) => {
        setSelectedProject(projeto);
        localStorage.setItem('feracrm_selected_project', projeto.id_projeto.toString());
        // Forçar reload das páginas sempre que um projeto é trocado para limpar estados antigos
        window.location.reload();
    };

    // Admin ou Expert entre as funções (pode vir junto de SDR/Closer)
    const isAdmin = !!user && ehGestao(user);
    const userName: string = (user as any)?.nome ?? (user?.email?.split('@')[0] ?? 'Usuário');

    return (
        <ProjectContext.Provider value={{
            projetos,
            selectedProject,
            setSelectedProject: handleSelectProject,
            isLoading,
            user,
            isAdmin,
            userName,
        }}>
            {children}
        </ProjectContext.Provider>
    );
}

export function useProject() {
    const context = useContext(ProjectContext);
    if (context === undefined) {
        throw new Error('useProject must be used within a ProjectProvider');
    }
    return context;
}
