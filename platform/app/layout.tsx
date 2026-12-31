import type { Metadata } from "next";
import { Onest } from "next/font/google";
import { FIRM } from "@/components/ui";
import "./globals.css";

const onest = Onest({ variable: "--font-onest", subsets: ["latin"] });

export const metadata: Metadata = { title: { default: FIRM, template: `%s · ${FIRM}` }, description: "Forex trading challenges and funded accounts." };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${onest.variable} h-full antialiased`}>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
