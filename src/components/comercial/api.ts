import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// As tabelas com_ ainda não estão nos tipos gerados do Supabase.
export const db = supabase as unknown as SupabaseClient;

export const ESTAGIOS = {
  para_abordar: "Para abordar",
  abordado: "Abordado",
  qualificado: "Qualificado",
  fechado: "Fechado",
  cancelado: "Cancelado",
} as const;

export const MOTIVOS = {
  sem_interesse: "Sem interesse",
  sem_resposta: "Sem resposta",
  sem_whatsapp: "Sem WhatsApp",
  pediu_sair: "Pediu para sair",
  fora_do_perfil: "Fora do perfil",
} as const;

export const EVENTOS: Record<string, string> = {
  enviado: "Mensagem enviada", respondeu: "Respondeu", sem_whatsapp: "Sem WhatsApp",
  pediu_sair: "Pediu para sair", demo: "Demo marcada", proposta: "Proposta registrada",
  ganho: "Fechado", perdido: "Cancelado", nota: "Nota", estagio_alterado: "Qualificado",
};

export interface Lead {
  id: string; nome: string; nicho: string | null; cidade: string | null;
  whatsapp: string | null; instagram: string | null; site: string | null; fonte: string | null;
  canal_principal: "whatsapp" | "instagram";
  decisor_nome: string | null; decisor_cargo: string | null;
  contato_tipo: "dono" | "atendente" | "desconhecido";
  s1: boolean; s2: boolean; s3: boolean; s4: boolean; s5: boolean;
  prioridade: "A" | "B" | "C";
  estagio: keyof typeof ESTAGIOS;
  cadencia_etapa: "D0" | "D3" | "D7" | "D14";
  diagnostico: string | null; observacoes: string | null;
  proxima_data: string | null; respondeu_em: string | null;
  motivo_cancelamento: keyof typeof MOTIVOS | null;
  opt_out: boolean; criado_em: string;
}

export interface Mensagem {
  id: string; etapa: string; canal: "whatsapp" | "instagram"; texto: string;
  variante: string | null; status: string;
}

export interface Evento {
  id: string; tipo: string; autor: string | null; criado_em: string;
  payload: { etapa?: string; motivo?: keyof typeof MOTIVOS; nota?: string };
}

export interface Candidato {
  id: string; nome: string; nicho: string | null; cidade: string | null;
  whatsapp: string | null; instagram: string | null; site: string | null; fonte: string | null;
  status: "novo" | "em_auditoria" | "aprovado" | "descartado";
  motivo_descarte: string | null; reabordar_apos: string | null;
  porte: string | null; prioridade: "alta" | "media" | "baixa" | null; oportunidade: string | null;
  servico_sugerido: string | null; mensagem_sugerida: string | null; analisado_em: string | null;
}

export async function unwrap<T>(query: PromiseLike<{ data: unknown; error: { message: string } | null }>) {
  const { data, error } = await query;
  if (error) throw new Error(error.message);
  return data as T;
}

// Mesmas regras de com_norm_whats e com_norm_insta no banco.
export const normWhats = (v?: string | null) => {
  const d = (v ?? "").replace(/\D/g, "");
  if (!d) return null;
  return d.length === 10 || d.length === 11 ? `55${d}` : d;
};
export const normInsta = (v?: string | null) =>
  (v ?? "").trim().toLowerCase().replace(/^(https?:\/\/)?(www\.)?instagram\.com\/|^@/, "").replace(/[/?].*$/, "") || null;

export function linkAbertura(lead: Pick<Lead, "whatsapp" | "instagram">, canal: "whatsapp" | "instagram", texto = "") {
  if (canal === "whatsapp") {
    const n = normWhats(lead.whatsapp);
    return n ? `https://wa.me/${n}${texto ? `?text=${encodeURIComponent(texto)}` : ""}` : null;
  }
  const u = normInsta(lead.instagram);
  return u ? `https://instagram.com/${u}` : null;
}

export const dataBR = (v: string | null) =>
  v ? new Date(v.length === 10 ? `${v}T12:00:00` : v).toLocaleDateString("pt-BR") : "—";
