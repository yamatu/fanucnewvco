import type { Metadata } from "next";
import { Suspense } from "react";
import { Inter } from "next/font/google";
import "./globals.css";
import "./design-system.css";
import { SocialLinksProvider } from "@/components/social/SocialLinksProvider";
import DeferredToaster from "@/components/ui/DeferredToaster";
import DeferredQuickQuoteModal from "@/components/quote/DeferredQuickQuoteModal";
import NavigationProgress from "@/components/common/NavigationProgress";
import { DEFAULT_OG_IMAGE, HOME_DESCRIPTION, HOME_TITLE } from "@/lib/seo";
import { generateOrganizationSchema } from "@/lib/structured-data";
import { getSiteContactInfo } from "@/lib/contact-info.server";
import { ContactInfoProvider } from '@/components/layout/ContactInfoProvider';
import {
  getConfiguredSocialURLs,
  type SocialLinksPublicConfig,
} from "@/lib/social-links";
import { getSiteUrl } from "@/lib/url";
import TrackingCode, { type PublicTrackingConfig } from "@/components/analytics/TrackingCode";
import StorefrontTracker from "@/components/analytics/StorefrontTracker";

const inter = Inter({ subsets: ["latin"], display: "swap" });

async function getSocialLinksConfig(): Promise<SocialLinksPublicConfig | null> {
  try {
    const backendUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080').replace(/\/$/, '');
    const response = await fetch(`${backendUrl}/api/v1/public/social-links`, {
      next: { revalidate: 300, tags: ['social-links'] },
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      success?: boolean;
      data?: SocialLinksPublicConfig;
    };
    return payload.success && payload.data ? payload.data : null;
  } catch {
    return null;
  }
}

async function getTrackingConfig(): Promise<PublicTrackingConfig | null> {
  try {
    const backendUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
    // A no-store fetch here made every page on the site dynamic (no ISR). The
    // backend revalidates the 'analytics-config' tag when tracking settings change.
    const response = await fetch(`${backendUrl}/api/v1/public/analytics/config`, {
      next: { revalidate: 300, tags: ['analytics-config'] },
      signal: AbortSignal.timeout(3000),
    });
    if (!response.ok) return null;
    const payload = await response.json() as { success?: boolean; data?: PublicTrackingConfig };
    return payload.success && payload.data ? payload.data : null;
  } catch {
    return null;
  }
}

export function generateMetadata(): Metadata {
  const siteUrl = getSiteUrl();
  return {
    metadataBase: new URL(siteUrl),
    title: {
      default: HOME_TITLE,
      template: "%s | Vcocnc",
    },
    description: HOME_DESCRIPTION,
    keywords: [
      "FANUC parts",
      "Siemens automation parts",
      "Mitsubishi servo parts",
      "CNC parts",
      "industrial automation",
      "servo motors",
      "PCB boards",
      "I/O modules",
      "control units",
      "power supplies",
      "CNC repair",
      "automation components",
      "Vcocnc",
      "industrial spare parts",
      "CNC machine parts",
    ].join(", "),
    authors: [{ name: "Vcocnc", url: siteUrl }],
    creator: "Vcocnc Industrial Automation",
    publisher: "Vcocnc",
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        'max-video-preview': -1,
        'max-image-preview': 'large',
        'max-snippet': -1,
      },
    },
    openGraph: {
      type: "website",
      locale: "en_US",
      siteName: "Vcocnc",
      url: siteUrl,
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title: HOME_TITLE,
      description: HOME_DESCRIPTION,
      images: [DEFAULT_OG_IMAGE.url],
    },
    verification: {
      google: process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION || undefined,
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [socialLinks, trackingConfig, contactInfo] = await Promise.all([
    getSocialLinksConfig(),
    getTrackingConfig(),
    getSiteContactInfo(),
  ]);
  const socialURLs = getConfiguredSocialURLs(socialLinks);
  const organizationSchema = generateOrganizationSchema(socialURLs, contactInfo);

  return (
    <html lang="en" className="scroll-smooth">
      <head>
        <TrackingCode config={trackingConfig} />
        <link rel="icon" href="/favicon.ico" sizes="any" />
        <link rel="icon" href="/favicon-16x16.png" sizes="16x16" type="image/png" />
        <link rel="icon" href="/favicon-32x32.png" sizes="32x32" type="image/png" />
        <link rel="apple-touch-icon" href="/apple-touch-icon.png" />
        <link rel="manifest" href="/site.webmanifest" />
        <meta name="theme-color" content="#f59e0b" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: JSON.stringify(organizationSchema).replace(/</g, '\\u003c'),
          }}
        />
      </head>
      <body className={`${inter.className} antialiased`}>
        <Suspense fallback={null}>
          <NavigationProgress />
        </Suspense>
        <StorefrontTracker />
        <SocialLinksProvider initialConfig={socialLinks}>
          <ContactInfoProvider value={contactInfo}>
            {children}
            <DeferredQuickQuoteModal />
            <DeferredToaster />
          </ContactInfoProvider>
        </SocialLinksProvider>
      </body>
    </html>
  );
}
