import type { Metadata, Viewport } from "next";
import { Inter, Dancing_Script } from "next/font/google";
import { Toaster } from "sonner";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });
const script = Dancing_Script({ subsets: ["latin"], variable: "--font-script", weight: ["600"] });

export const metadata: Metadata = {
  title: { default: "SEIT Session Notes · Almond Tree NY", template: "%s · SEIT Notes" },
  description: "Log SEIT sessions and complete Almond Tree NY session notes.",
  applicationName: "SEIT Notes",
  appleWebApp: { capable: true, title: "SEIT Notes", statusBarStyle: "default" },
  robots: { index: false, follow: false },
  icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#25306b",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${script.variable}`}>
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster position="top-center" richColors closeButton />
      </body>
    </html>
  );
}
