import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Handshake } from "lucide-react";
import { AppLayout } from "@/components/layout/AppLayout";
import { PageHeader } from "@/components/shared/PageHeader";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { db, unwrap } from "@/components/comercial/api";
import { LeadsLista } from "@/components/comercial/LeadsLista";
import { LeadDetalhe } from "@/components/comercial/LeadDetalhe";
import { Candidatos } from "@/components/comercial/Candidatos";
import { ImportarLote } from "@/components/comercial/ImportarLote";

const ABAS = { leads: "Leads", candidatos: "Candidatos", importar: "Importar lote" };

export default function Comercial() {
  const [params, setParams] = useSearchParams();
  const aba = params.get("aba") ?? "leads";
  const lead = params.get("lead");

  // Falha enquanto a migration do módulo não for aplicada no Supabase.
  const { error, isLoading, refetch } = useQuery({
    queryKey: ["com", "pronto"],
    retry: false,
    queryFn: () => unwrap(db.from("com_config").select("chave").limit(1)),
  });

  // Cancela quem terminou a cadência sem responder.
  useEffect(() => {
    db.rpc("com_encerrar_cadencias").then(() => undefined);
  }, []);

  return (
    <AppLayout>
      <div className="space-y-6 animate-fade-in">
        <PageHeader icon={Handshake} title="Comercial" subtitle="Prospecção por WhatsApp e Instagram" />
        {error ? (
          <div className="bg-card border border-border rounded-xl p-6 text-sm space-y-2">
            <p>O banco do módulo Comercial ainda não está disponível.</p>
            <p className="text-muted-foreground">{error.message}</p>
            <button onClick={() => refetch()} className="text-primary">Tentar de novo</button>
          </div>
        ) : isLoading ? null : lead ? (
          <LeadDetalhe id={lead} onBack={() => setParams({})} />
        ) : (
          <>
            <Tabs value={aba} onValueChange={(v) => setParams({ aba: v })}>
              <TabsList>
                {Object.entries(ABAS).map(([k, v]) => <TabsTrigger key={k} value={k}>{v}</TabsTrigger>)}
              </TabsList>
            </Tabs>
            {aba === "candidatos" ? <Candidatos />
              : aba === "importar" ? <ImportarLote onDone={() => setParams({})} />
              : <LeadsLista onOpen={(id) => setParams({ lead: id })} />}
          </>
        )}
      </div>
    </AppLayout>
  );
}
