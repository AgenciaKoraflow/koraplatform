import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { db, unwrap, dataBR, ESTAGIOS, type Lead } from "./api";

export function LeadsLista({ onOpen }: { onOpen: (id: string) => void }) {
  const [busca, setBusca] = useState("");
  const [estagio, setEstagio] = useState<string | null>(null);
  const { data: leads = [], isLoading } = useQuery({
    queryKey: ["com", "leads"],
    queryFn: () => unwrap<Lead[]>(db.from("com_leads").select("*").order("proxima_data", { ascending: true, nullsFirst: false })),
  });

  const q = busca.toLowerCase();
  const visiveis = leads.filter((l) =>
    (!estagio || l.estagio === estagio) &&
    [l.nome, l.nicho, l.cidade].some((v) => v?.toLowerCase().includes(q)));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 items-center">
        <Input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, nicho ou cidade" className="max-w-xs" />
        {Object.entries(ESTAGIOS).map(([key, label]) => (
          <button key={key} onClick={() => setEstagio(estagio === key ? null : key)}
            className={cn("px-3 py-1.5 rounded-md text-xs font-medium border",
              estagio === key ? "bg-primary/10 text-primary border-primary/20" : "text-muted-foreground border-border hover:bg-muted")}>
            {label} ({leads.filter((l) => l.estagio === key).length})
          </button>
        ))}
      </div>
      <div className="bg-card border border-border rounded-xl divide-y divide-border">
        {!visiveis.length && (
          <p className="p-10 text-center text-sm text-muted-foreground">
            {isLoading ? "Carregando…" : "Nenhum lead. Use a aba Importar lote."}
          </p>
        )}
        {visiveis.map((l) => (
          <button key={l.id} onClick={() => onOpen(l.id)} className="w-full text-left px-4 py-3 flex flex-wrap gap-x-4 gap-y-1 items-center hover:bg-muted/40">
            <span className="flex-1 min-w-[180px]">
              <span className="block text-sm font-medium">{l.nome}</span>
              <span className="block text-xs text-muted-foreground">{[l.nicho, l.cidade].filter(Boolean).join(" · ") || "—"}</span>
            </span>
            <span className="text-xs font-semibold">Prioridade {l.prioridade}</span>
            <span className="text-xs text-muted-foreground w-24">{ESTAGIOS[l.estagio]}</span>
            <span className="text-xs text-muted-foreground w-36">
              {l.respondeu_em && l.estagio === "abordado" ? "Respondeu: tratar" : l.proxima_data ? `${l.cadencia_etapa} em ${dataBR(l.proxima_data)}` : "—"}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
