import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import ServiceWorkerRegister from "@/components/pwa/ServiceWorkerRegister";
import VisitorLogger from "@/components/analytics/VisitorLogger";
import GlobalRealtimeProvider from "@/components/realtime/GlobalRealtimeProvider";
import { Toaster } from "react-hot-toast";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0f17",
  colorScheme: "dark",
};

export const metadata: Metadata = {
  title: "Connect",
  description: "Real-time, private 1-on-1 communication platform.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Connect",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ServiceWorkerRegister />
        <VisitorLogger />
        <Toaster 
          position="top-center" 
          reverseOrder={false}
          toastOptions={{
            style: {
              background: '#121824',
              color: '#f1f5f9',
              border: '1px solid #232c3d',
              fontSize: '14px',
            },
          }}
        />
        <GlobalRealtimeProvider>
          {children}
        </GlobalRealtimeProvider>
      </body>
    </html>
  );
}
