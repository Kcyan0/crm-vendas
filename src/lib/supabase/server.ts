import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'

export async function createClient() {
  const cookieStore = await cookies()

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://dummy-build.supabase.co',
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'dummy-key',
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          } catch {
            // Este método é chamado de Server Components.
            // Erros podem ser ignorados ao tentar setar cookies aqui.
          }
        },
      },
    }
  )
}

/**
 * Quem está logado (e-mail e id), conferido pelo carimbo do crachá de login (2026-11-29).
 * O getClaims confere aqui mesmo a assinatura do token com a chave pública do Supabase,
 * em vez de perguntar a cada chamada ao serviço de login, que consulta o banco (o banco do
 * plano grátis está no limite). Enquanto o projeto assinar com a chave antiga (JWT secret,
 * HS256), o próprio getClaims pergunta ao login como antes; com as chaves novas (JWT Signing
 * Keys) passa a conferir sozinho. Contrapartida: quem for bloqueado no Supabase continua
 * com o crachá até ele vencer (até 1 hora).
 */
export async function usuarioLogado(): Promise<{ id: string; email: string | null; nome: string | null } | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.auth.getClaims()
  if (error || !data?.claims?.sub) return null
  const { sub, email, user_metadata } = data.claims
  const nome = user_metadata?.full_name
  return {
    id: sub,
    email: typeof email === 'string' && email ? email : null,
    nome: typeof nome === 'string' && nome ? nome : null,
  }
}
