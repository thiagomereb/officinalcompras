-- Logins administradores: só eles veem a lista de logins e definem a unidade
-- de cada um. Quem é administrador fica só no banco (os e-mails não vão para
-- o repositório); a marcação é feita direto na tabela.
ALTER TABLE public.usuarios_unidade
  ADD COLUMN IF NOT EXISTS admin boolean NOT NULL DEFAULT false;

-- O login atual é administrador? SECURITY DEFINER: lê a tabela sem passar pelas
-- políticas dela, senão a política que chama esta função entraria em laço.
CREATE OR REPLACE FUNCTION public.login_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce((SELECT admin FROM public.usuarios_unidade WHERE user_id = auth.uid()), false)
$$;

REVOKE EXECUTE ON FUNCTION public.login_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.login_admin() TO authenticated;

-- Antes qualquer login lia e alterava todas as linhas. Agora cada um lê a sua,
-- e só administrador lê as dos outros e altera unidade. As linhas nascem pelo
-- gatilho registrar_usuario (SECURITY DEFINER) e somem junto com o login
-- (ON DELETE CASCADE), então não há política de inclusão nem de exclusão.
DROP POLICY IF EXISTS "Authenticated full access" ON public.usuarios_unidade;
DROP POLICY IF EXISTS "Le a propria linha ou admin" ON public.usuarios_unidade;
DROP POLICY IF EXISTS "Admin altera" ON public.usuarios_unidade;

CREATE POLICY "Le a propria linha ou admin" ON public.usuarios_unidade
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.login_admin());

CREATE POLICY "Admin altera" ON public.usuarios_unidade
  FOR UPDATE TO authenticated
  USING (public.login_admin())
  WITH CHECK (public.login_admin());
