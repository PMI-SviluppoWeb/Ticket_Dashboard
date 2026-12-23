"use client";

import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar";
import MobileTabBar from "@/components/MobileTabBar";
import { NotificheProvider } from "@/components/NotificheProvider";
import { TempiProvider } from "@/components/TempiContext";
import { CopilotProvider } from "@/components/copilot/CopilotContext";
import CopilotDrawer from "@/components/copilot/CopilotDrawer";
import CopilotTrigger from "@/components/copilot/CopilotTrigger";

// Le rotte pubbliche non devono mostrare la chrome dell'app (sidebar, Copilot,
// tab bar): chi accede o compila il questionario non ha una sessione.
const PUBBLICHE = ["/questionario", "/login", "/registrati"];

export default function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "";
  const pubblica = PUBBLICHE.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`)
  );

  if (pubblica) {
    return (
      <div className="fixed inset-0 overflow-y-auto overscroll-contain text-inchiostro">
        {children}
      </div>
    );
  }

  return (
    <NotificheProvider>
      <div className="flex h-full print:block print:h-auto">
        <Sidebar />
        {/* Copilot: stato globale dell'APPLICAZIONE (agente scelto, thread,
            contesto) come il cronometro. Vive sopra le rotte, quindi la
            conversazione continua mentre si naviga. */}
        <CopilotProvider>
          {/* Il cronometro e' uno stato dell'APPLICAZIONE, non della pagina:
              sta sopra le rotte cosi' il conteggio continua a scorrere mentre
              si naviga e l'header di ogni pagina lo legge dallo stesso posto. */}
          <TempiProvider>
            {/* pb solo sotto i 768px: la bottom tab bar e' fixed e coprirebbe
                l'ultima riga del contenuto. Include la safe-area del notch. */}
            <div className="flex min-w-0 flex-1 flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:pb-0">{children}</div>
          </TempiProvider>
          <CopilotTrigger />
          <CopilotDrawer />
          <MobileTabBar />
        </CopilotProvider>
      </div>
    </NotificheProvider>
  );
}
