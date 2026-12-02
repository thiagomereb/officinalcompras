'use client'

import { useState, useTransition } from 'react'
import type { Falha } from '@/lib/acoes'

interface Props {
  nome: string
  salvar: (nome: string) => Promise<Falha | void>
}

// Nome que aparece no menu; vazio, o menu mostra o e-mail
export function NomeUsuario({ nome, salvar }: Props) {
  const [valor, setValor] = useState(nome)
  const [erro, setErro] = useState<string | null>(null)
  const [salvo, setSalvo] = useState(false)
  const [pendente, startTransition] = useTransition()
  const mudou = valor.replace(/\s+/g, ' ').trim() !== nome

  function enviar(e: React.FormEvent) {
    e.preventDefault()
    setErro(null)
    setSalvo(false)
    startTransition(async () => {
      const r = await salvar(valor)
      if (r?.erro) setErro(r.erro)
      else setSalvo(true)
    })
  }

  return (
    <form onSubmit={enviar}>
      <label htmlFor="perfil-nome" className="legenda">
        Nome
      </label>
      <div className="flex flex-wrap gap-2">
        <input
          id="perfil-nome"
          value={valor}
          onChange={(e) => {
            setValor(e.target.value)
            setSalvo(false)
          }}
          maxLength={80}
          autoComplete="name"
          placeholder="Como aparece no menu"
          className="campo min-w-0 flex-1 basis-56"
        />
        <button type="submit" disabled={pendente || !mudou} className="btn btn-secundario">
          {pendente && <span className="girador" aria-hidden="true" />}
          Salvar nome
        </button>
      </div>
      <p className="ajuda mt-1.5">Sem nome, o menu mostra o e-mail.</p>
      {erro && (
        <p className="aviso aviso-erro mt-3" role="alert">
          {erro}
        </p>
      )}
      {salvo && !mudou && (
        <p className="aviso aviso-ok mt-3" role="status">
          Nome salvo.
        </p>
      )}
    </form>
  )
}
