import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import AppShell from "@/components/AppShell";
import AnimazioniPausa from "@/components/effects/AnimazioniPausa";
import CardSpotlight from "@/components/effects/CardSpotlight";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });
const outfit = Outfit({ subsets: ["latin"], variable: "--font-display" });

export const metadata: Metadata = {
  title: "Support Desk · Dashboard Ticket",
  description: "Gestione e monitoraggio dei ticket di supporto",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it">
      <body className={`${inter.className} ${outfit.variable} h-screen h-dvh overflow-hidden bg-crema text-inchiostro print:h-auto print:overflow-visible print:bg-white`}>
        {/* Atmosfera: blobs pastello in lento movimento + grana, dietro al contenuto. */}
        <div className="app-aurora print:hidden" aria-hidden="true">
          <span className="aurora-blob aurora-blob-a" />
          <span className="aurora-blob aurora-blob-b" />
          <span className="aurora-blob aurora-blob-c" />
          <span className="app-grain" />
        </div>
        <div className="relative z-10 h-full print:h-auto">
          <AppShell>{children}</AppShell>
        </div>
        <CardSpotlight />
        <AnimazioniPausa />
      </body>
    </html>
  );
}
