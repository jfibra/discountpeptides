import type { Metadata, Viewport } from "next";
import Script from "next/script";
import {
  buildMetadata,
  buildViewport,
  DEFAULT_LOGO,
  DEFAULT_SITE_URL,
  resolveSeo,
  SITE_NAME,
} from "@/lib/mydailykit";
import SiteDisclaimers from "@/components/SiteDisclaimers";
import "../globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const seo = await resolveSeo("/");
  return buildMetadata(seo, {
    title: "Discount Peptides — Compare Research Peptide Prices Across Many Vendors",
    description:
      "Compare research-use-only peptide prices across many vendors on one page. Prices checked daily, with new vendors added regularly.",
    path: "/",
  });
}

export async function generateViewport(): Promise<Viewport> {
  const seo = await resolveSeo("/");
  return buildViewport(seo);
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const seo = await resolveSeo("/");
  const siteOrigin = seo?.canonical
    ? (() => {
        try {
          return new URL(seo.canonical).origin;
        } catch {
          return DEFAULT_SITE_URL;
        }
      })()
    : DEFAULT_SITE_URL;

  const orgLogo = seo?.branding?.logo || `${siteOrigin}${DEFAULT_LOGO}`;

  const structuredData =
    seo?.structuredData && seo.structuredData.length > 0
      ? seo.structuredData
      : [
          {
            "@context": "https://schema.org",
            "@graph": [
              {
                "@type": "WebSite",
                "@id": `${siteOrigin}/#website`,
                url: `${siteOrigin}/`,
                name: SITE_NAME,
                alternateName: "discountspeptides.com",
                description:
                  "Independent price comparison for research peptides across multiple vendors.",
                potentialAction: {
                  "@type": "SearchAction",
                  target: {
                    "@type": "EntryPoint",
                    urlTemplate: `${siteOrigin}/?q={search_term_string}`,
                  },
                  "query-input": "required name=search_term_string",
                },
              },
              {
                "@type": "Organization",
                "@id": `${siteOrigin}/#org`,
                name: SITE_NAME,
                url: `${siteOrigin}/`,
                logo: orgLogo,
                email: "discountspeptides@gmail.com",
                description:
                  "Independent research-peptide price comparison with live daily price checks and discount codes.",
              },
            ],
          },
        ];

  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=Dosis:wght@500;600;700;800&family=Inter:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
        {/* eslint-disable-next-line @next/next/no-css-tags */}
        <link rel="stylesheet" href="/ambient.css?v=2" />
        {structuredData.map((ld, idx) => (
          <script
            key={idx}
            type="application/ld+json"
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(ld).replace(/</g, "\\u003c"),
            }}
          />
        ))}
      </head>
      <body>
        {/* Google Tag Manager / Google Analytics */}
        <Script
          src="https://www.googletagmanager.com/gtm.js?id=GTM-59XQJ2SQ"
          strategy="afterInteractive"
        />
        <Script
          src="https://www.googletagmanager.com/gtm.js?id=GTM-TC6L8QZH"
          strategy="afterInteractive"
        />
        <Script id="gtag-init" strategy="afterInteractive">
          {`window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`}
        </Script>

        {children}

        <SiteDisclaimers />

        <Script src="/ga-consent.js" strategy="afterInteractive" />
      </body>
    </html>
  );
}
