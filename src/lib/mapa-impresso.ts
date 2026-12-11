import type { CandidatoItem, GrupoInsumo } from './comparacao'
import { quantidadeEmBase } from './unidades'

// Monta o mapa impresso no formato do relatório do ERP ([461] MAPA DE
// COTAÇÃO): cada produto pedido numa linha e, embaixo, todos os fornecedores
// da cotação com o preço por unidade base de cada um (vazio se não cotou) e
// a marca no fornecedor escolhido para comprar.

export type PedidoMapa = {
  codigo: string | null
  nome: string
  quantidade: number | null
  unidade: string | null
  insumo_id: string
}

export type EscolhaImpressa = {
  cotacao_item_id: string
  quantidade: number | null
  quantidade_unidade: string | null
}

export type PrecoImpresso = {
  valor: number
  base: string | null
  // Outra grandeza que a do produto (ex.: "un" num produto em gramas)
  comparavel: boolean
  escolhido: boolean
}

export type LinhaImpressa = {
  codigo: string | null
  nome: string
  quantidade: number | null
  unidade: string | null
  // Quanto o comprador decidiu comprar, quando é diferente do pedido
  compra: { quantidade: number; unidade: string | null } | null
  precos: Record<string, PrecoImpresso>
}

export type MapaImpresso = { fornecedores: string[]; linhas: LinhaImpressa[] }

const porNome = (a: string, b: string) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })

// A oferta de cada fornecedor num produto: a escolhida, se for dele; senão a
// de menor preço comparável (ou a de menor preço, se nenhuma for comparável)
function substitui(c: CandidatoItem, atual: CandidatoItem, escolhidos: Set<string>): boolean {
  if (escolhidos.has(atual.cotacao_item_id)) return false
  if (escolhidos.has(c.cotacao_item_id)) return true
  if (c.preco_comparavel !== atual.preco_comparavel) return c.preco_comparavel
  return c.preco_base < atual.preco_base
}

// A compra pode ser dividida: mais de um fornecedor marcado no mesmo produto
function precosDoGrupo(grupo: GrupoInsumo | undefined, escolhidos: Set<string>): Record<string, PrecoImpresso> {
  const porFornecedor = new Map<string, CandidatoItem>()
  for (const c of grupo?.candidatos ?? []) {
    const atual = porFornecedor.get(c.fornecedor_nome)
    if (!atual || substitui(c, atual, escolhidos)) porFornecedor.set(c.fornecedor_nome, c)
  }
  return Object.fromEntries(
    [...porFornecedor].map(([nome, c]) => [
      nome,
      { valor: c.preco_base, base: c.unidade_base, comparavel: c.preco_comparavel, escolhido: escolhidos.has(c.cotacao_item_id) },
    ]),
  )
}

// Quanto o comprador decidiu comprar, quando difere do pedido. Com a compra
// dividida entre fornecedores, a soma (na base: g, mL, un) das quantidades
function compraDiferente(
  quantidade: number | null,
  unidade: string | null,
  escolhas: EscolhaImpressa[],
): LinhaImpressa['compra'] {
  const comQuantidade = escolhas.filter((e) => e.quantidade != null)
  if (!comQuantidade.length) return null
  const pedido = quantidade != null ? quantidadeEmBase(quantidade, unidade) : null
  if (comQuantidade.length === 1) {
    const e = comQuantidade[0]
    const compra = quantidadeEmBase(e.quantidade!, e.quantidade_unidade)
    if (pedido && pedido.base === compra.base && Math.abs(pedido.valor - compra.valor) < 1e-9) return null
    return { quantidade: e.quantidade!, unidade: e.quantidade_unidade }
  }
  const partes = comQuantidade.map((e) => quantidadeEmBase(e.quantidade!, e.quantidade_unidade))
  const base = partes[0].base
  // Grandezas diferentes não se somam: fica só o preço marcado
  if (partes.some((p) => p.base !== base)) return null
  const total = Math.round(partes.reduce((soma, p) => soma + p.valor, 0) * 10_000) / 10_000
  if (pedido && pedido.base === base && Math.abs(pedido.valor - total) < 1e-9) return null
  return { quantidade: total, unidade: base }
}

export function montarMapaImpresso({
  pedidos,
  grupos,
  escolhas,
  fornecedoresDosOrcamentos,
}: {
  pedidos: PedidoMapa[]
  grupos: GrupoInsumo[]
  // Escolhas de cada insumo (mais de uma quando a compra é dividida)
  escolhas: Map<string, EscolhaImpressa[]>
  fornecedoresDosOrcamentos: string[]
}): MapaImpresso {
  const grupoPorInsumo = new Map(grupos.map((g) => [g.insumo_id, g]))

  const linha = (p: PedidoMapa): LinhaImpressa => {
    const doInsumo = escolhas.get(p.insumo_id) ?? []
    return {
      codigo: p.codigo,
      nome: p.nome,
      quantidade: p.quantidade,
      unidade: p.unidade,
      compra: compraDiferente(p.quantidade, p.unidade, doInsumo),
      precos: precosDoGrupo(grupoPorInsumo.get(p.insumo_id), new Set(doInsumo.map((e) => e.cotacao_item_id))),
    }
  }

  // Ofertas de produto que não está entre os pedidos (ou mapa sem cotação
  // própria) vão no fim, pelo nome do insumo
  const pedidosInsumos = new Set(pedidos.map((p) => p.insumo_id))
  const avulsos: PedidoMapa[] = grupos
    .filter((g) => !pedidosInsumos.has(g.insumo_id))
    .sort((a, b) => porNome(a.insumo_nome, b.insumo_nome))
    .map((g) => {
      const e = escolhas.get(g.insumo_id)?.[0]
      return { codigo: null, nome: g.insumo_nome, quantidade: e?.quantidade ?? null, unidade: e?.quantidade_unidade ?? null, insumo_id: g.insumo_id }
    })

  const linhas = [...pedidos, ...avulsos].map(linha)
  const fornecedores = [
    ...new Set([...fornecedoresDosOrcamentos, ...grupos.flatMap((g) => g.candidatos.map((c) => c.fornecedor_nome))]),
  ].sort(porNome)

  return { fornecedores, linhas }
}

export type ProdutoSemOferta = {
  insumo_id: string
  nome: string
  codigo: string | null
  // Cada linha da cotação própria com este insumo (a cotação não soma linhas repetidas)
  pedidos: { quantidade: number | null; unidade: string | null }[]
}

// Produtos pedidos que nenhum orçamento do mapa cotou, um por insumo (como os
// grupos do mapa), na ordem da cotação própria. O nome é o do cadastro de
// insumos, o mesmo dos grupos, para os dois entrarem juntos na ordem alfabética.
export function produtosSemOferta(
  pedidos: (PedidoMapa & { insumo_nome?: string | null })[],
  grupos: GrupoInsumo[],
): ProdutoSemOferta[] {
  const cotados = new Set(grupos.map((g) => g.insumo_id))
  const porInsumo = new Map<string, ProdutoSemOferta>()
  for (const p of pedidos) {
    if (cotados.has(p.insumo_id)) continue
    const pedido = { quantidade: p.quantidade, unidade: p.unidade }
    const atual = porInsumo.get(p.insumo_id)
    if (atual) atual.pedidos.push(pedido)
    else porInsumo.set(p.insumo_id, { insumo_id: p.insumo_id, nome: p.insumo_nome ?? p.nome, codigo: p.codigo, pedidos: [pedido] })
  }
  return [...porInsumo.values()]
}
