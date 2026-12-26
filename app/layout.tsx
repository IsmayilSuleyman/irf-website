import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import "./globals.css";
import { PageBackground } from "@/components/PageBackground";
import { MotionProvider } from "@/components/MotionProvider";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { ThemeToggle } from "@/components/ThemeToggle";
import { MobileTabBar } from "@/components/MobileTabBar";
import { SeasonSnow } from "@/components/season/Season";

// Runs before paint: applies the persisted theme (or the system preference)
// as a `dark` class on <html> so there is no light-flash on load.
const themeInitScript = `(function(){var t=null;try{t=localStorage.getItem("theme")}catch(e){}var d=t==="dark"||(t!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)})();`;

// Self-hosted via next/font for Windows/Android; Apple devices use their own
// SF Pro (see fontFamily.sans), so the file is not preloaded: a browser
// fetches it only when it actually renders in it.
// latin-ext covers the Azerbaijani letters (ə, ı, ş, ğ, ö, ü, ç).
const inter = Inter({
  subsets: ["latin", "latin-ext"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "İsmayıl Rifah Fondu",
  description: "İsmayıl Rifah Fondu (İRF) sahibləri üçün özəl investor portalı.",
  appleWebApp: {
    capable: true,
    title: "IRF",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#16a34a" },
    { media: "(prefers-color-scheme: dark)", color: "#0c120e" },
  ],
  // cover + env(safe-area-inset-bottom) keep the mobile tab bar clear of
  // the iPhone home indicator when installed as a PWA.
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="az" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="relative isolate font-sans">
        <MotionProvider>
          <PageBackground />
          <SeasonSnow />
          <div className="relative z-10 min-h-screen">{children}</div>
          {/* The dock reads ?view= to light the Fond tab — useSearchParams
              wants a Suspense boundary on the static public pages. */}
          <Suspense fallback={null}>
            <MobileTabBar />
          </Suspense>
          <ThemeToggle />
          <ServiceWorkerRegister />
        </MotionProvider>
      </body>
    </html>
  );
}
