-- Funil simplificado: Para abordar > Abordado > Qualificado > Fechado | Cancelado.
-- Criar contrato leva o negócio a "Qualificado"; contrato assinado, a "Fechado" (cliente).
CREATE OR REPLACE FUNCTION public.trg_contract_moves_deal()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.client_id IS NULL THEN RETURN NULL; END IF;

  IF NEW.status = 'signed' THEN
    UPDATE clients
    SET pipeline_stage = 'cliente',
        became_client_at = coalesce(became_client_at, now())
    WHERE id = NEW.client_id
      AND coalesce(pipeline_stage, 'prospeccao') IN ('prospeccao', 'abordado', 'qualificacao', 'proposta', 'contrato');
  ELSE
    UPDATE clients
    SET pipeline_stage = 'qualificacao'
    WHERE id = NEW.client_id
      AND coalesce(pipeline_stage, 'prospeccao') IN ('prospeccao', 'abordado');
  END IF;
  RETURN NULL;
END;
$$;
