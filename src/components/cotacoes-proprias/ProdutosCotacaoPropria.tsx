'use client'

import { useMemo, useState, useTransition } from 'react'
import Link from 'next/link'
import { Check, Pencil, Search, Trash2 } from 'lucide-react'
import { EditarProdutoCotacao, type EditarProduto } from './EditarProdutoCotacao'
import { QuantidadeEditavel } from './QuantidadeEditavel'
import { LeituraPreco } from '@/components/ui/LeituraPreco'
import { melhorDoFornecedor, resumirProduto, type OfertaProduto, type ResumoProduto } from '@/lib/ofertas-cotacao'
import type { Falha } from '@/lib/acoes'

export type ProdutoPedido = {
  id: string
  codigo: string
  ean: string | null
  nome: string
  teor: number | null
  quantidade: number
  unidade: string
  insumo_id: string
  insumo_nome: string
  // O insumo entrou no cadastro com esta importação
  novo_no_cadastro: boolean
  // Não veio no PDF: o comprador incluiu depois
  incluido_a_mao: boolean
  // Coluna OBSERVAÇÃO do relatório do ERP, como veio
  observacao: string | null
  // A observação marca URGENTE
  urgente: boolean
}

export type FornecedorDaCotacao = { id: string; nome: string }

type Remover = (itemId: string, cotacaoPropriaId: string) => Promise<Falha | void>

interface Props {
  cotacaoPropriaId: string
  produtos: ProdutoPedido[]
  ofertas: OfertaProduto[]
  // Escolhas do comprador no mapa da cotação, por insumo: itens de orçamento escolhidos
  // (mais de um quando a compra é dividida entre fornecedores)
  escolhasMapa?: Record<string, string[]>
  fornecedores: FornecedorDaCotacao[]
  // Botão de incluir produto, no topo do painel
  incluir?: React.ReactNode
  // Tira da cotação um produto incluído à mão; ausente quando ela não muda mais
  remover?: Remover
  // Corrige um produto do pedido; ausente quando a cotação não muda mais
  editar?: EditarProduto
  // Muda só a quantidade pedida; ausente quando a cotação não muda mais
  alterarQuantidade?: (itemId: string, cotacaoPropriaId: string, quantidade: number, unidade: string) => Promise<Falha | void>
  // A unidade da farmácia da cotação (o código do produto é o desta unidade)
  unidadeCotacao?: string | null
}

type Situacao = 'todos' | 'com' | 'sem' | 'urgentes'

const TODOS = 'todos'
const quantidadeBR = (q: number) => q.toLocaleString('pt-BR', { maximumFractionDigits: 4 })
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const data = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')

function RemoverIncluido({ p, cotacaoPropriaId, remover }: { p: ProdutoPedido; cotacaoPropriaId: string; remover: Remover }) {
  const [pending, startTransition] = useTransition()
  return (
    <button
      type="button"
      onClick={() => {
        if (!confirm(`Tirar ${p.codigo} - ${p.nome} da cotação?`)) return
        startTransition(async () => {
          const r = await remover(p.id, cotacaoPropriaId)
          if (r?.erro) alert(r.erro)
        })
      }}
      disabled={pending}
      className="btn btn-fantasma btn-icone btn-sm ml-1 h-6 w-6 align-middle"
      title="Tirar da cotação"
      aria-label={`Tirar ${p.nome} da cotação`}
    >
      {pending ? <span className="girador" aria-hidden="true" /> : <Trash2 size={13} />}
    </button>
  )
}

// O nome quebra em mais de uma linha se precisar; código e teor ficam embaixo,
// em vez de ocupar colunas próprias (a tabela cabe sem rolar para o lado)
function NomeProduto({
  p,
  remocao,
  edicao,
  extra,
}: {
  p: ProdutoPedido
  remocao?: React.ReactNode
  edicao?: React.ReactNode
  extra?: React.ReactNode
}) {
  return (
    <div className="min-w-[200px]">
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
        <Link href={`/insumos/${p.insumo_id}`} className="hover:underline">
          {p.nome}
        </Link>
        {p.novo_no_cadastro && (
          <span className="selo h-5 px-1.5 text-[11px]" title="Entrou no cadastro de insumos com esta cotação">
            novo no cadastro
          </span>
        )}
        {p.urgente ? (
          <span className="selo selo-alerta h-5 px-1.5 text-[11px]" title={`Observação no ERP: ${p.observacao}`}>
            urgente
          </span>
        ) : (
          p.observacao && (
            <span className="selo h-5 px-1.5 text-[11px]" title="Observação no ERP">
              {p.observacao}
            </span>
          )
        )}
        {p.incluido_a_mao && (
          <span className="selo h-5 px-1.5 text-[11px]" title="Não veio no PDF da cotação: foi incluído depois">
            incluído à mão
          </span>
        )}
        {extra}
      </div>
      {/* Os botões ficam na linha do código: num nome longo não sobram sozinhos numa linha */}
      <div className="flex items-center gap-0.5 text-[11.5px] text-ardosia">
        <span className="leitura">
          {p.codigo}
          {p.teor != null && ` · teor ${quantidadeBR(p.teor)}%`}
        </span>
        {edicao}
        {remocao}
      </div>
    </div>
  )
}

export function ProdutosCotacaoPropria({
  cotacaoPropriaId,
  produtos,
  ofertas,
  escolhasMapa = {},
  fornecedores,
  incluir,
  remover,
  editar,
  alterarQuantidade,
  unidadeCotacao = null,
}: Props) {
  const [editando, setEditando] = useState<ProdutoPedido | null>(null)
  const [fornecedor, setFornecedor] = useState<string>(TODOS)
  const [situacao, setSituacao] = useState<Situacao>('todos')
  const [busca, setBusca] = useState('')

  const resumos = useMemo(() => {
    const porPedido = new Map<string, OfertaProduto[]>()
    for (const o of ofertas) porPedido.set(o.pedidoId, [...(porPedido.get(o.pedidoId) ?? []), o])
    return new Map<string, ResumoProduto>(produtos.map((p) => [p.id, resumirProduto(p, porPedido.get(p.id) ?? [])]))
  }, [produtos, ofertas])

  const termo = busca.trim().toLowerCase()
  const casaBusca = (p: ProdutoPedido) =>
    !termo || p.nome.toLowerCase().includes(termo) || p.codigo.includes(termo) || (p.ean ?? '').includes(termo)

  const comCotacao = produtos.filter((p) => resumos.get(p.id)!.qf > 0).length
  const todosOsFornecedores = fornecedor === TODOS

  // "Todos": o pedido inteiro, com QF e o menor preço de cada produto
  const urgentes = produtos.filter((p) => p.urgente).length
  const linhasTodos = produtos.filter((p) => {
    const qf = resumos.get(p.id)!.qf
    const naSituacao =
      situacao === 'todos' || (situacao === 'urgentes' ? p.urgente : situacao === 'com' ? qf > 0 : qf === 0)
    return casaBusca(p) && naSituacao
  })
  const valorPeloMenor = produtos.reduce((s, p) => s + (resumos.get(p.id)!.menor?.valorPedido ?? 0), 0)

  // Um fornecedor: o que ele cotou, com a melhor embalagem dele para cada produto
  const linhasFornecedor = todosOsFornecedores
    ? []
    : produtos.flatMap((p) => {
        const resumo = resumos.get(p.id)!
        const melhor = melhorDoFornecedor(resumo, fornecedor)
        if (!melhor || !casaBusca(p)) return []
        return [
          {
            p,
            melhor,
            outras: resumo.ofertas.filter((o) => o.fornecedorId === fornecedor).length - 1,
            menorPreco: resumo.fornecedoresMenor.has(fornecedor),
          },
        ]
      })
  const cotadosPeloFornecedor = todosOsFornecedores
    ? 0
    : produtos.filter((p) => resumos.get(p.id)!.ofertas.some((o) => o.fornecedorId === fornecedor)).length
  const valorFornecedor = linhasFornecedor.reduce((s, l) => s + (l.melhor.valorPedido ?? 0), 0)
  const menorEmQuantos = linhasFornecedor.filter((l) => l.menorPreco).length

  // Cor da linha inteira: amarelo escolhido no mapa; vermelho urgente ainda
  // sem escolha (escolhido, fica amarelo e o selo "urgente" continua); cinza
  // com orçamento e ainda sem escolha; branco sem nenhum orçamento
  const corTodos = (p: ProdutoPedido, qf: number) =>
    escolhasMapa[p.insumo_id]?.length
      ? 'linha-no-mapa'
      : p.urgente
        ? 'linha-urgente'
        : qf > 0
          ? 'linha-com-oferta'
          : 'text-ardosia'
  // Na visão de um fornecedor, amarelo só se a escolha do mapa é com ele
  const corFornecedor = (p: ProdutoPedido) => {
    const escolhidos = escolhasMapa[p.insumo_id] ?? []
    const comEle = resumos.get(p.id)!.ofertas.some((o) => escolhidos.includes(o.itemId) && o.fornecedorId === fornecedor)
    return comEle ? 'linha-no-mapa' : p.urgente && !escolhidos.length ? 'linha-urgente' : 'linha-com-oferta'
  }
  const amostra = (cor: string) => (
    <span className={`inline-block h-3 w-3 shrink-0 rounded-[3px] border border-linha ${cor}`} aria-hidden="true" />
  )

  const vazio = (texto: string) => <p className="px-5 py-8 text-center text-[13.5px] text-ardosia">{texto}</p>

  return (
    <section className="painel">
      {editando && editar && (
        <EditarProdutoCotacao
          cotacaoPropriaId={cotacaoPropriaId}
          unidadeCotacao={unidadeCotacao}
          produto={editando}
          editar={editar}
          onFechar={() => setEditando(null)}
        />
      )}
      <div className="painel-topo flex-wrap gap-y-3">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="cp-fornecedor" className="legenda mb-1">
              Fornecedores da cotação
            </label>
            <select
              id="cp-fornecedor"
              value={fornecedor}
              onChange={(e) => setFornecedor(e.target.value)}
              className="campo campo-sm w-80 max-w-full"
            >
              <option value={TODOS}>Todos os fornecedores</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </select>
          </div>
          {todosOsFornecedores && (
            <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Situação dos produtos">
              {(
                [
                  ['todos', 'Todos', produtos.length],
                  ['com', 'Com cotação', comCotacao],
                  ['sem', 'Sem cotação', produtos.length - comCotacao],
                  ['urgentes', 'Urgentes', urgentes],
                ] as const
              )
                .filter(([id, , n]) => id !== 'urgentes' || n > 0)
                .map(([id, label, n]) => (
                <button
                  key={id}
                  role="tab"
                  aria-selected={situacao === id}
                  onClick={() => setSituacao(id)}
                  className={`btn btn-sm ${situacao === id ? 'btn-secundario' : 'btn-fantasma'}`}
                >
                  {label} <span className="leitura text-ardosia">{n}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-none">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ardosia-2" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Filtrar por nome, código ou EAN"
              aria-label="Filtrar produtos"
              className="campo campo-sm pl-8"
            />
          </div>
          {incluir}
        </div>
      </div>

      <div className="space-y-1 border-b border-linha-2 px-5 py-2 text-[12px] text-ardosia">
        <p>
          <span className="leitura font-medium text-grafite">QF</span> fornecedores que cotaram o produto ·{' '}
          <span className="leitura font-medium text-grafite">ME</span> menor preço por g/mL entre os orçamentos · valores
          calculados pela quantidade pedida
        </p>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            {amostra('bg-marca-veu')}
            {todosOsFornecedores ? 'escolhido no mapa' : 'escolhido no mapa com este fornecedor'}
          </span>
          {urgentes > 0 && (
            <span className="inline-flex items-center gap-1.5">
              {amostra('bg-oxido-veu')}
              urgente, ainda sem escolha no mapa
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            {amostra('bg-nevoa')}
            {todosOsFornecedores ? 'com orçamento, sem escolha no mapa' : 'não escolhido com ele'}
          </span>
          {todosOsFornecedores && (
            <span className="inline-flex items-center gap-1.5">
              {amostra('bg-papel')}
              sem orçamento
            </span>
          )}
        </p>
      </div>

      {todosOsFornecedores ? (
        linhasTodos.length === 0 ? (
          vazio(termo ? `Nenhum produto corresponde a “${busca.trim()}”.` : 'Nenhum produto nesta situação.')
        ) : (
          <div className="overflow-x-auto">
            <table className="tabela tabela-compacta">
              <thead>
                <tr>
                  <th className="num" title="Quantos fornecedores cotaram o produto">
                    QF
                  </th>
                  <th>Produto</th>
                  <th className="num">Pedido</th>
                  <th className="num" title="Menor preço por unidade base entre os orçamentos (ME) e de quem é">
                    Menor preço
                  </th>
                  <th className="num">Valor do pedido</th>
                </tr>
              </thead>
              <tbody>
                {linhasTodos.map((p) => {
                  const r = resumos.get(p.id)!
                  const nomesMenor = [...new Set(r.ofertas.filter((o) => r.fornecedoresMenor.has(o.fornecedorId)).map((o) => o.fornecedor))]
                  return (
                    <tr key={p.id} className={corTodos(p, r.qf)}>
                      <td className={`num leitura ${r.qf === 0 ? 'text-ardosia-2' : 'font-medium'}`}>{r.qf}</td>
                      <td>
                        <NomeProduto
                          p={p}
                          edicao={
                            editar ? (
                              <button
                                type="button"
                                onClick={() => setEditando(p)}
                                className="btn btn-fantasma btn-icone btn-sm ml-1 h-6 w-6 align-middle opacity-50 hover:opacity-100 focus-visible:opacity-100"
                                title="Editar o produto"
                                aria-label={`Editar ${p.nome}`}
                              >
                                <Pencil size={13} />
                              </button>
                            ) : undefined
                          }
                          remocao={
                            p.incluido_a_mao && remover && r.qf === 0 ? (
                              <RemoverIncluido p={p} cotacaoPropriaId={cotacaoPropriaId} remover={remover} />
                            ) : undefined
                          }
                        />
                      </td>
                      <td className="num whitespace-nowrap">
                        <QuantidadeEditavel
                          quantidade={p.quantidade}
                          unidade={p.unidade}
                          rotulo={p.nome}
                          gravar={alterarQuantidade ? (q, u) => alterarQuantidade(p.id, cotacaoPropriaId, q, u) : undefined}
                        />
                      </td>
                      <td className="num">
                        {r.menor ? (
                          <>
                            <LeituraPreco valor={r.menor.precoBase} base={r.menor.base} />
                            <div className="ml-auto max-w-[220px] truncate text-[11.5px] text-ardosia" title={nomesMenor.join(', ')}>
                              {nomesMenor.join(', ')}
                            </div>
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="num leitura whitespace-nowrap">{r.menor?.valorPedido != null ? moeda(r.menor.valorPedido) : '—'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      ) : linhasFornecedor.length === 0 ? (
        vazio(termo ? `Nenhum produto cotado por este fornecedor corresponde a “${busca.trim()}”.` : 'Este fornecedor não cotou nenhum produto do pedido.')
      ) : (
        <div className="overflow-x-auto">
          <table className="tabela tabela-compacta">
            <thead>
              <tr>
                <th>Produto</th>
                <th className="num">Pedido</th>
                <th className="num" title="Preço da embalagem cotada, o tamanho dela e a validade">
                  Oferta
                </th>
                <th className="num" title="Preço por unidade base; o ✓ marca o menor preço entre os orçamentos (ME)">
                  Por unidade base
                </th>
                <th className="num">Valor do pedido</th>
              </tr>
            </thead>
            <tbody>
              {linhasFornecedor.map(({ p, melhor, outras, menorPreco }) => (
                <tr key={p.id} className={corFornecedor(p)}>
                  <td>
                    <NomeProduto
                      p={p}
                      extra={
                        melhor.aConferir && (
                          <Link
                            href={`/cotacoes-proprias/${cotacaoPropriaId}/orcamentos/${melhor.orcamentoId}`}
                            className="selo h-5 px-1.5 text-[11px] hover:underline"
                            title="Vínculo sugerido pela leitura, ainda não conferido"
                          >
                            a conferir
                          </Link>
                        )
                      }
                    />
                  </td>
                  <td className="num whitespace-nowrap">
                    <QuantidadeEditavel
                      quantidade={p.quantidade}
                      unidade={p.unidade}
                      rotulo={p.nome}
                      gravar={alterarQuantidade ? (q, u) => alterarQuantidade(p.id, cotacaoPropriaId, q, u) : undefined}
                    />
                  </td>
                  <td className="num whitespace-nowrap">
                    <span className="leitura">{moeda(melhor.precoEmbalagem)}</span>
                    <div className="text-[11.5px] text-ardosia">
                      {melhor.embalagens && melhor.embalagens !== 1 ? `${quantidadeBR(melhor.embalagens)}× ` : ''}
                      {melhor.embalagem != null ? `${quantidadeBR(melhor.embalagem)} ` : ''}
                      {melhor.unidade ?? ''}
                      {melhor.validade && ` · val. ${data(melhor.validade)}`}
                      {melhor.ipi ? ` · c/ IPI ${melhor.ipi.toLocaleString('pt-BR')}%` : ''}
                    </div>
                    {outras > 0 && <div className="text-[11px] text-ardosia-2">+{outras} embalagem(ns)</div>}
                  </td>
                  <td className="num whitespace-nowrap">
                    <span className="inline-flex items-center gap-1">
                      {menorPreco && <Check size={14} className="text-salvia" aria-label="Menor preço entre os orçamentos" />}
                      <LeituraPreco valor={melhor.precoBase} base={melhor.base} />
                    </span>
                    {!melhor.comparavel && <div className="text-[11px] text-oxido">unidade diferente do pedido</div>}
                  </td>
                  <td className="num leitura whitespace-nowrap">{melhor.valorPedido != null ? moeda(melhor.valorPedido) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-linha-2 px-5 py-3 text-[12.5px] text-ardosia">
        {todosOsFornecedores ? (
          <>
            <span>
              Com cotação: <span className="leitura text-grafite">{comCotacao}</span> de {produtos.length}
            </span>
            <span>
              Valor pelo menor preço: <span className="leitura font-medium text-grafite">{moeda(valorPeloMenor)}</span>
            </span>
          </>
        ) : (
          <>
            <span>
              Cotou <span className="leitura text-grafite">{cotadosPeloFornecedor}</span> de {produtos.length}
            </span>
            <span>
              Menor preço em <span className="leitura text-grafite">{menorEmQuantos}</span>
            </span>
            <span>
              Valor do pedido com este fornecedor:{' '}
              <span className="leitura font-medium text-grafite">{moeda(valorFornecedor)}</span>
            </span>
          </>
        )}
      </div>
    </section>
  )
}
