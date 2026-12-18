import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "WarmWave | AI Cold-Wave Relief & Shelter Coordinator",
  description:
    "Serverless AWS platform connecting winter aid requests, donations, and shelters with live cold-wave radar and AI triage.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-sky-500/30 selection:text-sky-100">
        {children}
      </body>
    </html>
  );
}
