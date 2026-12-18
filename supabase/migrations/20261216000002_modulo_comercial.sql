-- Módulo Comercial (fase 1): tabelas com_, enums, RLS, cadência e visões.
-- Só cria objetos novos: não altera nenhuma tabela existente.

CREATE TYPE com_estagio AS ENUM ('para_abordar','abordado','qualificado','fechado','cancelado');
CREATE TYPE com_etapa AS ENUM ('D0','D3','D7','D14');
CREATE TYPE com_cadencia_status AS ENUM ('pendente_envio','aguardando_resposta');
CREATE TYPE com_canal AS ENUM ('whatsapp','instagram');
CREATE TYPE com_contato_tipo AS ENUM ('dono','atendente','desconhecido');
CREATE TYPE com_motivo AS ENUM ('sem_interesse','sem_resposta','sem_whatsapp','pediu_sair','fora_do_perfil');

-- ── Normalização (usada para achar duplicados) ─────────────────────────────
CREATE FUNCTION com_norm_whats(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN d = '' THEN NULL
    WHEN length(d) IN (10,11) THEN '55' || d
    ELSE d END
  FROM (SELECT regexp_replace(coalesce(v,''), '\D', '', 'g') AS d) x
$$;

CREATE FUNCTION com_norm_insta(v text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT nullif(regexp_replace(regexp_replace(lower(trim(coalesce(v,''))),
    '^(https?://)?(www\.)?instagram\.com/|^@', ''), '[/?].*$', ''), '')
$$;

CREATE FUNCTION com_hoje() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (now() AT TIME ZONE 'America/Sao_Paulo')::date
$$;

-- ── Tabelas ────────────────────────────────────────────────────────────────
CREATE TABLE com_config (
  chave text PRIMARY KEY,
  valor jsonb NOT NULL
);
INSERT INTO com_config VALUES
  ('cadencia_dias', '{"D0":3,"D3":4,"D7":7,"D14":7}'),
  ('teto_diario', '{"whatsapp":15,"instagram":10}'),
  ('alerta_resposta_horas', '24'),
  ('quarentena_dias', '90'),
  ('metas', '{"clientes_mes":2,"abordagens_semana":75,"taxa_resposta":0.08,"taxa_demo":0.30,"taxa_cliente":0.25}');

CREATE TABLE com_lotes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('garimpo','importacao')),
  nicho text,
  cidade text,
  quantidade int NOT NULL DEFAULT 0,
  aprovados int NOT NULL DEFAULT 0,
  criado_por uuid DEFAULT auth.uid(),
  arquivo_bruto text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE com_candidatos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  nicho text,
  cidade text,
  whatsapp text,
  instagram text,
  site text,
  fonte text,
  status text NOT NULL DEFAULT 'novo' CHECK (status IN ('novo','em_auditoria','aprovado','descartado')),
  motivo_descarte text,
  reabordar_apos date,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE com_leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  nicho text,
  cidade text,
  whatsapp text,
  instagram text,
  site text,
  fonte text,
  canal_principal com_canal NOT NULL DEFAULT 'whatsapp',
  decisor_nome text,
  decisor_cargo text,
  contato_tipo com_contato_tipo NOT NULL DEFAULT 'desconhecido',
  s1 boolean NOT NULL DEFAULT false,
  s2 boolean NOT NULL DEFAULT false,
  s3 boolean NOT NULL DEFAULT false,
  s4 boolean NOT NULL DEFAULT false,
  s5 boolean NOT NULL DEFAULT false,
  prioridade text NOT NULL DEFAULT 'B' CHECK (prioridade IN ('A','B','C')),
  estagio com_estagio NOT NULL DEFAULT 'para_abordar',
  cadencia_etapa com_etapa NOT NULL DEFAULT 'D0',
  cadencia_status com_cadencia_status NOT NULL DEFAULT 'pendente_envio',
  diagnostico text,
  proximo_passo text,
  proxima_data date DEFAULT com_hoje(),
  dono uuid DEFAULT auth.uid(),
  numero_validado boolean NOT NULL DEFAULT false,
  auditado boolean NOT NULL DEFAULT true,
  opt_out boolean NOT NULL DEFAULT false,
  respondeu_em timestamptz,
  motivo_cancelamento com_motivo,
  reabordar_apos date,
  candidato_id uuid REFERENCES com_candidatos(id) ON DELETE SET NULL,
  observacoes text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK (estagio <> 'cancelado' OR motivo_cancelamento IS NOT NULL)
);
CREATE UNIQUE INDEX com_leads_whats_uniq ON com_leads (com_norm_whats(whatsapp)) WHERE com_norm_whats(whatsapp) IS NOT NULL;
CREATE UNIQUE INDEX com_leads_insta_uniq ON com_leads (com_norm_insta(instagram)) WHERE com_norm_insta(instagram) IS NOT NULL;

CREATE TABLE com_mensagens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES com_leads(id),
  etapa text NOT NULL CHECK (etapa IN ('D0','D3','D7','D14','resposta')),
  canal com_canal NOT NULL,
  texto text NOT NULL,
  link_abertura text,
  variante text CHECK (variante IN ('A','B')),
  status text NOT NULL DEFAULT 'pronta' CHECK (status IN ('pronta','enviada','descartada')),
  gerada_por text NOT NULL DEFAULT 'pessoa' CHECK (gerada_por IN ('claude','n8n','pessoa')),
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON com_mensagens (lead_id);

CREATE TABLE com_eventos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id uuid NOT NULL REFERENCES com_leads(id),
  tipo text NOT NULL CHECK (tipo IN ('enviado','respondeu','sem_whatsapp','pediu_sair','demo','proposta','ganho','perdido','nota','estagio_alterado')),
  de text,
  para text,
  autor text,
  payload jsonb NOT NULL DEFAULT '{}',
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON com_eventos (lead_id, criado_em);

CREATE TABLE com_notificacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  tipo text NOT NULL,
  titulo text NOT NULL,
  corpo text,
  lead_id uuid REFERENCES com_leads(id),
  lida boolean NOT NULL DEFAULT false,
  criada_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE com_relatorios (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  semana date NOT NULL,
  numeros jsonb NOT NULL DEFAULT '{}',
  leitura_por_nicho_e_sinal text,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE FUNCTION com_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.atualizado_em := now(); RETURN NEW; END $$;
CREATE TRIGGER com_leads_touch BEFORE UPDATE ON com_leads FOR EACH ROW EXECUTE FUNCTION com_touch();

-- ── Permissões: comercial = admin ou operador ──────────────────────────────
CREATE FUNCTION com_is_comercial() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text IN ('admin','operador'))
$$;
CREATE FUNCTION com_is_admin() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role::text = 'admin')
$$;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['com_config','com_lotes','com_candidatos','com_leads','com_mensagens','com_eventos','com_notificacoes','com_relatorios'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON %I FROM anon', t);
    EXECUTE format('CREATE POLICY ler ON %I FOR SELECT TO authenticated USING (com_is_comercial())', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['com_candidatos','com_leads','com_mensagens','com_notificacoes'] LOOP
    EXECUTE format('CREATE POLICY inserir ON %I FOR INSERT TO authenticated WITH CHECK (com_is_comercial())', t);
    EXECUTE format('CREATE POLICY alterar ON %I FOR UPDATE TO authenticated USING (com_is_comercial()) WITH CHECK (com_is_comercial())', t);
  END LOOP;
END $$;
-- Eventos são imutáveis: só insert e select.
CREATE POLICY inserir ON com_eventos FOR INSERT TO authenticated WITH CHECK (com_is_comercial());
REVOKE UPDATE, DELETE, TRUNCATE ON com_eventos FROM authenticated;
CREATE POLICY inserir ON com_lotes FOR INSERT TO authenticated WITH CHECK (com_is_comercial());
CREATE POLICY admin_tudo ON com_config FOR ALL TO authenticated USING (com_is_admin()) WITH CHECK (com_is_admin());
CREATE POLICY admin_tudo ON com_relatorios FOR ALL TO authenticated USING (com_is_admin()) WITH CHECK (com_is_admin());

-- ── Cadência e ações do lead (uma operação: evento + lead) ─────────────────
-- acao: enviado, respondeu, sem_whatsapp, pediu_sair, qualificar, demo,
--       proposta, ganho, cancelar (com motivo), nota
CREATE FUNCTION com_acao(p_lead uuid, p_acao text, p_motivo com_motivo DEFAULT NULL, p_nota text DEFAULT NULL)
RETURNS com_leads LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  l com_leads;
  antes com_estagio;
  etapa_antes com_etapa;
  dias jsonb;
  quarentena int;
  quem text;
  evento text := p_acao;
  motivo com_motivo := p_motivo;
BEGIN
  SELECT * INTO l FROM com_leads WHERE id = p_lead FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Lead não encontrado ou sem permissão.'; END IF;
  antes := l.estagio;
  etapa_antes := l.cadencia_etapa;
  SELECT valor INTO dias FROM com_config WHERE chave = 'cadencia_dias';
  SELECT (valor #>> '{}')::int INTO quarentena FROM com_config WHERE chave = 'quarentena_dias';
  SELECT coalesce(full_name, email) INTO quem FROM profiles WHERE id = auth.uid();

  IF p_acao <> 'nota' AND l.estagio IN ('fechado','cancelado') THEN
    RAISE EXCEPTION 'Este lead já está encerrado.';
  END IF;

  IF p_acao = 'enviado' THEN
    IF l.opt_out THEN RAISE EXCEPTION 'Este contato pediu para sair.'; END IF;
    IF l.estagio = 'qualificado' OR l.respondeu_em IS NOT NULL THEN
      RAISE EXCEPTION 'A cadência está pausada: o lead já respondeu.';
    END IF;
    IF EXISTS (SELECT 1 FROM com_eventos WHERE lead_id = p_lead AND tipo = 'enviado'
               AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date = com_hoje()) THEN
      RAISE EXCEPTION 'Envio já marcado hoje.';
    END IF;
    IF l.cadencia_etapa = 'D14' AND EXISTS (SELECT 1 FROM com_eventos WHERE lead_id = p_lead AND tipo = 'enviado' AND payload->>'etapa' = 'D14') THEN
      RAISE EXCEPTION 'A cadência deste lead já terminou.';
    END IF;
    UPDATE com_mensagens SET status = 'enviada' WHERE lead_id = p_lead AND etapa = l.cadencia_etapa::text AND status = 'pronta';
    l.estagio := 'abordado';
    l.cadencia_status := 'aguardando_resposta';
    l.proxima_data := com_hoje() + (dias ->> l.cadencia_etapa::text)::int;
    -- Contato só com a recepção: cadência curta (D0 e D3).
    l.cadencia_etapa := CASE l.cadencia_etapa
      WHEN 'D0' THEN 'D3'
      WHEN 'D3' THEN CASE WHEN l.contato_tipo = 'atendente' THEN 'D3' ELSE 'D7' END
      WHEN 'D7' THEN 'D14'
      ELSE 'D14' END::com_etapa;

  ELSIF p_acao = 'respondeu' THEN
    l.respondeu_em := now();
    IF l.estagio = 'para_abordar' THEN l.estagio := 'abordado'; END IF;

  ELSIF p_acao = 'sem_whatsapp' THEN
    IF com_norm_insta(l.instagram) IS NOT NULL AND l.canal_principal = 'whatsapp' THEN
      l.canal_principal := 'instagram';
    ELSE
      l.estagio := 'cancelado'; motivo := 'sem_whatsapp';
    END IF;

  ELSIF p_acao = 'pediu_sair' THEN
    l.opt_out := true; l.estagio := 'cancelado'; motivo := 'pediu_sair';

  ELSIF p_acao IN ('qualificar','demo','proposta') THEN
    l.estagio := 'qualificado';
    IF p_acao = 'qualificar' THEN evento := 'estagio_alterado'; END IF;

  ELSIF p_acao = 'ganho' THEN
    l.estagio := 'fechado';

  ELSIF p_acao = 'cancelar' THEN
    IF motivo IS NULL THEN RAISE EXCEPTION 'Informe o motivo do cancelamento.'; END IF;
    l.estagio := 'cancelado'; evento := 'perdido';
    IF motivo = 'pediu_sair' THEN l.opt_out := true; END IF;

  ELSIF p_acao = 'nota' THEN
    IF coalesce(trim(p_nota), '') = '' THEN RAISE EXCEPTION 'A nota está vazia.'; END IF;

  ELSE
    RAISE EXCEPTION 'Ação desconhecida: %', p_acao;
  END IF;

  IF l.estagio = 'cancelado' AND antes <> 'cancelado' THEN
    l.motivo_cancelamento := motivo;
    l.reabordar_apos := com_hoje() + quarentena;
  END IF;
  IF l.estagio IN ('fechado','cancelado','qualificado') THEN l.proxima_data := NULL; END IF;

  UPDATE com_leads SET
    estagio = l.estagio, cadencia_etapa = l.cadencia_etapa, cadencia_status = l.cadencia_status,
    proxima_data = l.proxima_data, canal_principal = l.canal_principal, respondeu_em = l.respondeu_em,
    opt_out = l.opt_out, motivo_cancelamento = l.motivo_cancelamento, reabordar_apos = l.reabordar_apos
  WHERE id = p_lead RETURNING * INTO l;

  INSERT INTO com_eventos (lead_id, tipo, de, para, autor, payload)
  VALUES (p_lead, evento, antes::text, l.estagio::text, quem,
    jsonb_strip_nulls(jsonb_build_object(
      'etapa', CASE WHEN p_acao = 'enviado' THEN etapa_antes END,
      'motivo', motivo, 'nota', nullif(trim(coalesce(p_nota,'')), ''))));
  RETURN l;
END $$;

-- Cancela quem terminou a cadência sem responder e já passou do prazo de espera.
CREATE FUNCTION com_encerrar_cadencias() RETURNS int LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE r record; n int := 0;
BEGIN
  FOR r IN
    SELECT l.id FROM com_leads l
    WHERE l.estagio = 'abordado' AND l.respondeu_em IS NULL AND l.proxima_data <= com_hoje()
      AND EXISTS (SELECT 1 FROM com_eventos e WHERE e.lead_id = l.id AND e.tipo = 'enviado'
        AND e.payload->>'etapa' = CASE WHEN l.contato_tipo = 'atendente' THEN 'D3' ELSE 'D14' END)
  LOOP
    PERFORM com_acao(r.id, 'cancelar', 'sem_resposta');
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

-- ── Importação de lote auditado ────────────────────────────────────────────
CREATE FUNCTION com_importar_leads(p_leads jsonb, p_arquivo text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE
  item jsonb; novo com_leads; lote uuid; cand uuid;
  w text; i text; ok int := 0; pulados int := 0; total int := jsonb_array_length(p_leads);
BEGIN
  INSERT INTO com_lotes (tipo, nicho, cidade, quantidade, arquivo_bruto)
  VALUES ('importacao', p_leads->0->>'nicho', p_leads->0->>'cidade', total, p_arquivo)
  RETURNING id INTO lote;

  FOR item IN SELECT * FROM jsonb_array_elements(p_leads) LOOP
    w := com_norm_whats(item->>'whatsapp');
    i := com_norm_insta(item->>'instagram');
    -- Sem canal, duplicado ou em quarentena: não entra.
    IF coalesce(trim(item->>'nome'), '') = '' OR (w IS NULL AND i IS NULL)
       OR EXISTS (SELECT 1 FROM com_leads WHERE com_norm_whats(whatsapp) = w OR com_norm_insta(instagram) = i)
       OR EXISTS (SELECT 1 FROM com_candidatos WHERE reabordar_apos > com_hoje()
                  AND (com_norm_whats(whatsapp) = w OR com_norm_insta(instagram) = i)) THEN
      pulados := pulados + 1; CONTINUE;
    END IF;

    SELECT id INTO cand FROM com_candidatos WHERE com_norm_whats(whatsapp) = w OR com_norm_insta(instagram) = i LIMIT 1;

    INSERT INTO com_leads (nome, nicho, cidade, whatsapp, instagram, site, fonte, canal_principal,
      decisor_nome, decisor_cargo, contato_tipo, s1, s2, s3, s4, s5, prioridade, diagnostico, observacoes, candidato_id)
    VALUES (trim(item->>'nome'), item->>'nicho', item->>'cidade', w, i, item->>'site', item->>'fonte',
      coalesce(nullif(item->>'canal_principal',''), CASE WHEN w IS NULL THEN 'instagram' ELSE 'whatsapp' END)::com_canal,
      item->>'decisor_nome', item->>'decisor_cargo',
      coalesce(nullif(item->>'contato_tipo',''), 'desconhecido')::com_contato_tipo,
      coalesce((item->>'s1')::boolean, false), coalesce((item->>'s2')::boolean, false),
      coalesce((item->>'s3')::boolean, false), coalesce((item->>'s4')::boolean, false),
      coalesce((item->>'s5')::boolean, false),
      coalesce(nullif(upper(item->>'prioridade'),''), 'B'), item->>'diagnostico', item->>'observacoes', cand)
    RETURNING * INTO novo;

    IF coalesce(trim(item->>'texto_d0'), '') <> '' THEN
      INSERT INTO com_mensagens (lead_id, etapa, canal, texto, variante, gerada_por)
      VALUES (novo.id, 'D0', novo.canal_principal, item->>'texto_d0', nullif(upper(item->>'variante'),''), 'claude');
    END IF;
    IF cand IS NOT NULL THEN UPDATE com_candidatos SET status = 'aprovado' WHERE id = cand; END IF;
    ok := ok + 1;
  END LOOP;

  UPDATE com_lotes SET aprovados = ok WHERE id = lote;
  RETURN jsonb_build_object('importados', ok, 'pulados', pulados);
END $$;
-- O usuário comercial precisa registrar o total aprovado do próprio lote.
CREATE POLICY alterar_proprio ON com_lotes FOR UPDATE TO authenticated
  USING (criado_por = auth.uid() AND com_is_comercial()) WITH CHECK (criado_por = auth.uid());

-- ── Visões ─────────────────────────────────────────────────────────────────
CREATE VIEW com_fila_hoje WITH (security_invoker = true) AS
WITH vencidos AS (
  SELECT l.*, row_number() OVER (PARTITION BY canal_principal
           ORDER BY (estagio = 'abordado') DESC, proxima_data, prioridade, criado_em) AS posicao
  FROM com_leads l
  WHERE estagio IN ('para_abordar','abordado') AND NOT opt_out AND respondeu_em IS NULL
    AND proxima_data <= com_hoje()
    AND NOT EXISTS (SELECT 1 FROM com_eventos e WHERE e.lead_id = l.id AND e.tipo = 'enviado'
          AND e.payload->>'etapa' = CASE WHEN l.contato_tipo = 'atendente' THEN 'D3' ELSE 'D14' END)
), enviados AS (
  SELECT l.canal_principal, count(*) AS n FROM com_eventos e JOIN com_leads l ON l.id = e.lead_id
  WHERE e.tipo = 'enviado' AND (e.criado_em AT TIME ZONE 'America/Sao_Paulo')::date = com_hoje()
  GROUP BY 1
)
SELECT v.* FROM vencidos v
LEFT JOIN enviados en USING (canal_principal)
WHERE v.posicao <= (SELECT (valor ->> v.canal_principal::text)::int FROM com_config WHERE chave = 'teto_diario') - coalesce(en.n, 0);

CREATE VIEW com_funil_semana WITH (security_invoker = true) AS
SELECT date_trunc('week', criado_em AT TIME ZONE 'America/Sao_Paulo')::date AS semana,
  count(*) FILTER (WHERE tipo = 'enviado' AND payload->>'etapa' = 'D0') AS abordagens,
  count(DISTINCT lead_id) FILTER (WHERE tipo = 'respondeu') AS respostas,
  count(DISTINCT lead_id) FILTER (WHERE tipo = 'demo') AS demos,
  count(DISTINCT lead_id) FILTER (WHERE tipo = 'proposta') AS propostas,
  count(DISTINCT lead_id) FILTER (WHERE tipo = 'ganho') AS ganhos
FROM com_eventos GROUP BY 1;

CREATE VIEW com_metricas WITH (security_invoker = true) AS
SELECT f.*,
  round(f.respostas::numeric / nullif(f.abordagens, 0), 4) AS taxa_resposta,
  (SELECT (valor ->> 'taxa_resposta')::numeric FROM com_config WHERE chave = 'metas') AS meta_taxa_resposta,
  (SELECT (valor ->> 'abordagens_semana')::int FROM com_config WHERE chave = 'metas') AS meta_abordagens
FROM com_funil_semana f;

REVOKE ALL ON com_fila_hoje, com_funil_semana, com_metricas FROM anon;
