import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { db, unwrap, normWhats, normInsta, dataBR, type Lead, type Candidato } from "./api";
import { parseLote, type LinhaLote } from "./parseLote";

const EXEMPLO = `[{"nome":"Empresa Exemplo","nicho":"petshop","cidade":"Campinas","whatsapp":"19 99999-0000","instagram":"@exemplo","contato_tipo":"dono","prioridade":"A","s1":true,"fonte":"Google Maps","diagnostico":"...","texto_d0":"..."}]`;

export function ImportarLote({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient();
  const [bruto, setBruto] = useState("");
  const [previa, setPrevia] = useState<LinhaLote[] | null>(null);

  const { data: base } = useQuery({
    queryKey: ["com", "base-duplicados"],
    queryFn: async () => ({
      leads: await unwrap<Lead[]>(db.from("com_leads").select("whatsapp,instagram")),
      quarentena: await unwrap<Candidato[]>(db.from("com_candidatos").select("whatsapp,instagram,reabordar_apos").gt("reabordar_apos", new Date().toISOString().slice(0, 10))),
    }),
  });

  // Mesmo canal (WhatsApp ou Instagram) de um registro existente.
  const mesmo = (a: LinhaLote, b: { whatsapp?: unknown; instagram?: unknown }) => {
    const w = normWhats(a.whatsapp as string), i = normInsta(a.instagram as string);
    return (!!w && w === normWhats(b.whatsapp as string)) || (!!i && i === normInsta(b.instagram as string));
  };

  const situacao = (l: LinhaLote, idx: number) => {
    if (!l.nome) return "Sem nome";
    if (!normWhats(l.whatsapp as string) && !normInsta(l.instagram as string)) return "Sem WhatsApp nem Instagram";
    if (base?.leads.some((x) => mesmo(l, x))) return "Duplicado na base";
    if (previa!.slice(0, idx).some((x) => mesmo(l, x))) return "Duplicado no lote";
    const q = base?.quarentena.find((x) => mesmo(l, x));
    return q ? `Em quarentena até ${dataBR(q.reabordar_apos)}` : null;
  };

  const gerarPrevia = () => {
    try {
      const linhas = parseLote(bruto);
      if (!linhas.length) throw new Error("Nenhuma linha encontrada.");
      setPrevia(linhas);
    } catch (e) {
      setPrevia(null);
      toast.error(e instanceof Error ? e.message : "Não consegui ler o lote.");
    }
  };

  const importar = useMutation({
    mutationFn: () => unwrap<{ importados: number; pulados: number }>(db.rpc("com_importar_leads", { p_leads: previa, p_arquivo: bruto })),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["com"] });
      toast.success(`${r.importados} importados, ${r.pulados} ignorados.`);
      onDone();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const validos = previa ? previa.filter((l, i) => !situacao(l, i)).length : 0;

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">Cole o lote auditado em JSON ou CSV (com cabeçalho). Obrigatório: nome e WhatsApp ou Instagram.</p>
      <Textarea value={bruto} onChange={(e) => { setBruto(e.target.value); setPrevia(null); }} placeholder={EXEMPLO} className="min-h-[200px] font-mono text-xs" />
      <Button variant="outline" onClick={gerarPrevia} disabled={!bruto.trim() || !base}>Ver prévia</Button>
      {previa && (
        <div className="space-y-3">
          <div className="bg-card border border-border rounded-xl divide-y divide-border">
            {previa.map((l, i) => (
              <div key={i} className="px-4 py-2 flex flex-wrap gap-3 text-sm">
                <span className="flex-1 min-w-[160px]">{l.nome || "(sem nome)"}</span>
                <span className="text-muted-foreground">{l.whatsapp || l.instagram}</span>
                <span className={situacao(l, i) ? "text-amber-500" : "text-green-500"}>{situacao(l, i) ?? "Novo"}</span>
              </div>
            ))}
          </div>
          <Button onClick={() => importar.mutate()} disabled={!validos || importar.isPending}>Confirmar {validos} lead(s)</Button>
        </div>
      )}
    </div>
  );
}
