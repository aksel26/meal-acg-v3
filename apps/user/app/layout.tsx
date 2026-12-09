import { Sonner } from "@repo/ui/src/sonner";
import "./globals.css";
import "@repo/ui/styles.css";
import type { Metadata, Viewport } from "next";
import QueryProvider from "./providers/QueryProvider"; // 위에서 생성한 Provider 임포트
import MotionProvider from "./providers/MotionProvider";
import SplashIntro from "./components/SplashIntro";
import { SPLASH_DECIDE_SCRIPT } from "@/lib/splash";
import { Analytics } from "@vercel/analytics/next";
import dayjs from "dayjs";

const APP_NAME = "🍙 ACG 복지관리";
const APP_DEFAULT_TITLE = "🍙 ACG 복지관리 서비스";
const APP_TITLE_TEMPLATE = "%s - PWA App";
const APP_DESCRIPTION = "ACG 직원을 위한 복지포인트, 식대, 음료취합, 점심조 관리 서비스입니다.";
import "dayjs/locale/ko";
dayjs.locale("ko");

export const metadata: Metadata = {
  applicationName: APP_NAME,
  authors: [{ name: "김현민", url: "https://github.com/aksel26" }],
  title: {
    default: APP_DEFAULT_TITLE,
    template: APP_TITLE_TEMPLATE,
  },
  description: APP_DESCRIPTION,
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: APP_DEFAULT_TITLE,
    // startUpImage: [],
  },
  formatDetection: {
    telephone: false,
  },
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    url: "https://meal-acg-v3-docs.vercel.app",
    title: {
      default: APP_DEFAULT_TITLE,
      template: APP_TITLE_TEMPLATE,
    },
    locale: "ko_KR",
    description: APP_DESCRIPTION,
  },
};

export const viewport: Viewport = {
  // 모바일 상단 상태 표시줄 색. 크리스마스 배경 빨강(globals.css --xmas-login-bg)과 맞춘다. 테마를 걷을 때 #191c1f로 되돌린다
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#be2931" },
    { media: "(prefers-color-scheme: dark)", color: "#be2931" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // <head>의 스플래시 판단 스크립트가 hydration 전에 data-splash 속성을 붙이므로 html의 속성 차이 경고를 끈다
    <html lang="ko" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_DECIDE_SCRIPT }} />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
        <link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
        <link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />
        <link rel="apple-touch-icon" sizes="180x180" href="/icons/apple-touch-icon.png" />
        <link rel="preconnect" href="https://cdn.jsdelivr.net" />
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/sun-typeface/SUIT@2/fonts/variable/woff2/SUIT-Variable.css"
        />
      </head>
      <body className="font-editorial">
        <QueryProvider>
          <MotionProvider>{children}</MotionProvider>
          <Analytics />
        </QueryProvider>
        <Sonner />
        <SplashIntro />
      </body>
    </html>
  );
}
