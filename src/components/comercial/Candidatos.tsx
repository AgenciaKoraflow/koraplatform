import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { db, unwrap, type Candidato } from "./api";

export function Candidatos() {
  const qc = useQueryClient();
  const [verTodos, setVerTodos] = useState(false);
  const { data: todos = [], isLoading } = useQuery({
    queryKey: ["com", "candidatos"],
    queryFn: () => unwrap<Candidato[]>(db.from("com_candidatos").select("*").order("criado_em", { ascending: false })),
  });

  const revisar = useMutation({
    mutationFn: ({ id, ...dados }: Partial<Candidato> & { id: string }) =>
      unwrap(db.from("com_candidatos").update(dados).eq("id", id)),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["com", "candidatos"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const descartar = (id: string) => {
    const motivo = window.prompt("Motivo do descarte:")?.trim();
    if (motivo) revisar.mutate({ id, status: "descartado", motivo_descarte: motivo });
  };

  const fontes = [...new Set(todos.map((c) => c.fonte || "sem fonte"))].map((fonte) => {
    const revisados = todos.filter((c) => (c.fonte || "sem fonte") === fonte && ["aprovado", "descartado"].includes(c.status));
    const aprovados = revisados.filter((c) => c.status === "aprovado").length;
    return { fonte, taxa: revisados.length ? `${Math.round((aprovados / revisados.length) * 100)}%` : "—", revisados: revisados.length };
  });
  const peso = { alta: 0, media: 1, baixa: 2 } as const;
  const lista = (verTodos ? todos : todos.filter((c) => c.status === "novo" || c.status === "em_auditoria"))
    .slice().sort((a, b) => (a.prioridade ? peso[a.prioridade] : 3) - (b.prioridade ? peso[b.prioridade] : 3));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center justify-between">
        <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
          {fontes.map((f) => (
            <span key={f.fonte} className="border border-border rounded-md px-2 py-1">{f.fonte}: {f.taxa} aprovados ({f.revisados} revisados)</span>
          ))}
        </div>
        <Button variant="outline" size="sm" onClick={() => setVerTodos(!verTodos)}>{verTodos ? "Só pendentes" : "Ver todos"}</Button>
      </div>
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {!lista.length && <p className="p-10 text-center text-sm text-muted-foreground">{isLoading ? "Carregando…" : "Nenhum candidato. O garimpo (fase 3) preenche esta lista."}</p>}
        {lista.map((c) => (
          <div key={c.id} className="px-4 py-3 flex flex-wrap gap-3 items-center">
            <div className="flex-1 min-w-[200px]">
              <p className="text-sm font-medium">{c.nome}</p>
              <p className="text-xs text-muted-foreground">{[c.nicho, c.cidade, c.whatsapp, c.instagram, c.fonte].filter(Boolean).join(" · ")}</p>
              {c.motivo_descarte && <p className="text-xs text-muted-foreground">Descartado: {c.motivo_descarte}</p>}
              {c.oportunidade && (
                <div className="mt-2 text-xs space-y-1">
                  <p><span className="font-medium">Oportunidade:</span> {c.oportunidade}</p>
                  {c.servico_sugerido && <p><span className="font-medium">Oferta sugerida:</span> {c.servico_sugerido}</p>}
                  {c.mensagem_sugerida && <p className="text-muted-foreground"><span className="font-medium text-foreground">1ª mensagem:</span> {c.mensagem_sugerida}</p>}
                </div>
              )}
            </div>
            {c.prioridade && <span className="text-xs border border-border rounded-md px-2 py-0.5">prioridade {c.prioridade}</span>}
            <span className="text-xs text-muted-foreground">{c.status === "em_auditoria" ? "analisado" : c.status}</span>
            {(c.status === "novo" || c.status === "em_auditoria") && (
              <>
                <Button size="sm" onClick={() => revisar.mutate({ id: c.id, status: "aprovado" })}>Aprovar</Button>
                <Button size="sm" variant="outline" onClick={() => descartar(c.id)}>Descartar</Button>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
