-- Análise de oportunidade por candidato (preenchida pelo fluxo n8n "Comercial · Oportunidade (IA)").
ALTER TABLE com_candidatos
  ADD COLUMN IF NOT EXISTS porte text,
  ADD COLUMN IF NOT EXISTS prioridade text CHECK (prioridade IN ('alta','media','baixa')),
  ADD COLUMN IF NOT EXISTS oportunidade text,
  ADD COLUMN IF NOT EXISTS servico_sugerido text,
  ADD COLUMN IF NOT EXISTS mensagem_sugerida text,
  ADD COLUMN IF NOT EXISTS sinais jsonb,
  ADD COLUMN IF NOT EXISTS analisado_em timestamptz;

CREATE INDEX IF NOT EXISTS com_candidatos_pendente_analise ON com_candidatos (criado_em) WHERE analisado_em IS NULL;
