'use client'

import { useMemo, useState } from 'react'
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'

export type PricePoint = { date: string } & Record<string, number | string>

// Sem âmbar: no sistema ele marca "o escolhido", e aqui nenhuma linha é
const CORES = ['#1c2226', '#2f6b52', '#4a6a86', '#a63a2b', '#6e5a8a', '#8a9397', '#2b7f80', '#a8577e']
// Com muitos fornecedores o gráfico vira um novelo: começa com os mais baratos
const INICIAIS = 5

// Preço por grama costuma ficar abaixo de R$1, onde 2 casas apagam a diferença
function moeda(v: unknown) {
  const n = Number(v ?? 0)
  const casas = Math.abs(n) < 1 ? 4 : 2
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas })
}

function diaMes(v: unknown) {
  const [, mes, dia] = String(v).split('-')
  return dia && mes ? `${dia}/${mes}` : String(v)
}

// "FAGRON · SM EMPREENDIMENTOS..." vira "FAGRON" no balão do gráfico
function nomeCurto(nome: string) {
  const base = nome.split(' · ')[0]
  return base.length > 30 ? `${base.slice(0, 29)}…` : base
}

const EIXO = { fontSize: 11, fill: '#5c656a' }

export function PriceHistoryChart({
  data,
  fornecedores,
  insumoNome,
  unidade,
}: {
  data: PricePoint[]
  fornecedores: string[]
  insumoNome?: string
  unidade?: string | null
}) {
  // Último preço de cada fornecedor; a lista vai do mais barato ao mais caro
  const ultimos = useMemo(() => {
    const ultimo = new Map<string, number>()
    for (const ponto of data) {
      for (const f of fornecedores) {
        const v = ponto[f]
        if (typeof v === 'number') ultimo.set(f, v)
      }
    }
    return fornecedores
      .map((nome) => ({ nome, preco: ultimo.get(nome) ?? null }))
      .sort((a, b) => (a.preco ?? Infinity) - (b.preco ?? Infinity))
  }, [data, fornecedores])

  // Fornecedores no gráfico e a cor de cada um; a cor fica com o fornecedor
  // enquanto ele estiver ligado, para as linhas não trocarem de cor
  const [cores, setCores] = useState<Record<string, string>>(() =>
    Object.fromEntries(ultimos.slice(0, INICIAIS).map((f, i) => [f.nome, CORES[i]])),
  )

  function alternar(nome: string) {
    setCores((atual) => {
      if (atual[nome]) {
        const resto = { ...atual }
        delete resto[nome]
        return resto
      }
      const usadas = new Set(Object.values(atual))
      const cor = CORES.find((c) => !usadas.has(c)) ?? CORES[Object.keys(atual).length % CORES.length]
      return { ...atual, [nome]: cor }
    })
  }

  const ligados = ultimos.filter((f) => cores[f.nome])

  return (
    <section className="painel min-w-0">
      <div className="painel-topo">
        <div className="min-w-0">
          <h2 className="painel-titulo">Histórico de preço</h2>
          <p className="truncate text-[12.5px] text-ardosia">
            {insumoNome ?? 'Insumo com mais fornecedores'}
            {unidade && ` · R$/${unidade}`}
          </p>
        </div>
      </div>
      {data.length < 2 ? (
        <p className="flex h-52 items-center justify-center px-6 text-center text-[13.5px] text-ardosia">
          O histórico aparece quando o mesmo insumo tiver cotações em pelo menos duas datas.
        </p>
      ) : (
        <>
          <div className="px-3 pb-2 pt-4">
            <ResponsiveContainer width="100%" height={210}>
              <LineChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid stroke="#e9ece9" vertical={false} />
                <XAxis dataKey="date" tick={EIXO} tickFormatter={diaMes} stroke="#dae0dc" tickLine={false} />
                <YAxis tick={EIXO} tickFormatter={moeda} width={76} stroke="#dae0dc" tickLine={false} axisLine={false} domain={['auto', 'auto']} />
                <Tooltip
                  formatter={(v, nome) => [moeda(v), nomeCurto(String(nome))]}
                  labelFormatter={diaMes}
                  itemSorter={(item) => Number(item.value)}
                  contentStyle={{ fontSize: 12, borderRadius: 8, border: '1px solid #dae0dc', boxShadow: 'none' }}
                />
                {ligados.map((f) => (
                  <Line
                    key={f.nome}
                    type="monotone"
                    dataKey={f.nome}
                    stroke={cores[f.nome]}
                    strokeWidth={1.75}
                    dot={{ r: 2.5 }}
                    activeDot={{ r: 4 }}
                    connectNulls
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>

          <div className="border-t border-linha-2">
            <p className="px-5 pb-1 pt-2.5 text-[11.5px] text-ardosia">
              {ligados.length} de {ultimos.length} no gráfico · clique para mostrar ou esconder
            </p>
            <ul className="max-h-[168px] overflow-y-auto px-2 pb-2">
              {ultimos.map((f) => {
                const cor = cores[f.nome]
                return (
                  <li key={f.nome}>
                    <button
                      type="button"
                      onClick={() => alternar(f.nome)}
                      aria-pressed={Boolean(cor)}
                      title={f.nome}
                      className={`flex w-full min-w-0 items-center gap-2.5 rounded-md px-3 py-1 text-left text-[12.5px] hover:bg-nevoa ${
                        cor ? 'text-grafite' : 'text-ardosia-2'
                      }`}
                    >
                      <span
                        className="h-[3px] w-3.5 shrink-0 rounded-full"
                        style={{ background: cor ?? '#dae0dc' }}
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate">{f.nome}</span>
                      <span className="leitura shrink-0 text-[12px]">{f.preco != null ? moeda(f.preco) : '—'}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        </>
      )}
    </section>
  )
}
