import { describe, expect, it } from 'vitest'
import { compararOfertas, agruparPorInsumo, type OfertaCotacao } from './comparacao'
import { montarAprovacao, quantidadeRestante, sugestaoDoGrupo, valorEstimado, type Escolha } from './compras'

function oferta(over: Partial<OfertaCotacao> & Pick<OfertaCotacao, 'cotacao_item_id'>): OfertaCotacao {
  return {
    cotacao_id: `cot-${over.cotacao_item_id}`,
    insumo_id: 'acido',
    insumo_nome: 'Ácido Ascórbico',
    fornecedor_nome: over.cotacao_item_id,
    preco_unitario: 100,
    unidade: 'kg',
    quantidade_minima: 1,
    lote: null,
    validade: null,
    prazo_entrega_dias: null,
    prazo_pagamento_dias: null,
    frete_fixo: null,
    frete_gratis_acima: null,
    pedido_minimo: null,
    ...over,
  }
}

// Galena: 1 kg a R$85 (R$0,085/g). Fagron: 100 g a R$11,20 (R$0,112/g).
const grupos = agruparPorInsumo(
  compararOfertas([
    oferta({ cotacao_item_id: 'fagron', preco_unitario: 11.2, quantidade_minima: 100, unidade: 'g' }),
    oferta({ cotacao_item_id: 'galena', preco_unitario: 85, quantidade_minima: 1, unidade: 'kg' }),
  ]),
)

const escolha = (over: Partial<Escolha>): Escolha => ({
  insumo_id: 'acido',
  cotacao_item_id: 'galena',
  quantidade: 3,
  quantidade_unidade: 'kg',
  ...over,
})

describe('valorEstimado', () => {
  it('converte a quantidade para a base da oferta', () => {
    expect(valorEstimado({ preco_base: 0.085, unidade_base: 'g' }, 3, 'kg')).toEqual({ tipo: 'valor', valor: 255 })
    expect(valorEstimado({ preco_base: 0.03, unidade_base: 'mL' }, 2, 'L')).toEqual({ tipo: 'valor', valor: 60 })
  })

  it('recusa grandezas diferentes e oferta sem conversão', () => {
    expect(valorEstimado({ preco_base: 0.085, unidade_base: 'g' }, 3, 'L').tipo).toBe('grandeza_diferente')
    // Cápsula vendida por milheiro vira R$/un: 5.000 un a R$ 0,0503 = R$ 251,50
    expect(valorEstimado({ preco_base: 0.0503, unidade_base: 'un' }, 5000, 'un')).toEqual({ tipo: 'valor', valor: 251.5 })
    expect(valorEstimado({ preco_base: 2, unidade_base: 'un' }, 3, 'kg').tipo).toBe('grandeza_diferente')
    expect(valorEstimado({ preco_base: 2, unidade_base: 'cáps' }, 3, 'un').tipo).toBe('sem_conversao')
    expect(valorEstimado({ preco_base: 0.085, unidade_base: 'g' }, null, 'kg').tipo).toBe('sem_quantidade')
  })
})

describe('sugestaoDoGrupo', () => {
  it('sugere o menor preço por unidade base', () => {
    expect(sugestaoDoGrupo(grupos[0])?.cotacao_item_id).toBe('galena')
  })

  it('não sugere sem ao menos duas ofertas comparáveis', () => {
    expect(sugestaoDoGrupo({ ...grupos[0], candidatos: [grupos[0].candidatos[1]] })).toBeNull()
    const [comUnidade] = agruparPorInsumo(
      compararOfertas([
        oferta({ cotacao_item_id: 'a', unidade: 'g' }),
        oferta({ cotacao_item_id: 'b', unidade: 'un' }),
      ]),
    )
    expect(sugestaoDoGrupo(comUnidade)).toBeNull()
  })
})

describe('montarAprovacao', () => {
  it('congela a oferta escolhida, o valor e se seguiu a sugestão', () => {
    const r = montarAprovacao(grupos, [escolha({ cotacao_item_id: 'fagron' })])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.itens[0]).toMatchObject({
      fornecedor_nome: 'fagron',
      preco_unitario: 11.2,
      embalagem: 100,
      sugerido: false,
      valor_total: 336,
    })
    expect(r.valorTotal).toBe(336)
    expect(r.comparacao).toMatchObject({ versao: 2 })
    expect(r.comparacao.grupos).toHaveLength(1)
  })

  it('aponta tudo que impede a aprovação de uma vez', () => {
    const r = montarAprovacao(
      [...grupos, { ...grupos[0], insumo_id: 'cafeina', insumo_nome: 'Cafeína' }],
      [escolha({ quantidade: null }), escolha({ insumo_id: 'cafeina', quantidade_unidade: 'mL' })],
    )
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.erros).toHaveLength(2)
    expect(r.erros[0]).toContain('Ácido Ascórbico')
    expect(r.erros[1]).toContain('vendida por g')
  })

  it('exige ao menos uma escolha', () => {
    expect(montarAprovacao(grupos, []).ok).toBe(false)
  })

  it('aceita a compra dividida entre dois fornecedores do mesmo insumo', () => {
    const r = montarAprovacao(grupos, [
      escolha({ cotacao_item_id: 'galena', quantidade: 2, quantidade_unidade: 'kg' }),
      escolha({ cotacao_item_id: 'fagron', quantidade: 500, quantidade_unidade: 'g' }),
      // A mesma oferta repetida conta uma vez
      escolha({ cotacao_item_id: 'galena', quantidade: 2, quantidade_unidade: 'kg' }),
    ])
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.itens.map((i) => [i.fornecedor_nome, i.valor_total])).toEqual([
      ['galena', 170],
      ['fagron', 56],
    ])
    expect(r.valorTotal).toBe(226)
  })

  it('com mais de um fornecedor no insumo, o erro diz de qual é', () => {
    const r = montarAprovacao(grupos, [escolha({}), escolha({ cotacao_item_id: 'fagron', quantidade: null })])
    expect(r.ok).toBe(false)
    if (r.ok) return
    expect(r.erros).toEqual(['Ácido Ascórbico (fagron): informe a quantidade a comprar.'])
  })
})

describe('quantidadeRestante', () => {
  it('é o que falta do pedido, na unidade do pedido', () => {
    expect(quantidadeRestante({ quantidade: 1, unidade: 'kg' }, [])).toEqual({ quantidade: 1, unidade: 'kg' })
    expect(quantidadeRestante({ quantidade: 1, unidade: 'kg' }, [{ quantidade: 600, unidade: 'g' }])).toEqual({
      quantidade: 0.4,
      unidade: 'kg',
    })
  })

  it('sem nada faltando, sem pedido ou com grandezas diferentes: null', () => {
    expect(quantidadeRestante({ quantidade: 500, unidade: 'g' }, [{ quantidade: 500, unidade: 'g' }])).toBeNull()
    expect(quantidadeRestante({ quantidade: 500, unidade: 'g' }, [{ quantidade: 1, unidade: 'kg' }])).toBeNull()
    expect(quantidadeRestante(undefined, [])).toBeNull()
    expect(quantidadeRestante({ quantidade: 500, unidade: 'g' }, [{ quantidade: 1, unidade: 'L' }])).toBeNull()
  })

  it('ignora escolha ainda sem quantidade', () => {
    expect(quantidadeRestante({ quantidade: 500, unidade: 'g' }, [{ quantidade: null, unidade: 'g' }])).toEqual({
      quantidade: 500,
      unidade: 'g',
    })
  })
})
