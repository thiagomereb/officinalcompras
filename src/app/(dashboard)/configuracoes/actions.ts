'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import type { Falha } from '@/lib/acoes'
import { ehUnidadeFarmacia } from '@/lib/unidades-farmacia'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const SENHA_MINIMA = 8

// A unidade da farmácia de um login: decide qual código de produto ele vê.
// Só administrador define (o banco também barra os outros logins).
export async function definirUnidadeUsuario(userId: string, unidade: string | null): Promise<Falha | void> {
  if (!UUID.test(userId)) return { erro: 'Login inválido.' }
  if (unidade != null && !ehUnidadeFarmacia(unidade)) return { erro: 'Unidade inválida.' }
  const supabase = await createClient()
  const { data: admin } = await supabase.rpc('login_admin')
  if (!admin) return { erro: 'Só um administrador define a unidade dos logins.' }
  const { data, error } = await supabase
    .from('usuarios_unidade')
    .update({ unidade, updated_at: new Date().toISOString() })
    .eq('user_id', userId)
    .select('user_id')
  if (error) return { erro: error.message }
  if (!data?.length) return { erro: 'Login não encontrado.' }
  // A unidade do login aparece em todas as telas (menu, códigos)
  revalidatePath('/', 'layout')
}

// Nome que aparece no menu no lugar do e-mail
export async function salvarNome(nome: string): Promise<Falha | void> {
  const limpo = nome.replace(/\s+/g, ' ').trim().slice(0, 80)
  const supabase = await createClient()
  const { error } = await supabase.auth.updateUser({ data: { full_name: limpo } })
  if (error) return { erro: `Não foi possível salvar o nome: ${error.message}` }
  // O menu lê o nome do token da sessão; renova o token para o nome novo já valer
  await supabase.auth.refreshSession()
  revalidatePath('/', 'layout')
}

export async function trocarSenha(formData: FormData): Promise<Falha | void> {
  const atual = String(formData.get('atual') ?? '')
  const nova = String(formData.get('nova') ?? '')
  const confirmacao = String(formData.get('confirmacao') ?? '')
  if (!atual) return { erro: 'Digite a senha atual.' }
  if (nova.length < SENHA_MINIMA) return { erro: `A nova senha precisa de pelo menos ${SENHA_MINIMA} caracteres.` }
  if (nova !== confirmacao) return { erro: 'A confirmação não bate com a nova senha.' }
  if (nova === atual) return { erro: 'A nova senha precisa ser diferente da atual.' }

  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const email = data?.claims?.email
  if (!email) return { erro: 'Sessão expirada. Entre de novo.' }

  // Confere a senha atual entrando de novo; a sessão fica renovada, o que o
  // Supabase também pede para trocar a senha
  const { error: errLogin } = await supabase.auth.signInWithPassword({ email, password: atual })
  if (errLogin) return { erro: 'Senha atual incorreta.' }

  const { error } = await supabase.auth.updateUser({ password: nova })
  if (!error) return
  if (error.code === 'same_password') return { erro: 'A nova senha precisa ser diferente da atual.' }
  if (error.code === 'weak_password') return { erro: 'Senha fraca: use letras e números, e evite senhas comuns.' }
  return { erro: `Não foi possível trocar a senha: ${error.message}` }
}
