import type { Metadata } from "next";
import { Archivo, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import SiteNotices from "@/components/mc/SiteNotices";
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

const TITLE = "HireIQ | Campus placement console";
const DESCRIPTION =
  "Resume-to-job matching for students, recruiters and placement coordinators: skill gaps, ATS keywords, SWOT and interview questions.";

export const metadata: Metadata = {
  // Makes the generated preview images (app/opengraph-image.tsx) absolute URLs.
  metadataBase: new URL("https://hireiq-campus.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: {
    type: "website",
    url: "/",
    siteName: "HireIQ",
    title: TITLE,
    description: DESCRIPTION,
    locale: "en_IN",
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${archivo.variable} ${jetbrains.variable}`}>
      <body className="flex min-h-dvh flex-col">
        <TopBar />
        <SiteNotices />
        <div className="flex-1">{children}</div>
      </body>
    </html>
  );
}
