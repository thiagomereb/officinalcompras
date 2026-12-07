-- Coluna OBSERVAÇÃO do relatório de cotação do ERP (ex.: "URGENTE"). A leitura
-- do PDF já trazia o texto, mas ele não era gravado: agora fica em cada produto
-- e o produto urgente aparece em vermelho na cotação própria e no mapa.
ALTER TABLE public.cotacao_propria_itens
  ADD COLUMN IF NOT EXISTS observacao text;

-- A importação passa a gravar a observação de cada linha (o resto, igual à 30)
CREATE OR REPLACE FUNCTION public.importar_cotacao_propria(p_cotacao jsonb, p_itens jsonb)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_id      uuid;
  v_item    jsonb;
  v_ordem   bigint;
  v_insumo  uuid;
  v_codigo  text;
  v_unidade text := public.unidade_farmacia(p_cotacao ->> 'unidade');
BEGIN
  IF EXISTS (SELECT 1 FROM public.cotacoes_proprias WHERE numero = p_cotacao ->> 'numero') THEN
    RAISE EXCEPTION 'A cotação % já foi importada.', p_cotacao ->> 'numero' USING ERRCODE = 'unique_violation';
  END IF;

  INSERT INTO public.cotacoes_proprias (numero, unidade, emitida_em, arquivo_url, arquivo_nome, importada_por)
  VALUES (
    p_cotacao ->> 'numero',
    nullif(p_cotacao ->> 'unidade', ''),
    (p_cotacao ->> 'emitida_em')::timestamptz,
    p_cotacao ->> 'arquivo_url',
    p_cotacao ->> 'arquivo_nome',
    coalesce(auth.jwt() ->> 'email', 'não identificado')
  )
  RETURNING id INTO v_id;

  FOR v_item, v_ordem IN SELECT value, ordinality FROM jsonb_array_elements(p_itens) WITH ORDINALITY LOOP
    v_insumo := NULL;
    v_codigo := v_item ->> 'codigo';

    IF v_unidade = 'goiania' THEN
      SELECT id INTO v_insumo FROM public.insumos WHERE codigo_goiania = v_codigo;
    ELSIF v_unidade = 'rio_verde' THEN
      SELECT id INTO v_insumo FROM public.insumos WHERE codigo_rio_verde = v_codigo;
    END IF;

    IF v_insumo IS NULL THEN
      SELECT id INTO v_insumo FROM public.insumos
      WHERE upper(trim(nome_padrao)) = upper(trim(v_item ->> 'nome'))
      LIMIT 1;

      IF v_insumo IS NULL THEN
        SELECT insumo_id INTO v_insumo FROM public.insumo_sinonimos
        WHERE upper(trim(sinonimo)) = upper(trim(v_item ->> 'nome'))
        LIMIT 1;
      END IF;

      IF v_insumo IS NULL THEN
        INSERT INTO public.insumos (nome_padrao, unidade_padrao)
        VALUES (v_item ->> 'nome', v_item ->> 'unidade')
        RETURNING id INTO v_insumo;
      END IF;

      IF v_unidade = 'goiania' THEN
        UPDATE public.insumos SET codigo_goiania = v_codigo
        WHERE id = v_insumo AND codigo_goiania IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.insumos WHERE codigo_goiania = v_codigo);
      ELSIF v_unidade = 'rio_verde' THEN
        UPDATE public.insumos SET codigo_rio_verde = v_codigo
        WHERE id = v_insumo AND codigo_rio_verde IS NULL
          AND NOT EXISTS (SELECT 1 FROM public.insumos WHERE codigo_rio_verde = v_codigo);
      END IF;
    END IF;

    INSERT INTO public.cotacao_propria_itens
      (cotacao_propria_id, ordem, codigo, ean, nome, teor, quantidade, unidade, insumo_id, observacao)
    VALUES (
      v_id,
      v_ordem,
      v_codigo,
      nullif(v_item ->> 'ean', ''),
      v_item ->> 'nome',
      (v_item ->> 'teor')::numeric,
      (v_item ->> 'quantidade')::numeric,
      v_item ->> 'unidade',
      v_insumo,
      nullif(trim(v_item ->> 'observacao'), '')
    );
  END LOOP;

  RETURN v_id;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.importar_cotacao_propria(jsonb, jsonb) FROM PUBLIC;
REVOKE EXECUTE ON FUNCTION public.importar_cotacao_propria(jsonb, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.importar_cotacao_propria(jsonb, jsonb) TO authenticated;
