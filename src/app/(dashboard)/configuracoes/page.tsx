import { Cabecalho } from '@/components/ui/Cabecalho'
import { UnidadesLogins } from '@/components/layout/UnidadesLogins'
import { NomeUsuario } from '@/components/configuracoes/NomeUsuario'
import { TrocarSenha } from '@/components/configuracoes/TrocarSenha'
import { createClient } from '@/lib/supabase/server'
import { UNIDADES_FARMACIA } from '@/lib/unidades-farmacia'
import { definirUnidadeUsuario, salvarNome, trocarSenha } from './actions'

type Metadados = { full_name?: unknown; name?: unknown }

export default async function ConfiguracoesPage() {
  const supabase = await createClient()
  const { data } = await supabase.auth.getClaims()
  const claims = data?.claims
  const metadados = (claims?.user_metadata ?? {}) as Metadados
  const nome = [metadados.full_name, metadados.name].find(
    (v): v is string => typeof v === 'string' && v.trim().length > 0,
  )

  const { data: eu } = await supabase
    .from('usuarios_unidade')
    .select('unidade, admin')
    .eq('user_id', claims?.sub ?? '')
    .maybeSingle()
  const admin = eu?.admin ?? false
  const unidade = UNIDADES_FARMACIA.find((u) => u.id === eu?.unidade)

  // A lista de logins só existe para administrador (o banco também só a entrega a ele)
  const { data: logins } = admin
    ? await supabase.from('usuarios_unidade').select('user_id, email, unidade, admin').order('email')
    : { data: null }

  return (
    <div className="pagina">
      <Cabecalho grupo="Sistema" titulo="Configurações" />

      <div className="grid max-w-3xl gap-5">
        <section className="painel">
          <div className="painel-topo">
            <h2 className="painel-titulo">Seu perfil</h2>
            {admin && <span className="selo">administrador</span>}
          </div>
          <dl className="grid gap-x-6 gap-y-4 border-b border-linha-2 px-5 py-4 sm:grid-cols-2">
            <div className="min-w-0">
              <dt className="legenda">E-mail</dt>
              <dd className="truncate text-[13.5px]" title={claims?.email}>
                {claims?.email ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="legenda">Unidade</dt>
              <dd className="text-[13.5px]">
                {unidade ? `${unidade.nome} (${unidade.loja})` : 'Sem unidade (vê os códigos das duas)'}
              </dd>
              <dd className="ajuda mt-0.5">
                {admin ? 'Defina na lista de logins abaixo.' : 'Definida por um administrador.'}
              </dd>
            </div>
          </dl>
          <div className="px-5 py-4">
            <NomeUsuario nome={nome?.trim() ?? ''} salvar={salvarNome} />
          </div>
        </section>

        <section className="painel">
          <div className="painel-topo">
            <h2 className="painel-titulo">Senha</h2>
          </div>
          <div className="px-5 py-4">
            <TrocarSenha trocar={trocarSenha} />
          </div>
        </section>

        {admin && (
          <section className="painel">
            <div className="painel-topo">
              <div>
                <h2 className="painel-titulo">Unidade de cada login</h2>
                <p className="text-[12.5px] text-ardosia">
                  Cada login vê e edita o código de produto da sua unidade (Goiânia ou Rio Verde). Login novo entra sem
                  unidade e vê os dois até ela ser definida aqui. Só administradores veem esta lista.
                </p>
              </div>
            </div>
            <UnidadesLogins logins={logins ?? []} definir={definirUnidadeUsuario} />
          </section>
        )}
      </div>
    </div>
  )
}
