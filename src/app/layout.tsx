import "~/styles/globals.css";

import { type Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import Script from "next/script";
import { Outfit, DM_Sans, JetBrains_Mono } from "next/font/google";

import { Header } from "~/components/layout/Header";
import { Footer } from "~/components/layout/Footer";
import { SubscriptionToast } from "~/components/newsletter/SubscriptionToast";
import { FloatingSubscribe } from "~/components/newsletter/FloatingSubscribe";
import {
  generateOrganizationStructuredData,
  generateWebsiteWithSearchActionStructuredData,
} from "~/lib/structured-data";
import { STATIC_PAGES_LAST_MODIFIED } from "~/lib/constants";
import { getAllTools } from "~/lib/tools.server";
import { NEWSLETTER_NAME } from "~/lib/newsletter";
import { THEME_STORAGE_KEY } from "~/lib/theme";

// Outfit display font (similar to Cabinet Grotesk)
const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

// DM Sans body font (similar to Satoshi)
const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
});

// JetBrains Mono monospace font
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

const themeInitializationScript = `
  (function () {
    var theme = "light";
    try {
      var savedTheme = window.localStorage.getItem("${THEME_STORAGE_KEY}");
      theme = savedTheme === "light" || savedTheme === "dark"
        ? savedTheme
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    } catch (error) {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) {
      themeColor.setAttribute("content", theme === "dark" ? "#0b1220" : "#f8fafc");
    }
  })();
`;

export const metadata: Metadata = {
  metadataBase: new URL("https://www.awesomeintune.com"),
  title: "Microsoft Intune Tools & PowerShell Scripts Directory",
  description:
    "Discover free Microsoft Intune tools, PowerShell scripts, and automation resources. The largest community-curated directory for IT professionals featuring troubleshooting, reporting, packaging, and endpoint management tools.",
  keywords: [
    "Microsoft Intune",
    "Intune tools",
    "Intune scripts",
    "PowerShell Intune",
    "Intune automation",
    "Endpoint management",
    "MDM tools",
    "Intune troubleshooting tools",
    "Intune PowerShell scripts",
    "Intune reporting tools",
    "Win32 app packaging",
    "Autopilot tools",
    "Intune compliance tools",
    "device management tools",
    "Intune security tools",
    "Intune migration tools",
    "free Intune tools",
    "best Intune tools",
  ],
  authors: [{ name: "Intune Community" }],
  openGraph: {
    type: "website",
    locale: "en_US",
    url: "https://www.awesomeintune.com",
    siteName: "Awesome Intune",
    title: "Microsoft Intune Tools & PowerShell Scripts Directory",
    description:
      "Discover free Microsoft Intune tools and PowerShell scripts. The largest community-curated directory for IT professionals covering troubleshooting, reporting, packaging, and automation.",
    images: [
      {
        url: "/api/og?title=Awesome%20Intune&category=automation",
        width: 1200,
        height: 630,
        alt: "Awesome Intune: The Largest Microsoft Intune Tools Directory",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Microsoft Intune Tools & PowerShell Scripts Directory",
    description:
      "Discover free Microsoft Intune tools and PowerShell scripts. The largest community-curated directory for IT professionals.",
    images: ["/api/og?title=Awesome%20Intune&category=automation"],
  },
  icons: {
    icon: [
      {
        url: "/favicon-32x32.png?v=20260816",
        sizes: "32x32",
        type: "image/png",
      },
      {
        url: "/favicon-192x192.png?v=20260816",
        sizes: "192x192",
        type: "image/png",
      },
      { url: "/awesome-a-512.png", sizes: "512x512", type: "image/png" },
      {
        url: "/favicon-16x16.png?v=20260816",
        sizes: "16x16",
        type: "image/png",
      },
      { url: "/favicon.ico?v=20260816", sizes: "any" },
    ],
    apple: [{ url: "/apple-touch-icon.png?v=20260816", sizes: "180x180" }],
  },
  manifest: "/site.webmanifest",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // Nonce set by src/middleware.ts, applied to the inline scripts below.
  const requestHeaders = await headers();
  const nonce = requestHeaders.get("x-nonce") ?? undefined;
  const newsletter = requestHeaders.get("x-newsletter-page") === "1";
  const subscriptionPage = requestHeaders.get("x-subscription-page") === "1";

  const organizationSchema = generateOrganizationStructuredData();
  const websiteSchema = generateWebsiteWithSearchActionStructuredData();
  const siteGraphSchema = {
    "@context": "https://schema.org",
    "@graph": [organizationSchema, websiteSchema],
  };
  const latestToolDate =
    getAllTools()
      .map((tool) => tool.dateAdded)
      .sort()
      .at(-1) ?? STATIC_PAGES_LAST_MODIFIED;

  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${outfit.variable} ${dmSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        <meta name="color-scheme" content="light dark" />
        <meta name="theme-color" content="#f8fafc" />
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{ __html: themeInitializationScript }}
        />
        <meta name="msvalidate.01" content="3E85A4E6616AA104DB060F4E3AC73298" />
        {/* Citation meta tags for GEO (Generative Engine Optimization) */}
        <meta
          name="citation_title"
          content="Awesome Intune: Microsoft Intune Tools Directory"
        />
        <meta name="citation_author" content="Ugur Koc" />
        <meta name="citation_publication_date" content="2024" />
        <meta name="citation_online_date" content={latestToolDate} />
        <meta name="citation_publisher" content="Awesome Intune" />
        <meta
          name="citation_abstract"
          content="The largest curated directory of free Microsoft Intune tools, PowerShell scripts, and automation resources for IT professionals managing endpoint devices."
        />
        {/* AI crawler hints */}
        <link
          rel="alternate"
          type="text/plain"
          href="/llms.txt"
          title="LLMs.txt: AI Crawler Instructions"
        />
        <link
          rel="alternate"
          type="application/rss+xml"
          href="/feed.xml"
          title={newsletter ? NEWSLETTER_NAME : "Awesome Intune new tools"}
        />
        <script
          type="application/ld+json"
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(siteGraphSchema),
          }}
        />
        {!subscriptionPage && (
          <>
            <Script
              defer
              nonce={nonce}
              data-domain="awesomeintune.com"
              src="https://plausible.io/js/pa-ZkotnMeJMBNcsN6hBD9x1.js"
              strategy="afterInteractive"
            />
            <Script
              id="plausible-init"
              strategy="afterInteractive"
              nonce={nonce}
            >
              {`
                window.plausible = window.plausible || function() { (window.plausible.q = window.plausible.q || []).push(arguments) };
                plausible.init = plausible.init || function(i) { plausible.o = i || {} };
                plausible.init();
              `}
            </Script>
          </>
        )}
      </head>
      <body className="flex min-h-screen flex-col">
        <a
          href="#main-content"
          className="fixed top-4 left-4 z-[100] -translate-y-20 rounded-lg bg-[var(--accent-solid)] px-4 py-2 text-sm font-semibold text-white transition-transform focus:translate-y-0"
        >
          Skip to content
        </a>
        <Header newsletter={newsletter} />
        <Suspense fallback={null}>
          <SubscriptionToast />
        </Suspense>
        <main id="main-content" className="relative z-10 flex-1">
          {children}
        </main>
        <Footer newsletter={newsletter} subscriptionPage={subscriptionPage} />
        {!newsletter && !subscriptionPage && <FloatingSubscribe />}
      </body>
    </html>
  );
}
