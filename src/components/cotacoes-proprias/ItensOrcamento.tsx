'use client'

import { useState, useTransition } from 'react'
import { Check, Pencil, Search, Trash2 } from 'lucide-react'
import { precoPorUnidadeBase } from '@/lib/unidades'
import { comIpi } from '@/lib/comparacao'
import { LeituraPreco } from '@/components/ui/LeituraPreco'
import type {
  alterarVinculoOrcamento,
  confirmarSugestoes,
  negociarPrecoOrcamento,
  removerItemOrcamento,
} from '@/app/(dashboard)/cotacoes-proprias/orcamentos-actions'
import { PrecoNegociavel } from '@/components/ui/PrecoNegociavel'
import { QuantidadePedida, SeletorProdutoPedido, type ProdutoPedidoOpcao } from './SeletorProdutoPedido'

export type ItemOrcamento = {
  id: string
  descricao: string
  preco_unitario: number
  // Combinado com o fornecedor no mapa; vale no lugar do preço do orçamento
  preco_negociado: number | null
  quantidade_minima: number | null
  quantidade: number | null
  unidade: string | null
  validade: string | null
  pais_origem: string | null
  ipi: number | null
  pedido: ProdutoPedidoOpcao | null
  origem: 'ia' | 'sinonimo' | 'comprador' | null
  obs: string | null
  // Não veio na leitura: o comprador incluiu depois
  manual: boolean
}

interface Props {
  itens: ItemOrcamento[]
  pedidos: ProdutoPedidoOpcao[]
  orcamentoId: string
  cotacaoPropriaId: string
  alterar: typeof alterarVinculoOrcamento
  confirmar: typeof confirmarSugestoes
  // Exclui um item do orçamento; ausente com o mapa aprovado
  remover?: typeof removerItemOrcamento
  // Grava o preço negociado com o fornecedor; ausente com o mapa aprovado
  negociar?: typeof negociarPrecoOrcamento
  // Botão de incluir item, no topo da lista
  incluir?: React.ReactNode
}

type Filtro = 'todos' | 'conferir' | 'fora'

const data = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')
const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export function ItensOrcamento({
  itens,
  pedidos,
  orcamentoId,
  cotacaoPropriaId,
  alterar,
  confirmar,
  remover,
  negociar,
  incluir,
}: Props) {
  const [filtro, setFiltro] = useState<Filtro>(() => (itens.some((i) => i.origem === 'ia') ? 'conferir' : 'todos'))
  const [busca, setBusca] = useState('')
  const [editando, setEditando] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)
  const [pendente, startTransition] = useTransition()

  const aConferir = itens.filter((i) => i.origem === 'ia')
  const fora = itens.filter((i) => !i.pedido)
  const termo = busca.trim().toLowerCase()
  const visiveis = (filtro === 'conferir' ? aConferir : filtro === 'fora' ? fora : itens).filter(
    (i) => !termo || i.descricao.toLowerCase().includes(termo) || (i.pedido?.nome.toLowerCase().includes(termo) ?? false),
  )

  function escolher(itemId: string, pedidoId: string | null) {
    setErro(null)
    startTransition(async () => {
      const r = await alterar(itemId, pedidoId, orcamentoId, cotacaoPropriaId)
      if (r?.erro) setErro(r.erro)
      else setEditando(null)
    })
  }

  function tirar(i: ItemOrcamento) {
    if (!remover) return
    if (!confirm(`Excluir do orçamento o item "${i.descricao}"? Ele sai também do mapa e das comparações.`)) return
    setErro(null)
    startTransition(async () => {
      const r = await remover(i.id, orcamentoId, cotacaoPropriaId)
      if (r?.erro) setErro(r.erro)
    })
  }

  function confirmarTodas() {
    setErro(null)
    startTransition(async () => {
      const r = await confirmar(orcamentoId, cotacaoPropriaId)
      if ('erro' in r) setErro(r.erro)
    })
  }

  const abas: { id: Filtro; label: string; n: number }[] = [
    { id: 'conferir', label: 'A conferir', n: aConferir.length },
    { id: 'fora', label: 'Fora da cotação', n: fora.length },
    { id: 'todos', label: 'Todos', n: itens.length },
  ]

  return (
    <section className="painel">
      <div className="painel-topo flex-wrap gap-y-3">
        <div className="flex flex-wrap items-center gap-1" role="tablist">
          {abas.map((a) => (
            <button
              key={a.id}
              role="tab"
              aria-selected={filtro === a.id}
              onClick={() => setFiltro(a.id)}
              className={`btn btn-sm ${filtro === a.id ? 'btn-secundario' : 'btn-fantasma'}`}
            >
              {a.label} <span className="leitura text-ardosia">{a.n}</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-60">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ardosia-2" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Filtrar itens"
              aria-label="Filtrar itens do orçamento"
              className="campo campo-sm pl-8"
            />
          </div>
          {aConferir.length > 0 && (
            <button onClick={confirmarTodas} disabled={pendente} className="btn btn-primario btn-sm">
              {pendente ? <span className="girador" aria-hidden="true" /> : <Check size={14} />}
              Confirmar as {aConferir.length} sugestões
            </button>
          )}
          {incluir}
        </div>
      </div>

      {filtro === 'conferir' && aConferir.length > 0 && (
        <p className="border-b border-linha-2 px-5 py-2.5 text-[12.5px] text-ardosia">
          Vínculos sugeridos pela leitura. Corrija o que estiver errado pelo lápis e confirme o resto de uma vez: cada
          descrição confirmada vira sinônimo do insumo e na próxima vez já entra certa.
        </p>
      )}
      {erro && (
        <p className="aviso aviso-erro mx-5 mt-3" role="alert">
          {erro}
        </p>
      )}

      {visiveis.length === 0 ? (
        <p className="px-5 py-8 text-center text-[13.5px] text-ardosia">
          {filtro === 'conferir' && !termo ? 'Nenhum vínculo para conferir.' : 'Nenhum item aqui.'}
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="tabela tabela-compacta">
            <thead>
              <tr>
                <th title="Descrição como está no orçamento, com a embalagem, a validade, a origem e o IPI embaixo">Item do fornecedor</th>
                <th>Produto pedido</th>
                <th className="num">Preço</th>
                <th className="num">Por unidade base</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.map((i) => {
                // O IPI do orçamento entra no preço final, como no mapa
                const precoFinal = comIpi(i.preco_negociado ?? i.preco_unitario, i.ipi)
                const base = precoPorUnidadeBase(precoFinal, i.quantidade_minima, i.unidade)
                const emEdicao = editando === i.id
                // Embalagem, validade, origem e IPI numa linha só, embaixo da descrição
                const detalhes = [
                  [
                    i.quantidade && i.quantidade !== 1 ? `${i.quantidade.toLocaleString('pt-BR')}×` : '',
                    i.quantidade_minima != null ? i.quantidade_minima.toLocaleString('pt-BR') : '',
                    i.unidade ?? '',
                  ]
                    .filter(Boolean)
                    .join(" "),
                  i.validade && `val. ${data(i.validade)}`,
                  i.pais_origem,
                  i.ipi ? `IPI ${i.ipi}%` : '',
                ].filter(Boolean)
                return (
                  <tr key={i.id} className="group/linha align-top">
                    <td className="min-w-[220px]">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span>{i.descricao}</span>
                        {i.manual && (
                          <span className="selo h-5 shrink-0 px-1.5 text-[11px]" title="Não veio na leitura: foi incluído depois">
                            incluído à mão
                          </span>
                        )}
                      </div>
                      {detalhes.length > 0 && <div className="text-[11.5px] text-ardosia">{detalhes.join(' · ')}</div>}
                      {i.obs && <div className={`text-[11.5px] ${i.pedido ? 'text-oxido' : 'text-ardosia'}`}>{i.obs}</div>}
                    </td>
                    <td className="min-w-[220px]">
                      {emEdicao ? (
                        <SeletorProdutoPedido
                          pedidos={pedidos}
                          pendente={pendente}
                          onEscolher={(p) => escolher(i.id, p?.id ?? null)}
                          onCancelar={() => setEditando(null)}
                        />
                      ) : (
                        <div>
                          {i.pedido ? (
                            <span title={`${i.pedido.codigo} · ${i.pedido.nome}`}>{i.pedido.nome}</span>
                          ) : (
                            <span className="text-ardosia-2">fora da cotação</span>
                          )}
                          {/* Selos e lápis juntos na linha de baixo: o lápis não sobra sozinho */}
                          <div className="mt-0.5 flex flex-wrap items-center gap-1">
                            {i.pedido && <QuantidadePedida produto={i.pedido} />}
                            {i.origem === 'ia' && <span className="selo h-5 shrink-0 px-1.5 text-[11px]">a conferir</span>}
                            <button
                              onClick={() => setEditando(i.id)}
                              className="btn btn-fantasma btn-icone btn-sm h-6 w-6 shrink-0 opacity-40 group-hover/linha:opacity-100 focus-visible:opacity-100"
                              title="Trocar o produto pedido"
                              aria-label={`Trocar o produto pedido de ${i.descricao}`}
                            >
                              <Pencil size={13} />
                            </button>
                            {remover && (
                              <button
                                onClick={() => tirar(i)}
                                disabled={pendente}
                                className="btn btn-fantasma btn-icone btn-sm h-6 w-6 shrink-0 opacity-40 hover:text-oxido group-hover/linha:opacity-100 focus-visible:opacity-100"
                                title="Excluir do orçamento"
                                aria-label={`Excluir ${i.descricao} do orçamento`}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      )}
                    </td>
                    <td className="num whitespace-nowrap">
                      <PrecoNegociavel
                        precoOrcamento={i.preco_unitario}
                        precoNegociado={i.preco_negociado}
                        rotulo={i.descricao}
                        gravar={negociar ? (preco) => negociar(i.id, orcamentoId, cotacaoPropriaId, preco) : undefined}
                      />
                      {i.ipi ? (
                        <div className="text-[11.5px] text-ardosia" title="Preço com o IPI: é ele que vale no mapa e no valor do pedido">
                          c/ IPI: <span className="leitura">{moeda(precoFinal)}</span>
                        </div>
                      ) : null}
                    </td>
                    <td className="num whitespace-nowrap">
                      <LeituraPreco valor={base.valor} base={base.base} />
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
