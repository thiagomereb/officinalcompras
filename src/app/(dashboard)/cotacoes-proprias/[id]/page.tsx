import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Paperclip, FileText, GitCompare } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getArquivoSignedUrl } from '@/lib/supabase/storage'
import { buscarTodos } from '@/lib/supabase/consultas'
import { Cabecalho } from '@/components/ui/Cabecalho'
import { Vazio } from '@/components/ui/Vazio'
import {
  ProdutosCotacaoPropria,
  type FornecedorDaCotacao,
  type ProdutoPedido,
} from '@/components/cotacoes-proprias/ProdutosCotacaoPropria'
import type { OfertaProduto } from '@/lib/ofertas-cotacao'
import { AdicionarOrcamento } from '@/components/cotacoes-proprias/AdicionarOrcamento'
import { IncluirProduto } from '@/components/cotacoes-proprias/IncluirProduto'
import { incluidoAMao } from '@/lib/pedidos'
import { ehUrgente } from '@/lib/cotacao-propria'
import { comIpi } from '@/lib/comparacao'
import { ExcluirCotacaoPropriaButton } from './ExcluirCotacaoPropriaButton'
import {
  alterarQuantidadePedida,
  editarProdutoDaCotacao,
  excluirCotacaoPropria,
  incluirProdutoNaCotacao,
  removerProdutoIncluido,
} from '../actions'
import { dadosParaNovoOrcamento, salvarOrcamento } from '../orcamentos-actions'

const moeda = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dataCurta = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')
const dataHora = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })

export default async function CotacaoPropriaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ adicionar?: string }>
}) {
  const { id } = await params
  const { adicionar } = await searchParams
  const supabase = await createClient()

  const { data: cotacao } = await supabase.from('cotacoes_proprias').select('*').eq('id', id).single()
  if (!cotacao) notFound()

  const [itens, arquivoUrl, { data: orcamentos }, { data: mapas }] = await Promise.all([
    buscarTodos((de, ate) =>
      supabase
        .from('cotacao_propria_itens')
        .select('id, codigo, ean, nome, teor, quantidade, unidade, insumo_id, observacao, created_at, insumos(created_at, nome_padrao)')
        .eq('cotacao_propria_id', id)
        .order('ordem')
        .range(de, ate),
    ),
    getArquivoSignedUrl(supabase, cotacao.arquivo_url),
    supabase
      .from('cotacoes')
      .select('id, fornecedor_id, numero_orcamento, data_cotacao, total_documento, fornecedores(razao_social, nome_fantasia), cotacao_itens(cotacao_propria_item_id, vinculo_origem)')
      .eq('cotacao_propria_id', id)
      .order('created_at'),
    supabase
      .from('mapas_cotacao')
      .select('id, status')
      .eq('cotacao_propria_id', id)
      .neq('status', 'cancelado')
      .order('created_at', { ascending: false }),
  ])

  const nomeFornecedor = (f: unknown) => {
    const x = f as { razao_social: string; nome_fantasia: string | null } | null
    return x?.nome_fantasia ?? x?.razao_social ?? '—'
  }
  const orcamentoPorId = new Map((orcamentos ?? []).map((o) => [o.id, o]))

  // Cada item de orçamento ligado a um produto pedido é uma oferta
  const itensOfertados = orcamentoPorId.size
    ? await buscarTodos((de, ate) =>
        supabase
          .from('cotacao_itens')
          .select('id, cotacao_id, cotacao_propria_item_id, preco_unitario, preco_negociado, ipi, quantidade_minima, quantidade, unidade, validade, vinculo_origem')
          .in('cotacao_id', [...orcamentoPorId.keys()])
          .not('cotacao_propria_item_id', 'is', null)
          .order('id')
          .range(de, ate),
      )
    : []
  const ofertas: OfertaProduto[] = itensOfertados.map((i) => {
    const o = orcamentoPorId.get(i.cotacao_id)!
    return {
      itemId: i.id,
      pedidoId: i.cotacao_propria_item_id!,
      orcamentoId: i.cotacao_id,
      fornecedorId: o.fornecedor_id,
      fornecedor: nomeFornecedor(o.fornecedores),
      // O negociado pelo comprador no mapa vale no lugar do preço do orçamento,
      // e o IPI do orçamento entra no preço final
      precoEmbalagem: comIpi(i.preco_negociado ?? i.preco_unitario, i.ipi),
      ipi: i.ipi,
      embalagem: i.quantidade_minima,
      unidade: i.unidade,
      embalagens: i.quantidade,
      validade: i.validade,
      aConferir: i.vinculo_origem === 'ia',
    }
  })
  const fornecedoresDaCotacao: FornecedorDaCotacao[] = [
    ...new Map((orcamentos ?? []).map((o) => [o.fornecedor_id, { id: o.fornecedor_id, nome: nomeFornecedor(o.fornecedores) }])).values(),
  ].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))

  // Em ordem alfabética do fornecedor; do mesmo fornecedor, na ordem em que entraram
  const linhasOrcamento = (orcamentos ?? [])
    .map((o) => {
      const itensOrc = (o.cotacao_itens ?? []) as { cotacao_propria_item_id: string | null; vinculo_origem: string | null }[]
      return {
        id: o.id,
        fornecedor: nomeFornecedor(o.fornecedores),
        numero: o.numero_orcamento,
        data: o.data_cotacao,
        total: o.total_documento,
        itens: itensOrc.length,
        produtos: new Set(itensOrc.flatMap((i) => (i.cotacao_propria_item_id ? [i.cotacao_propria_item_id] : []))).size,
        conferir: itensOrc.filter((i) => i.vinculo_origem === 'ia').length,
      }
    })
    .sort((a, b) => a.fornecedor.localeCompare(b.fornecedor, 'pt-BR', { sensitivity: 'base' }))

  // A importação grava cotação e insumos novos na mesma transação, então o
  // insumo criado por ela tem exatamente o mesmo created_at
  const criadoEm = new Date(cotacao.created_at).getTime()
  const produtos: ProdutoPedido[] = itens.map(({ insumos, created_at, ...p }) => ({
    ...p,
    insumo_nome: insumos?.nome_padrao ?? p.nome,
    novo_no_cadastro: !!insumos?.created_at && new Date(insumos.created_at).getTime() === criadoEm,
    incluido_a_mao: incluidoAMao(created_at, cotacao.created_at),
    urgente: ehUrgente(p.observacao),
  }))
  // O mapa mais recente que não foi cancelado
  const mapa = mapas?.[0]
  // O que o comprador escolheu nele (rascunho salvo ou aprovado), por insumo:
  // pinta de amarelo a linha do produto
  const { data: escolhasRows } = mapa
    ? await supabase
        .from('mapa_cotacao_itens')
        .select('insumo_id, cotacao_item_id')
        .eq('mapa_id', mapa.id)
        .not('cotacao_item_id', 'is', null)
    : { data: null }
  // (mais de uma oferta por insumo quando a compra é dividida)
  const escolhasMapa: Record<string, string[]> = {}
  for (const e of escolhasRows ?? []) escolhasMapa[e.insumo_id] = [...(escolhasMapa[e.insumo_id] ?? []), e.cotacao_item_id!]
  // Mapa aprovado é o registro da compra: a lista de produtos não muda mais
  const fechada = !!mapas?.some((m) => m.status === 'aprovado' || m.status === 'exportado')
  const comOferta = new Set(ofertas.map((o) => o.pedidoId)).size
  const novos = produtos.filter((p) => p.novo_no_cadastro).length
  const incluidos = produtos.filter((p) => p.incluido_a_mao).length

  return (
    <div className="pagina">
      <Cabecalho
        voltar={{ href: '/cotacoes-proprias', label: 'Cotações próprias' }}
        grupo="Cotação própria"
        titulo={<span className="leitura">{cotacao.numero}</span>}
        descricao={
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span>
              {[cotacao.unidade, cotacao.emitida_em && `emitida em ${dataHora(cotacao.emitida_em)}`]
                .filter(Boolean)
                .join(' · ')}
            </span>
            <span className={`selo ${cotacao.status === 'concluida' ? 'selo-ok' : ''}`}>
              {cotacao.status === 'concluida' ? 'Concluída' : 'Aberta'}
            </span>
          </span>
        }
        acoes={
          <>
            {arquivoUrl && (
              <a href={arquivoUrl} target="_blank" rel="noopener noreferrer" className="btn btn-secundario btn-sm">
                <Paperclip size={14} />
                PDF da cotação
              </a>
            )}
            <ExcluirCotacaoPropriaButton id={id} numero={cotacao.numero} action={excluirCotacaoPropria} />
            {mapa ? (
              <Link href={`/mapas/${mapa.id}`} className="btn btn-secundario btn-sm">
                <GitCompare size={14} />
                {mapa.status === 'rascunho' ? 'Abrir mapa' : 'Mapa aprovado'}
              </Link>
            ) : (
              linhasOrcamento.length > 0 && (
                <Link href={`/mapas/novo?cotacao=${id}`} className="btn btn-secundario btn-sm">
                  <GitCompare size={14} />
                  Gerar mapa
                </Link>
              )
            )}
            <AdicionarOrcamento
              cotacaoPropriaId={id}
              carregarDados={dadosParaNovoOrcamento}
              salvar={salvarOrcamento}
              abrirAoCarregar={adicionar === '1'}
            />
          </>
        }
      />

      <p className="mb-5 text-[13px] text-ardosia">
        Importada em {dataHora(cotacao.created_at)}
        {cotacao.importada_por && <> por {cotacao.importada_por}</>}
        {novos > 0 && (
          <>
            {' · '}
            <span className="text-grafite">{novos}</span> produto(s) entraram no cadastro de insumos com ela
          </>
        )}
        {incluidos > 0 && (
          <>
            {' · '}
            <span className="text-grafite">{incluidos}</span> produto(s) incluído(s) à mão depois
          </>
        )}
      </p>

      <section className="painel mb-5">
        <div className="painel-topo">
          <div>
            <h2 className="painel-titulo">Orçamentos dos fornecedores</h2>
            <p className="text-[12.5px] text-ardosia">
              {linhasOrcamento.length
                ? `${linhasOrcamento.length} orçamento(s) · ${comOferta} de ${produtos.length} produtos com pelo menos uma oferta`
                : 'Os orçamentos que os fornecedores mandarem para esta cotação entram aqui.'}
            </p>
          </div>
        </div>
        {linhasOrcamento.length === 0 ? (
          <Vazio
            embutido
            icone={FileText}
            titulo="Nenhum orçamento ainda"
            texto="Suba o PDF, a planilha ou a foto do orçamento: a IA lê os preços e liga cada item a um produto pedido."
            acao={<AdicionarOrcamento cotacaoPropriaId={id} carregarDados={dadosParaNovoOrcamento} salvar={salvarOrcamento} />}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="tabela tabela-compacta">
              <thead>
                <tr>
                  <th>Fornecedor</th>
                  <th>Orçamento</th>
                  <th>Data</th>
                  <th className="num">Itens</th>
                  <th className="num">Produtos pedidos</th>
                  <th className="num">Total</th>
                </tr>
              </thead>
              <tbody>
                {linhasOrcamento.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <Link href={`/cotacoes-proprias/${id}/orcamentos/${o.id}`} className="font-medium hover:underline">
                        {o.fornecedor}
                      </Link>
                      {o.conferir > 0 && <span className="selo ml-2 h-5 px-1.5 text-[11px]">{o.conferir} a conferir</span>}
                    </td>
                    <td className="leitura max-w-[200px] break-all text-[12.5px] text-ardosia">{o.numero ?? '—'}</td>
                    <td className="whitespace-nowrap text-ardosia">{dataCurta(o.data)}</td>
                    <td className="num leitura">{o.itens}</td>
                    <td className="num leitura">{o.produtos}</td>
                    <td className="num leitura whitespace-nowrap">{o.total != null ? moeda(o.total) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ProdutosCotacaoPropria
        cotacaoPropriaId={id}
        produtos={produtos}
        ofertas={ofertas}
        escolhasMapa={escolhasMapa}
        fornecedores={fornecedoresDaCotacao}
        incluir={
          <IncluirProduto
            cotacaoPropriaId={id}
            unidadeCotacao={cotacao.unidade}
            incluir={incluirProdutoNaCotacao}
            bloqueio={fechada ? 'A cotação tem mapa aprovado: a lista de produtos não muda mais.' : null}
          />
        }
        remover={fechada ? undefined : removerProdutoIncluido}
        editar={fechada ? undefined : editarProdutoDaCotacao}
        alterarQuantidade={fechada ? undefined : alterarQuantidadePedida}
        unidadeCotacao={cotacao.unidade}
      />
    </div>
  )
}
