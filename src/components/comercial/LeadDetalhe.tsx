import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { db, unwrap, dataBR, linkAbertura, ESTAGIOS, EVENTOS, MOTIVOS, type Lead, type Mensagem, type Evento } from "./api";

const SINAIS = ["s1", "s2", "s3", "s4", "s5"] as const;

export function LeadDetalhe({ id, onBack }: { id: string; onBack: () => void }) {
  const qc = useQueryClient();
  const [nota, setNota] = useState("");
  const [texto, setTexto] = useState("");

  const { data: lead } = useQuery({
    queryKey: ["com", "lead", id],
    queryFn: () => unwrap<Lead>(db.from("com_leads").select("*").eq("id", id).single()),
  });
  const { data: mensagens = [] } = useQuery({
    queryKey: ["com", "mensagens", id],
    queryFn: () => unwrap<Mensagem[]>(db.from("com_mensagens").select("*").eq("lead_id", id).order("criado_em")),
  });
  const { data: eventos = [] } = useQuery({
    queryKey: ["com", "eventos", id],
    queryFn: () => unwrap<Evento[]>(db.from("com_eventos").select("*").eq("lead_id", id).order("criado_em", { ascending: false })),
  });

  const atualizar = () => qc.invalidateQueries({ queryKey: ["com"] });

  const acao = useMutation({
    mutationFn: (p: { p_acao: string; p_motivo?: string; p_nota?: string }) =>
      unwrap(db.rpc("com_acao", { p_lead: id, ...p })),
    onSuccess: (_, p) => { if (p.p_acao === "nota") setNota(""); atualizar(); toast.success("Registrado."); },
    onError: (e: Error) => toast.error(e.message),
  });

  const salvarTexto = useMutation({
    mutationFn: () => unwrap(db.from("com_mensagens").insert({
      lead_id: id, etapa: lead!.cadencia_etapa, canal: lead!.canal_principal, texto: texto.trim(),
    })),
    onSuccess: () => { setTexto(""); atualizar(); },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!lead) return <p className="text-sm text-muted-foreground">Carregando…</p>;

  const encerrado = lead.estagio === "fechado" || lead.estagio === "cancelado";
  const emCadencia = !encerrado && lead.estagio !== "qualificado" && !lead.respondeu_em;
  const copiar = (t: string) => navigator.clipboard.writeText(t).then(() => toast.success("Texto copiado."));
  const link = linkAbertura(lead, lead.canal_principal);

  return (
    <div className="space-y-4">
      <button onClick={onBack} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="w-4 h-4" /> Leads
      </button>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold">{lead.nome}</h2>
            <p className="text-sm text-muted-foreground">
              {[lead.nicho, lead.cidade, `Prioridade ${lead.prioridade}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="font-medium text-primary">{ESTAGIOS[lead.estagio]}</p>
            <p className="text-xs text-muted-foreground">
              {lead.motivo_cancelamento ? MOTIVOS[lead.motivo_cancelamento]
                : lead.proxima_data ? `Próximo: ${lead.cadencia_etapa} em ${dataBR(lead.proxima_data)}` : ""}
            </p>
          </div>
        </div>
        <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-sm">
          {[
            ["Canal", lead.canal_principal],
            ["WhatsApp", lead.whatsapp],
            ["Instagram", lead.instagram && `@${lead.instagram}`],
            ["Site", lead.site],
            ["Decisor", [lead.decisor_nome, lead.decisor_cargo].filter(Boolean).join(", ")],
            ["Contato", lead.contato_tipo],
            ["Fonte", lead.fonte],
            ["Sinais", SINAIS.filter((s) => lead[s]).map((s) => s.toUpperCase()).join(", ")],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-2"><dt className="text-muted-foreground">{k}:</dt><dd className="break-all">{v || "—"}</dd></div>
          ))}
        </dl>
        {lead.diagnostico && <p className="text-sm whitespace-pre-wrap border-t border-border pt-3">{lead.diagnostico}</p>}
        {link && (
          <Button variant="outline" size="sm" asChild>
            <a href={link} target="_blank" rel="noreferrer"><ExternalLink className="w-4 h-4 mr-1.5" />Abrir conversa</a>
          </Button>
        )}
      </div>

      {!encerrado && (
        <div className="flex flex-wrap gap-2">
          {emCadencia && <Button onClick={() => acao.mutate({ p_acao: "enviado" })} disabled={acao.isPending}>Enviei ({lead.cadencia_etapa})</Button>}
          {!lead.respondeu_em && <Button variant="secondary" onClick={() => acao.mutate({ p_acao: "respondeu" })} disabled={acao.isPending}>Respondeu</Button>}
          {lead.estagio !== "qualificado" && <Button variant="outline" onClick={() => acao.mutate({ p_acao: "qualificar" })}>Qualificar</Button>}
          <Button variant="outline" onClick={() => acao.mutate({ p_acao: "demo" })}>Marcar demo</Button>
          <Button variant="outline" onClick={() => acao.mutate({ p_acao: "proposta" })}>Registrar proposta</Button>
          <Button variant="outline" onClick={() => acao.mutate({ p_acao: "ganho" })}>Fechar</Button>
          {emCadencia && <Button variant="ghost" onClick={() => acao.mutate({ p_acao: "sem_whatsapp" })}>Sem WhatsApp</Button>}
          <Select value="" onValueChange={(m) => {
            if (window.confirm(`Cancelar este lead: ${MOTIVOS[m as keyof typeof MOTIVOS]}?`)) acao.mutate({ p_acao: "cancelar", p_motivo: m });
          }}>
            <SelectTrigger className="w-44"><SelectValue placeholder="Cancelar…" /></SelectTrigger>
            <SelectContent>
              {Object.entries(MOTIVOS).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      )}

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-sm">Textos</h3>
        {mensagens.map((m) => (
          <div key={m.id} className="border border-border rounded-lg p-3 space-y-2">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>{m.etapa} · {m.canal}{m.variante ? ` · variante ${m.variante}` : ""} · {m.status}</span>
              <span className="flex gap-3">
                <button onClick={() => copiar(m.texto)} className="flex items-center gap-1 hover:text-foreground"><Copy className="w-3 h-3" />Copiar texto</button>
                {linkAbertura(lead, m.canal, m.texto) && (
                  <a href={linkAbertura(lead, m.canal, m.texto)!} target="_blank" rel="noreferrer" className="flex items-center gap-1 hover:text-foreground">
                    <ExternalLink className="w-3 h-3" />Abrir
                  </a>
                )}
              </span>
            </div>
            <p className="text-sm whitespace-pre-wrap">{m.texto}</p>
          </div>
        ))}
        {emCadencia && (
          <div className="space-y-2">
            <Textarea value={texto} onChange={(e) => setTexto(e.target.value)} placeholder={`Novo texto para ${lead.cadencia_etapa}`} />
            <Button size="sm" variant="outline" disabled={!texto.trim() || salvarTexto.isPending} onClick={() => salvarTexto.mutate()}>Salvar texto</Button>
          </div>
        )}
      </div>

      <div className="bg-card border border-border rounded-xl p-5 space-y-3">
        <h3 className="font-semibold text-sm">Linha do tempo</h3>
        <div className="flex gap-2 items-start">
          <Textarea value={nota} onChange={(e) => setNota(e.target.value)} placeholder="Adicionar nota" className="min-h-[44px]" />
          <Button variant="outline" disabled={!nota.trim() || acao.isPending} onClick={() => acao.mutate({ p_acao: "nota", p_nota: nota })}>Salvar</Button>
        </div>
        {eventos.map((e) => (
          <div key={e.id} className="text-sm border-l-2 border-border pl-3">
            <p>{EVENTOS[e.tipo] ?? e.tipo}{e.payload.etapa ? ` (${e.payload.etapa})` : ""}{e.payload.motivo ? `: ${MOTIVOS[e.payload.motivo]}` : ""}</p>
            {e.payload.nota && <p className="text-muted-foreground whitespace-pre-wrap">{e.payload.nota}</p>}
            <p className="text-xs text-muted-foreground">{new Date(e.criado_em).toLocaleString("pt-BR")}{e.autor ? ` · ${e.autor}` : ""}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
