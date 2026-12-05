import type { Metadata } from 'next';
import Link from 'next/link';
import PublicLayout from '@/components/layout/PublicLayout';
import { buildStaticPageMetadata } from '@/lib/seo';

export const metadata: Metadata = buildStaticPageMetadata(
  '/docs',
  'Technical Documentation & Part Identification | Vcocnc',
  'Find product specifications, identify CNC replacement parts and request model-specific technical documentation.',
  'CNC documentation, part identification, product specifications, technical support'
);

export default function DocsPage() {
  return (
    <PublicLayout>
      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-8">
        <h1 className="text-3xl font-bold">Technical documentation</h1>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Find specifications for your part</h2>
          <p className="text-gray-700">Search the complete part number printed on the nameplate, including suffixes and revision codes. Product pages provide available specifications, product images and inquiry options.</p>
          <Link href="/products" className="inline-block text-yellow-800 underline">Search product specifications</Link>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Request a manual or datasheet</h2>
          <p className="text-gray-700">Send the manufacturer, full part number, equipment model and the document you need. Include the hardware or software revision when available. Our team will check available documentation for that model.</p>
          <Link href="/contact" className="inline-block text-yellow-800 underline">Request technical documentation</Link>
        </section>
        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Check replacement compatibility</h2>
          <p className="text-gray-700">Compare the complete part number, electrical ratings, connector configuration and revision against your equipment documentation. Include nameplate photos and alarm codes with your technical inquiry.</p>
          <Link href="/technical-support" className="inline-block text-yellow-800 underline">Get technical support</Link>
        </section>
        <nav aria-label="Product service policies" className="flex flex-wrap gap-6 border-t pt-6">
          <Link href="/shipping-policy" className="underline">Shipping</Link>
          <Link href="/warranty-policy" className="underline">Warranty</Link>
          <Link href="/returns" className="underline">Returns</Link>
        </nav>
      </main>
    </PublicLayout>
  );
}
