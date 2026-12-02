'use client'

import { useActionState } from 'react'
import type { Falha } from '@/lib/acoes'
import { BotaoEnviar } from '@/components/ui/BotaoEnviar'

interface Props {
  trocar: (formData: FormData) => Promise<Falha | void>
}

type Estado = { erro: string | null; ok: boolean }

const CAMPOS = [
  { name: 'atual', rotulo: 'Senha atual', autoComplete: 'current-password' },
  { name: 'nova', rotulo: 'Nova senha', autoComplete: 'new-password' },
  { name: 'confirmacao', rotulo: 'Repita a nova senha', autoComplete: 'new-password' },
] as const

export function TrocarSenha({ trocar }: Props) {
  // O formulário se limpa depois de cada envio; as senhas não ficam nos campos
  const [estado, enviar] = useActionState<Estado, FormData>(
    async (_, formData) => {
      const r = await trocar(formData)
      return r?.erro ? { erro: r.erro, ok: false } : { erro: null, ok: true }
    },
    { erro: null, ok: false },
  )

  return (
    <form action={enviar} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        {CAMPOS.map((c) => (
          <div key={c.name}>
            <label htmlFor={`senha-${c.name}`} className="legenda">
              {c.rotulo}
            </label>
            <input
              id={`senha-${c.name}`}
              name={c.name}
              type="password"
              required
              minLength={c.name === 'atual' ? undefined : 8}
              autoComplete={c.autoComplete}
              className="campo"
            />
          </div>
        ))}
      </div>
      <p className="ajuda">Pelo menos 8 caracteres.</p>
      {estado.erro && (
        <p className="aviso aviso-erro" role="alert">
          {estado.erro}
        </p>
      )}
      {estado.ok && (
        <p className="aviso aviso-ok" role="status">
          Senha trocada. Use a nova no próximo acesso.
        </p>
      )}
      <BotaoEnviar pendente="Trocando…" className="btn btn-secundario">
        Trocar senha
      </BotaoEnviar>
    </form>
  )
}
