'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { Check, Save, FileDown, Search, ShoppingCart, Wand2, X } from 'lucide-react'
import { comIpi, type CandidatoItem, type GrupoInsumo } from '@/lib/comparacao'
import type { salvarSelecoes, aprovarMapa, negociarPreco } from '@/app/(dashboard)/mapas/actions'
import { quantidadeRestante, sugestaoDoGrupo, valorEstimado } from '@/lib/compras'
import type { QuantidadePedida, UltimaCompra } from '@/lib/mapas'
import type { ProdutoSemOferta } from '@/lib/mapa-impresso'
import { UNIDADES_QUANTIDADE, ehUnidadeQuantidade, quantidadeNaBase, type UnidadeQuantidade } from '@/lib/unidades'
import { LeituraPreco } from '@/components/ui/LeituraPreco'
import { PrecoNegociavel } from '@/components/ui/PrecoNegociavel'

type InfoDuplicata = { outroId: string; outroNome: string; eMaisBarato: boolean; diffPct: number }

// Uma oferta marcada para comprar, como está gravada. Um insumo pode ter mais
// de uma: a compra dividida entre fornecedores
export type EscolhaSalva = {
  insumo_id: string
  cotacao_item_id: string
  quantidade: number | null
  quantidade_unidade: string | null
}

// Oferta marcada na tela, com a quantidade dela (texto, como está no campo)
type Selecao = { insumo_id: string; quantidade: string; unidade: UnidadeQuantidade | '' }

interface Props {
  grupos: GrupoInsumo[]
  // Produtos pedidos que nenhum fornecedor cotou: aparecem na lista, sem oferta
  semOferta?: ProdutoSemOferta[]
  // Insumos que a cotação própria marca como URGENTE
  urgentes?: string[]
  escolhasSalvas: EscolhaSalva[]
  // Quanto a cotação própria pediu de cada insumo: é a quantidade inicial da compra
  quantidadesPedidas?: Record<string, QuantidadePedida>
  mapaId: string
  // Mapa aprovado ou cancelado: só leitura
  congelado: boolean
  // Mapa cancelado não gera ordem de compra
  ordemCompra?: boolean
  ultimasCompras?: Record<string, UltimaCompra>
  duplicatasInfo?: Record<string, InfoDuplicata>
  onSalvar?: typeof salvarSelecoes
  onAprovar?: typeof aprovarMapa
  // Grava o preço que o comprador negociou com o fornecedor (só em rascunho)
  onNegociar?: typeof negociarPreco
}

const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const data = (iso: string) => new Date(iso).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })

const quantidadeBR = (q: number) => q.toLocaleString('pt-BR', { maximumFractionDigits: 4 })

// Referência para negociar: preço, fornecedor e data da compra aprovada mais recente
function UltimaCompraLinha({ ultima }: { ultima: UltimaCompra | undefined }) {
  if (!ultima) return null
  return (
    <p className="mt-0.5 text-[12.5px] text-ardosia">
      Última compra: <LeituraPreco valor={ultima.preco_base} base={ultima.unidade_base} /> · {ultima.fornecedor_nome} ·{' '}
      <Link href={`/mapas/${ultima.mapa_id}`} className="underline-offset-2 hover:underline">
        {data(ultima.aprovado_em)}
      </Link>
    </p>
  )
}

// Ao escolher uma oferta, a unidade da quantidade começa na da embalagem
// (kg para "1 kg"), ou na base da grandeza; o comprador troca se quiser
function unidadePadrao(c: CandidatoItem): UnidadeQuantidade | '' {
  if (ehUnidadeQuantidade(c.unidade)) return c.unidade
  if (c.unidade_base === 'g' || c.unidade_base === 'mL' || c.unidade_base === 'un') return c.unidade_base
  return ''
}

// Busca sem diferenciar acento nem maiúscula ("fármaco" acha "FARMACO")
const paraBusca = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

const quantidadeDe = (s: Selecao) => ({ quantidade: s.quantidade ? Number(s.quantidade) : null, unidade: s.unidade || null })

// Soma das quantidades escolhidas na unidade do pedido; null se alguma é de
// outra grandeza (não se soma)
function somaNaUnidade(selecoes: Selecao[], unidade: UnidadeQuantidade): number | null {
  const referencia = quantidadeNaBase(1, unidade)
  let total = 0
  for (const s of selecoes) {
    const { quantidade, unidade: u } = quantidadeDe(s)
    if (quantidade == null || !u) continue
    const q = quantidadeNaBase(quantidade, u)
    if (q.base !== referencia.base) return null
    total += q.valor
  }
  return total / referencia.valor
}

// Clique na linha marca ou desmarca a oferta, menos quando foi num controle
// dela (o lápis do preço, a própria caixa)
const cliqueEmControle = (e: React.MouseEvent) =>
  (e.target as HTMLElement).closest('button, input, select, a, form, label') != null

export function ComparacaoTable({
  grupos,
  semOferta = [],
  urgentes = [],
  escolhasSalvas,
  quantidadesPedidas = {},
  mapaId,
  congelado,
  ordemCompra = false,
  ultimasCompras = {},
  duplicatasInfo,
  onSalvar,
  onAprovar,
  onNegociar,
}: Props) {
  // Ofertas marcadas, pela oferta (cotacao_item_id). A quantidade salva vale;
  // sem ela, começa pela quantidade pedida na cotação própria
  const [selecoes, setSelecoes] = useState<Record<string, Selecao>>(() =>
    Object.fromEntries(
      escolhasSalvas.map((e) => {
        const pedido = quantidadesPedidas[e.insumo_id]
        const salva = e.quantidade != null && ehUnidadeQuantidade(e.quantidade_unidade)
        return [
          e.cotacao_item_id,
          {
            insumo_id: e.insumo_id,
            quantidade: salva ? String(e.quantidade) : pedido ? String(pedido.quantidade) : '',
            unidade: salva ? (e.quantidade_unidade as UnidadeQuantidade) : (pedido?.unidade ?? ''),
          },
        ]
      }),
    ),
  )
  const [alterado, setAlterado] = useState(false)
  // A ordem de compra sai das escolhas gravadas: no rascunho, precisa ter salvo
  const [temSalvas, setTemSalvas] = useState(escolhasSalvas.length > 0)
  const [acao, setAcao] = useState<'salvar' | 'aprovar' | null>(null)
  const [pending, startTransition] = useTransition()
  const [mensagem, setMensagem] = useState<{ ok: boolean; texto: string } | null>(null)
  const [busca, setBusca] = useState('')

  function marcarAlterado() {
    setAlterado(true)
    setMensagem(null)
  }

  // A primeira oferta marcada de um insumo começa com a quantidade pedida; as
  // seguintes (compra dividida), com o que ainda falta do pedido
  function novaSelecao(insumoId: string, c: CandidatoItem, atuais: Record<string, Selecao>): Selecao {
    const pedido = quantidadesPedidas[insumoId]
    const outras = Object.values(atuais).filter((s) => s.insumo_id === insumoId)
    if (!outras.length) {
      return { insumo_id: insumoId, quantidade: pedido ? String(pedido.quantidade) : '', unidade: pedido?.unidade ?? unidadePadrao(c) }
    }
    const falta = quantidadeRestante(pedido, outras.map(quantidadeDe))
    return {
      insumo_id: insumoId,
      quantidade: falta ? String(falta.quantidade) : '',
      unidade: falta?.unidade ?? pedido?.unidade ?? unidadePadrao(c),
    }
  }

  function alternar(insumoId: string, c: CandidatoItem) {
    if (congelado) return
    setSelecoes((atuais) =>
      atuais[c.cotacao_item_id]
        ? Object.fromEntries(Object.entries(atuais).filter(([id]) => id !== c.cotacao_item_id))
        : { ...atuais, [c.cotacao_item_id]: novaSelecao(insumoId, c, atuais) },
    )
    marcarAlterado()
  }

  function mudar(cotacaoItemId: string, campos: Partial<Selecao>) {
    setSelecoes((s) => ({ ...s, [cotacaoItemId]: { ...s[cotacaoItemId], ...campos } }))
    marcarAlterado()
  }

  function naoComprar(insumoId: string) {
    setSelecoes((s) => Object.fromEntries(Object.entries(s).filter(([, v]) => v.insumo_id !== insumoId)))
    marcarAlterado()
  }

  // Decisão explícita do comprador, nunca automática: só nos insumos sem nenhuma oferta marcada
  function usarSugestoes() {
    setSelecoes((atuais) => {
      const novas = { ...atuais }
      for (const g of grupos) {
        const s = sugestaoDoGrupo(g)
        if (s && !Object.values(novas).some((x) => x.insumo_id === g.insumo_id)) {
          novas[s.cotacao_item_id] = novaSelecao(g.insumo_id, s, novas)
        }
      }
      return novas
    })
    marcarAlterado()
  }

  // Ofertas que estão no mapa: uma marcação de oferta que saiu (item excluído do orçamento) não vai
  const ofertasNoMapa = new Set(grupos.flatMap((g) => g.candidatos.map((c) => c.cotacao_item_id)))

  function payload() {
    return Object.entries(selecoes)
      .filter(([id]) => ofertasNoMapa.has(id))
      .map(([cotacao_item_id, s]) => ({
        insumo_id: s.insumo_id,
        cotacao_item_id,
        quantidade: s.quantidade ? Number(s.quantidade) : null,
        quantidade_unidade: s.unidade || null,
      }))
  }

  function salvar() {
    if (!onSalvar) return
    setAcao('salvar')
    startTransition(async () => {
      const r = await onSalvar(mapaId, payload())
      if (r?.erro) {
        setMensagem({ ok: false, texto: r.erro })
        return
      }
      setAlterado(false)
      setTemSalvas(payload().length > 0)
      setMensagem({ ok: true, texto: 'Rascunho salvo.' })
    })
  }

  function aprovar() {
    if (!onAprovar) return
    if (!confirm('Aprovar a compra? O mapa vai para o histórico de compras e não poderá mais ser alterado, só cancelado.')) {
      return
    }
    setAcao('aprovar')
    startTransition(async () => {
      const r = await onAprovar(mapaId, payload())
      if (r?.erro) setMensagem({ ok: false, texto: r.erro })
    })
  }

  // As ofertas marcadas de um insumo, na ordem da comparação
  const escolhidasDo = (g: GrupoInsumo) => g.candidatos.filter((c) => selecoes[c.cotacao_item_id])
  const valorDe = (c: CandidatoItem) => {
    const { quantidade, unidade } = quantidadeDe(selecoes[c.cotacao_item_id])
    return valorEstimado(c, quantidade, unidade)
  }
  const valorDoInsumo = (g: GrupoInsumo) =>
    escolhidasDo(g).reduce((soma, c) => {
      const v = valorDe(c)
      return v.tipo === 'valor' ? soma + v.valor : soma
    }, 0)

  const totalEscolhidos = grupos.filter((g) => escolhidasDo(g).length > 0).length
  const totalEstimado = grupos.reduce((soma, g) => soma + valorDoInsumo(g), 0)
  const temSugestaoPendente = grupos.some((g) => !escolhidasDo(g).length && sugestaoDoGrupo(g))

  // Cotados e sem resposta juntos, em ordem alfabética: o produto fica onde o
  // comprador procura, tenha oferta ou não
  const lista = [
    ...grupos.map((grupo) => ({ nome: grupo.insumo_nome, grupo, semResposta: null })),
    ...semOferta.map((p) => ({ nome: p.nome, grupo: null, semResposta: p })),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
  const urgente = new Set(urgentes)
  const seloUrgente = <span className="selo selo-alerta">urgente</span>

  // Busca pelo nome do insumo ou pelo fornecedor ESCOLHIDO nele: "galena" mostra
  // o que vai ser comprado da Galena (só ter oferta dela não basta)
  const termo = paraBusca(busca.trim())
  const casa = (texto: string) => paraBusca(texto).includes(termo)
  const listaVisivel = termo
    ? lista.filter(
        ({ nome, grupo }) => casa(nome) || (grupo != null && escolhidasDo(grupo).some((c) => casa(c.fornecedor_nome))),
      )
    : lista
  // O que está escolhido dos fornecedores que a busca acha: quantos insumos e quanto dá
  const escolhasDaBusca = termo
    ? grupos.flatMap((g) => escolhidasDo(g).filter((c) => casa(c.fornecedor_nome)).map((c) => ({ insumo: g.insumo_id, c })))
    : []
  const insumosDaBusca = new Set(escolhasDaBusca.map((e) => e.insumo)).size
  const fornecedoresDaBusca = [...new Set(escolhasDaBusca.map((e) => e.c.fornecedor_nome))].sort((a, b) =>
    a.localeCompare(b, 'pt-BR'),
  )
  const valorDaBusca = escolhasDaBusca.reduce((soma, { c }) => {
    const v = valorDe(c)
    return v.tipo === 'valor' ? soma + v.valor : soma
  }, 0)
  // Sugestões do campo: os fornecedores que têm alguma oferta escolhida
  const fornecedoresEscolhidos = [
    ...new Set(grupos.flatMap((g) => escolhidasDo(g).map((c) => c.fornecedor_nome))),
  ].sort((a, b) => a.localeCompare(b, 'pt-BR'))

  return (
    <div className="space-y-5">
      {/* Barra fixa no topo enquanto rola a lista de insumos */}
      <div className="sticky top-14 z-10 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b border-linha bg-nevoa/95 px-4 py-3 backdrop-blur lg:top-0 lg:-mx-10 lg:px-10">
        <p className="text-[13px] text-ardosia">
          <span className="num font-medium text-grafite">{totalEscolhidos}</span> de{' '}
          <span className="num font-medium text-grafite">{grupos.length}</span> insumos com fornecedor escolhido
          {semOferta.length > 0 && (
            <>
              {' · '}
              <span className="num font-medium text-grafite">{semOferta.length}</span> sem resposta
            </>
          )}
          {totalEstimado > 0 && (
            <>
              {' · '}total <span className="leitura font-medium text-grafite">{moeda(totalEstimado)}</span>
            </>
          )}
          {alterado && !congelado && <span className="ml-2 text-oxido">· alterações não salvas</span>}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/mapas/${mapaId}/pdf`}
            download
            className="btn btn-secundario btn-sm"
            title={congelado ? 'Mapa com a comparação da aprovação' : 'Mapa com as escolhas salvas no rascunho'}
          >
            <FileDown size={14} />
            Baixar PDF
          </a>
          {ordemCompra &&
            (congelado || (temSalvas && !alterado) ? (
              <Link href={`/mapas/${mapaId}/ordem-compra`} className="btn btn-secundario btn-sm" title="Um pedido por fornecedor, com os itens escolhidos">
                <ShoppingCart size={14} />
                Ordem de compra
              </Link>
            ) : (
              <button
                type="button"
                disabled
                className="btn btn-secundario btn-sm"
                title={temSalvas ? 'Salve o rascunho para a ordem usar as escolhas atuais' : 'Escolha os fornecedores e salve o rascunho para gerar a ordem'}
              >
                <ShoppingCart size={14} />
                Ordem de compra
              </button>
            ))}
          {!congelado && (
            <>
              {temSugestaoPendente && (
                <button
                  onClick={usarSugestoes}
                  disabled={pending}
                  className="btn btn-secundario btn-sm"
                  title="Marca a sugestão do sistema só nos insumos que ainda não têm escolha"
                >
                  <Wand2 size={14} />
                  Usar sugestão nos sem escolha
                </button>
              )}
              <button onClick={salvar} disabled={pending} className="btn btn-secundario btn-sm">
                {pending && acao === 'salvar' ? <span className="girador" aria-hidden="true" /> : <Save size={14} />}
                {pending && acao === 'salvar' ? 'Salvando…' : 'Salvar rascunho'}
              </button>
              <button onClick={aprovar} disabled={pending} className="btn btn-primario btn-sm">
                {pending && acao === 'aprovar' ? <span className="girador" aria-hidden="true" /> : <Check size={14} />}
                {pending && acao === 'aprovar' ? 'Aprovando…' : 'Aprovar compra'}
              </button>
            </>
          )}
        </div>
        {mensagem && (
          <p role={mensagem.ok ? 'status' : 'alert'} className={`basis-full text-[13px] ${mensagem.ok ? 'text-salvia' : 'text-oxido'}`}>
            {mensagem.texto}
          </p>
        )}
        <div className="flex basis-full flex-wrap items-center gap-x-4 gap-y-2">
          <div className="relative w-full sm:w-80">
            <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ardosia-2" />
            <input
              type="search"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              onKeyDown={(e) => e.key === 'Escape' && setBusca('')}
              placeholder="Buscar insumo ou fornecedor escolhido"
              aria-label="Buscar insumo ou fornecedor escolhido"
              list="mapa-fornecedores-escolhidos"
              className="campo campo-sm pl-8 pr-8"
            />
            <datalist id="mapa-fornecedores-escolhidos">
              {fornecedoresEscolhidos.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
            {busca && (
              <button
                type="button"
                onClick={() => setBusca('')}
                className="btn btn-fantasma btn-icone absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2"
                title="Limpar a busca"
                aria-label="Limpar a busca"
              >
                <X size={13} />
              </button>
            )}
          </div>
          {termo && (
            <p className="text-[12.5px] text-ardosia" role="status">
              {escolhasDaBusca.length > 0 ? (
                <>
                  Escolhidos de <span className="font-medium text-grafite">{fornecedoresDaBusca.join(', ')}</span>:{' '}
                  <span className="num font-medium text-grafite">{insumosDaBusca}</span> insumo(s)
                  {valorDaBusca > 0 && (
                    <>
                      {' · '}
                      <span className="leitura font-medium text-grafite">{moeda(valorDaBusca)}</span>
                    </>
                  )}
                  {listaVisivel.length > insumosDaBusca && (
                    <> · mais {listaVisivel.length - insumosDaBusca} pelo nome do insumo</>
                  )}
                </>
              ) : (
                <>
                  <span className="num font-medium text-grafite">{listaVisivel.length}</span> insumo(s) pelo nome · nenhum
                  fornecedor escolhido com esse nome
                </>
              )}
            </p>
          )}
        </div>
      </div>

      {!congelado && (
        <p className="text-[12.5px] text-ardosia">
          A <span className="font-medium text-grafite">sugestão</span> é a oferta de menor preço por unidade base. Prazos e
          frete ficam ao lado para você pesar. A escolha é sua: clique na oferta que vai comprar. Para dividir a compra
          entre fornecedores, marque mais de uma: cada uma tem a sua quantidade, e a segunda já começa com o que falta
          do pedido. Negociou com o fornecedor? O lápis no preço grava o valor combinado, que passa a valer no mapa e na
          ordem de compra.
        </p>
      )}

      {termo && listaVisivel.length === 0 && (
        <p className="painel px-5 py-8 text-center text-[13.5px] text-ardosia">
          Nenhum insumo nem fornecedor escolhido corresponde a &ldquo;{busca.trim()}&rdquo;.
        </p>
      )}

      {listaVisivel.map(({ grupo, semResposta }) => {
        if (!grupo) {
          const p = semResposta!
          const pedido = p.pedidos
            .flatMap((q) => (q.quantidade != null ? [`${quantidadeBR(q.quantidade)} ${q.unidade ?? ''}`.trim()] : []))
            .join(' + ')
          return (
            <section key={p.insumo_id} className="painel" aria-labelledby={`insumo-${p.insumo_id}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 px-[18px] py-3.5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 id={`insumo-${p.insumo_id}`} className="painel-titulo">
                      {p.nome}
                    </h3>
                    {urgente.has(p.insumo_id) && seloUrgente}
                    <span className="selo">sem resposta</span>
                  </div>
                  <UltimaCompraLinha ultima={ultimasCompras[p.insumo_id]} />
                </div>
                <span className="text-[12.5px] text-ardosia">
                  {pedido && (
                    <>
                      Pedido <span className="leitura text-grafite">{pedido}</span> ·{' '}
                    </>
                  )}
                  nenhum fornecedor cotou
                </span>
              </div>
            </section>
          )
        }
        const escolhidas = escolhidasDo(grupo)
        // Compra dividida entre mais de uma oferta
        const dividida = escolhidas.length > 1
        const sugestao = sugestaoDoGrupo(grupo)
        const duplicata = duplicatasInfo?.[grupo.insumo_id]
        const ultima = ultimasCompras[grupo.insumo_id]
        const pedido = quantidadesPedidas[grupo.insumo_id]
        const somadas = dividida && pedido ? somaNaUnidade(escolhidas.map((c) => selecoes[c.cotacao_item_id]), pedido.unidade) : null

        return (
          <section key={grupo.insumo_id} className="painel" aria-labelledby={`insumo-${grupo.insumo_id}`}>
            <div className="painel-topo">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 id={`insumo-${grupo.insumo_id}`} className="painel-titulo">
                    {grupo.insumo_nome}
                  </h3>
                  {urgente.has(grupo.insumo_id) && seloUrgente}
                  {duplicata &&
                    (duplicata.eMaisBarato ? (
                      <span className="selo">mais barato que &ldquo;{duplicata.outroNome}&rdquo;, mesmo insumo</span>
                    ) : (
                      <span className="selo selo-alerta">
                        +{duplicata.diffPct.toFixed(0)}% que &ldquo;{duplicata.outroNome}&rdquo;, mesmo insumo
                      </span>
                    ))}
                  {congelado && !escolhidas.length && <span className="selo">não comprado</span>}
                  {dividida && <span className="selo">compra dividida</span>}
                </div>
                <UltimaCompraLinha ultima={ultima} />
              </div>
              <span className="text-[12.5px] text-ardosia">{grupo.candidatos.length} oferta(s)</span>
            </div>

            <div className="overflow-x-auto">
              <table className="tabela tabela-compacta">
                <thead>
                  <tr>
                    <th className="w-10">
                      <span className="sr-only">Escolher</span>
                    </th>
                    <th title="Com a embalagem cotada e a validade do lote embaixo">Fornecedor</th>
                    <th className="num">Preço</th>
                    <th className="num">Por unidade base</th>
                    <th title="Prazo de entrega, prazo de pagamento e frete">Condições</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.candidatos.map((c) => {
                    const isEscolhido = !!selecoes[c.cotacao_item_id]
                    const isSugestao = sugestao?.cotacao_item_id === c.cotacao_item_id
                    const embalagem = [c.quantidade_minima ? String(c.quantidade_minima) : '', c.unidade ?? ''].filter(Boolean).join(' ')
                    const detalhes = [
                      embalagem && `emb. ${embalagem}`,
                      c.validade && `val. ${new Date(c.validade + 'T12:00:00').toLocaleDateString('pt-BR')}`,
                    ].filter(Boolean)
                    return (
                      <tr
                        key={c.cotacao_item_id}
                        onClick={(e) => !cliqueEmControle(e) && alternar(grupo.insumo_id, c)}
                        className={`${congelado ? '' : 'cursor-pointer'} ${isEscolhido ? 'escolhido' : ''}`}
                      >
                        <td>
                          <input
                            type="checkbox"
                            checked={isEscolhido}
                            disabled={congelado}
                            onChange={() => alternar(grupo.insumo_id, c)}
                            aria-label={`Comprar de ${c.fornecedor_nome}`}
                            className="h-4 w-4 cursor-pointer accent-grafite"
                          />
                        </td>
                        <td className="min-w-[200px]">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                            <span className={isEscolhido ? 'font-medium' : ''}>{c.fornecedor_nome}</span>
                            {isSugestao && <span className="selo h-5 px-1.5 text-[11px]">sugestão</span>}
                          </div>
                          {detalhes.length > 0 && <div className="text-[11.5px] text-ardosia">{detalhes.join(' · ')}</div>}
                        </td>
                        <td className="num whitespace-nowrap">
                          <PrecoNegociavel
                            precoOrcamento={c.preco_original ?? c.preco_unitario}
                            precoNegociado={c.preco_original != null ? c.preco_unitario : null}
                            rotulo={c.fornecedor_nome}
                            gravar={!congelado && onNegociar ? (preco) => onNegociar(mapaId, c.cotacao_item_id, preco) : undefined}
                          />
                          {c.ipi ? (
                            <div
                              className="text-[11.5px] text-ardosia"
                              title="Preço com o IPI do orçamento: é ele que entra no preço por unidade base e no valor"
                            >
                              c/ IPI {c.ipi.toLocaleString('pt-BR')}%:{' '}
                              <span className="leitura">{moeda(comIpi(c.preco_unitario, c.ipi))}</span>
                            </div>
                          ) : null}
                        </td>
                        <td className="num whitespace-nowrap">
                          <LeituraPreco valor={c.preco_base} base={c.unidade_base} className={isEscolhido ? 'font-medium' : ''} />
                          {!c.preco_comparavel && (
                            <div
                              className="text-[11px] text-oxido"
                              title="Unidade de outra grandeza que a dos demais fornecedores: o preço não dá para comparar"
                            >
                              unidade diferente
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap text-[12.5px] text-ardosia">
                          <div>
                            Entrega {c.prazo_entrega_dias != null ? `${c.prazo_entrega_dias} d` : '—'} · Pgto{' '}
                            {c.prazo_pagamento_dias != null ? `${c.prazo_pagamento_dias} d` : '—'}
                          </div>
                          <div>Frete {c.frete_fixo == null ? '—' : c.frete_fixo > 0 ? moeda(c.frete_fixo) : 'grátis'}</div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {escolhidas.length > 0 && (
              <div className="space-y-3 border-t border-linha-2 px-4 py-3">
                {escolhidas.map((c) => {
                  const s = selecoes[c.cotacao_item_id]
                  const valor = valorDe(c)
                  const rotulo = dividida ? `${grupo.insumo_nome} (${c.fornecedor_nome})` : grupo.insumo_nome
                  return (
                    <div key={c.cotacao_item_id} className="flex flex-wrap items-end gap-x-5 gap-y-2">
                      {/* Com a compra dividida, cada linha diz de quem é */}
                      {dividida && (
                        <div className="w-full sm:w-56">
                          <span className="legenda">Fornecedor</span>
                          <p className="truncate text-[13.5px] font-medium" title={c.fornecedor_nome}>
                            {c.fornecedor_nome}
                          </p>
                        </div>
                      )}
                      <div>
                        <span className="legenda">Quantidade</span>
                        {congelado ? (
                          <p className="leitura text-[13.5px]">
                            {s.quantidade ? `${Number(s.quantidade).toLocaleString('pt-BR')} ${s.unidade}` : '—'}
                          </p>
                        ) : (
                          <div className="flex gap-1.5">
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={s.quantidade}
                              onChange={(e) => mudar(c.cotacao_item_id, { quantidade: e.target.value })}
                              aria-label={`Quantidade de ${rotulo}`}
                              className="campo campo-sm leitura w-28 text-right"
                              placeholder="0"
                            />
                            <select
                              value={s.unidade}
                              onChange={(e) => mudar(c.cotacao_item_id, { unidade: e.target.value as UnidadeQuantidade | '' })}
                              aria-label={`Unidade da quantidade de ${rotulo}`}
                              className="campo campo-sm w-20"
                            >
                              <option value="">—</option>
                              {UNIDADES_QUANTIDADE.map((u) => (
                                <option key={u} value={u}>
                                  {u}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}
                      </div>

                      <div className="min-w-[110px]">
                        <span className="legenda">Valor estimado</span>
                        <p className="text-[13.5px]">
                          {valor.tipo === 'valor' ? (
                            <span className="leitura font-medium">{moeda(valor.valor)}</span>
                          ) : valor.tipo === 'grandeza_diferente' ? (
                            <span className="text-oxido">oferta vendida por {valor.base}</span>
                          ) : valor.tipo === 'sem_conversao' ? (
                            <span className="text-ardosia">sem conversão</span>
                          ) : (
                            <span className="text-ardosia-2">—</span>
                          )}
                        </p>
                      </div>

                      {!congelado && dividida && (
                        <button
                          type="button"
                          onClick={() => alternar(grupo.insumo_id, c)}
                          className="btn btn-fantasma btn-sm"
                          title="Deixar de comprar deste fornecedor"
                        >
                          Tirar
                        </button>
                      )}
                    </div>
                  )
                })}

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
                  <p className="text-[12px] text-ardosia">
                    {pedido && (
                      <>
                        Pedido na cotação:{' '}
                        <span className="leitura">
                          {quantidadeBR(pedido.quantidade)} {pedido.unidade}
                        </span>
                      </>
                    )}
                    {dividida && somadas != null && pedido && (
                      <>
                        {' · '}somando os fornecedores:{' '}
                        <span className={`leitura ${Math.abs(somadas - pedido.quantidade) > 1e-9 ? 'text-oxido' : ''}`}>
                          {quantidadeBR(somadas)} {pedido.unidade}
                        </span>
                      </>
                    )}
                    {dividida && valorDoInsumo(grupo) > 0 && (
                      <>
                        {' · '}total do insumo{' '}
                        <span className="leitura font-medium text-grafite">{moeda(valorDoInsumo(grupo))}</span>
                      </>
                    )}
                  </p>
                  {!congelado && (
                    <button type="button" onClick={() => naoComprar(grupo.insumo_id)} className="btn btn-fantasma btn-sm ml-auto">
                      Não comprar
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
