import type { Metadata } from "next";
import { Inter, Inter_Tight } from "next/font/google";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const interTight = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "ERP Megah Abadi",
  description: "Sistem ERP terintegrasi PT Megah Abadi — Sales & Distribution, Production, Procurement, Inventory",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${interTight.variable} h-full`}>
      <body className="min-h-full">
        <div className="app-bg" aria-hidden />
        {children}
      </body>
    </html>
  );
}
