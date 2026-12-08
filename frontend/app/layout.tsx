import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import TopBar from "@/components/mc/TopBar";

// Archivo is a variable font with a width axis: the same file gives normal body
// text and the condensed display headlines (font-stretch in globals.css).
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

// Monospace for every number, label and score so columns of digits line up.
const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  display: "swap",
});

export const metadata: Metadata = {
  title: "HireIQ | Campus placement console",
  description:
    "Resume-to-job matching for students, recruiters and placement coordinators: skill gaps, ATS keywords, SWOT and interview questions.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${jetbrains.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <TopBar />
        <div className="flex-1">{children}</div>
      </body>
    </html>
  );
}
