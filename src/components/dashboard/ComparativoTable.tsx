'use client'

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Search, Package } from 'lucide-react'
import { LeituraPreco } from '@/components/ui/LeituraPreco'
import { Vazio } from '@/components/ui/Vazio'

export type ComparativoRow = {
  insumo_id: string
  insumo_nome: string
  melhor_fornecedor: string
  melhor_cotacao_id: string
  // Preços na unidade base (R$/g, R$/mL, R$/un) indicada em `unidade`
  melhor_preco: number
  segundo_preco: number | null
  diferenca_pct: number | null
  prazo_entrega: number | null
  validade: string | null
  unidade: string | null
}

export function ComparativoTable({ rows }: { rows: ComparativoRow[] }) {
  const [search, setSearch] = useState('')

  const termo = search.trim().toLowerCase()
  const filtered = termo
    ? rows.filter(
        (r) =>
          r.insumo_nome.toLowerCase().includes(termo) ||
          r.melhor_fornecedor.toLowerCase().includes(termo),
      )
    : rows

  return (
    <section className="painel">
      <div className="painel-topo">
        <div>
          <h2 className="painel-titulo">Menor preço por insumo</h2>
          <p className="text-[12.5px] text-ardosia">
            {rows.length.toLocaleString('pt-BR')} insumo(s) com cotação vigente, preço na unidade base
          </p>
        </div>
        <div className="relative w-full sm:w-72">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ardosia-2" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filtrar por insumo ou fornecedor"
            aria-label="Filtrar insumos"
            className="campo campo-sm pl-8"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <Vazio
          embutido
          icone={Package}
          titulo={rows.length === 0 ? 'Nenhuma cotação vigente' : 'Nada encontrado'}
          texto={
            rows.length === 0
              ? 'Importe uma cotação própria e adicione os orçamentos dos fornecedores para ver a comparação aqui.'
              : `Nenhum insumo ou fornecedor corresponde a “${search.trim()}”.`
          }
          acao={
            rows.length === 0 && (
              <Link href="/cotacoes-proprias/nova" className="btn btn-secundario btn-sm">
                Importar cotação
              </Link>
            )
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="tabela">
            <thead>
              <tr>
                <th>Insumo</th>
                <th title="Fornecedor com o menor preço por unidade base; o prazo de entrega e a validade do lote vêm embaixo">
                  Menor preço
                </th>
                <th className="num">Preço</th>
                <th className="num" title="Menor preço de outro fornecedor, e quanto ele custa a mais">
                  2º menor
                </th>
                <th className="w-10">
                  <span className="sr-only">Abrir cotação</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((row) => {
                // Entrega e validade em letra menor, sob o fornecedor
                const detalhes = [
                  row.prazo_entrega != null ? `entrega ${row.prazo_entrega} d` : '',
                  row.validade ? `val. ${new Date(row.validade + 'T12:00:00').toLocaleDateString('pt-BR')}` : '',
                ].filter(Boolean)
                return (
                  <tr key={row.insumo_id} className="align-top">
                    <td className="min-w-[180px] font-medium">{row.insumo_nome}</td>
                    <td className="min-w-[200px]">
                      <span className="flex gap-2">
                        <span className="mt-[3px] h-3.5 w-[3px] shrink-0 rounded-full bg-grafite/60" aria-hidden="true" />
                        <span className="min-w-0">
                          {row.melhor_fornecedor}
                          {detalhes.length > 0 && (
                            <span className="block text-[11.5px] text-ardosia">{detalhes.join(' · ')}</span>
                          )}
                        </span>
                      </span>
                    </td>
                    <td className="num whitespace-nowrap">
                      <LeituraPreco valor={row.melhor_preco} base={row.unidade} className="font-medium" />
                    </td>
                    <td className="num whitespace-nowrap text-ardosia">
                      {row.segundo_preco != null ? (
                        <>
                          <LeituraPreco valor={row.segundo_preco} base={row.unidade} />
                          {row.diferenca_pct != null && (
                            <span className="leitura block text-[11.5px]">
                              +{row.diferenca_pct.toFixed(1).replace('.', ',')}%
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="text-ardosia-2">único</span>
                      )}
                    </td>
                    <td>
                      <Link
                        href={`/cotacoes/${row.melhor_cotacao_id}`}
                        className="btn btn-fantasma btn-icone btn-sm"
                        aria-label={`Abrir o orçamento de ${row.melhor_fornecedor}`}
                        title="Abrir orçamento"
                      >
                        <ArrowUpRight size={15} />
                      </Link>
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
