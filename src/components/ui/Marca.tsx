import Image from 'next/image'

// Proporção do desenho em public/marca/officinal.svg (vetor do arquivo da marca)
const PROPORCAO = 373.1 / 122.3

// Logo da farmácia; "Compras" ao lado identifica o sistema onde não há outro
// rótulo por perto (no menu lateral o grupo "Compras" já vem logo abaixo).
export function Marca({ altura = 34, nome = true }: { altura?: number; nome?: boolean }) {
  const grande = altura >= 56
  return (
    <span className={`inline-flex items-center ${grande ? 'gap-4' : 'gap-3'}`}>
      <Image
        src="/marca/officinal.svg"
        alt="Farmácia Officinal"
        width={Math.round(altura * PROPORCAO)}
        height={altura}
        loading="eager"
        unoptimized
      />
      {nome && (
        <span
          className={`rotulo border-l border-linha leading-none ${grande ? 'py-2 pl-4 text-[12px]' : 'py-1.5 pl-3 text-[10px]'}`}
        >
          Compras
        </span>
      )}
    </span>
  )
}
