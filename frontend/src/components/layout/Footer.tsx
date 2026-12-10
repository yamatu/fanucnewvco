'use client';

import Link from 'next/link';
import {
  PhoneIcon,
  EnvelopeIcon,
  MapPinIcon,
  ClockIcon,
  ArrowRightIcon,
} from '@heroicons/react/24/outline';
import FooterSocialLinks from '@/components/social/FooterSocialLinks';
import { useSiteContactInfo } from '@/components/layout/ContactInfoProvider';
import PaymentMethodBadges from '@/components/common/PaymentMethodBadges';

const footerNavigation = {
  products: [
    { name: 'FANUC Parts', href: '/categories/fanuc' },
    { name: 'Siemens Parts', href: '/categories/siemens' },
    { name: 'Mitsubishi Parts', href: '/categories/mitsubishi' },
    { name: 'ABB Automation', href: '/categories/abb' },
    { name: 'Allen-Bradley (AB)', href: '/categories/ab' },
  ],
  services: [
    { name: 'Automation Parts Sales', href: '/products' },
    { name: 'Functional Testing', href: '/about' },
    { name: 'Technical Support', href: '/technical-support' },
    { name: 'Track Order', href: '/track-order' },
    { name: 'Global Shipping', href: '/shipping-policy' },
  ],
  support: [
    { name: 'Contact Us', href: '/contact' },
    { name: 'FAQ', href: '/faq' },
    { name: 'Documentation', href: '/docs' },
    { name: 'Warranty Policy', href: '/warranty-policy' },
    { name: 'Shipping Policy', href: '/shipping-policy' },
    { name: 'Technical Support', href: '/technical-support' },
    { name: 'Returns & Refunds', href: '/returns' },
  ],
  partners: [
    { name: 'About Vcocnc', href: '/about' },
    { name: 'Product Categories', href: '/categories' },
    { name: 'All Products', href: '/products' },
    { name: 'News & Guides', href: '/news' },
    { name: 'Request a Quote', href: '/contact' },
  ],
};

const legalLinks = [
  { name: 'Privacy Policy', href: '/privacy' },
  { name: 'Terms of Service', href: '/terms' },
  { name: 'Returns & Refunds', href: '/returns' },
  { name: 'Shipping Policy', href: '/shipping-policy' },
  { name: 'Sitemap', href: '/sitemap.xml' },
];

function FooterColumn({ title, items }: { title: string; items: Array<{ name: string; href: string }> }) {
  return (
    <div>
      <h3 className="footer-heading">{title}</h3>
      <ul className="space-y-2.5 text-sm">
        {items.map((item) => (
          <li key={`${title}-${item.name}`}>
            <Link prefetch={false} href={item.href} className="footer-link">
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Footer() {
  const contact = useSiteContactInfo();

  return (
    <footer className="relative overflow-hidden bg-[#0b0f17] text-white">
      {/* Accent line + glow */}
      <div aria-hidden="true" className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-yellow-400/70 to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/2 h-80 w-[48rem] -translate-x-1/2 rounded-full bg-yellow-400/10 blur-3xl" />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* CTA band */}
        <div className="flex flex-col gap-6 border-b border-white/10 py-10 md:flex-row md:items-center md:justify-between">
          <div>
            <p className="section-kicker !text-yellow-300">Can&apos;t find your part?</p>
            <p className="mt-3 text-2xl font-extrabold tracking-tight sm:text-3xl">
              Send us the part number — we&apos;ll check stock and test status.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap gap-3">
            <Link prefetch={false} href="/contact" className="btn-brand h-12 px-7">
              Request a Quote
              <ArrowRightIcon className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link prefetch={false} href="/products" className="btn-ghost-light h-12 px-7">
              Browse Products
            </Link>
          </div>
        </div>

        {/* Main Footer Content */}
        <div className="grid grid-cols-2 gap-x-8 gap-y-10 py-12 md:grid-cols-4 lg:grid-cols-6">
          {/* Company Info */}
          <div className="col-span-2 md:col-span-4 lg:col-span-2">
            <Link prefetch={false} href="/" className="group inline-flex items-center gap-3" aria-label="Vcocnc home">
              <span className="inline-flex h-11 items-center rounded-xl bg-gradient-to-b from-yellow-300 to-yellow-500 px-3.5 text-lg font-black tracking-tight text-black transition-transform duration-300 group-hover:-rotate-2">
                Vcocnc
              </span>
              <span className="leading-tight">
                <span className="block text-[15px] font-extrabold">CNC Solutions</span>
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-400">Since 2005</span>
              </span>
            </Link>

            <p className="mt-5 max-w-sm text-sm leading-relaxed text-gray-400">
              FANUC, Siemens, Mitsubishi, ABB and AB automation parts, stocked, tested and
              shipped worldwide from Kunshan, China.
            </p>

            <ul className="mt-6 space-y-3 text-sm">
              <li className="flex items-start gap-3">
                <MapPinIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-yellow-400" aria-hidden="true" />
                <span className="text-gray-300">Kunshan, Jiangsu Province, China</span>
              </li>
              <li className="flex items-start gap-3">
                <PhoneIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-yellow-400" aria-hidden="true" />
                <a href={`tel:${String(contact.phone || '').replace(/[^\d+]/g, '')}`} className="text-gray-300 transition-colors hover:text-yellow-300">{contact.phone}</a>
              </li>
              <li className="flex items-start gap-3">
                <EnvelopeIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-yellow-400" aria-hidden="true" />
                <a href={`mailto:${contact.email}`} className="break-all text-gray-300 transition-colors hover:text-yellow-300">{contact.email}</a>
              </li>
              <li className="flex items-start gap-3">
                <ClockIcon className="mt-0.5 h-[18px] w-[18px] shrink-0 text-yellow-400" aria-hidden="true" />
                <span className="text-gray-300">{contact.hoursSummary}</span>
              </li>
            </ul>

            <FooterSocialLinks />
          </div>

          <FooterColumn title="Products" items={footerNavigation.products} />
          <FooterColumn title="Services" items={footerNavigation.services} />
          <FooterColumn title="Support" items={footerNavigation.support} />
          <FooterColumn title="Company" items={footerNavigation.partners} />
        </div>

        {/* Newsletter Signup & Payment Methods */}
        <div className="flex flex-col gap-6 rounded-2xl border border-white/10 bg-white/[0.03] p-6 md:flex-row md:items-center md:justify-between">
          <div className="w-full max-w-lg">
            <h3 className="text-base font-bold">Stay Updated</h3>
            <p id="newsletter-description" className="mt-1 text-sm text-gray-400">
              Subscribe to our newsletter for the latest automation components and industry updates.
            </p>
            <form className="mt-4 flex items-center gap-2 rounded-full border border-white/10 bg-white/5 p-1 pl-4 focus-within:border-yellow-400/60" action="/contact" method="get">
              <label htmlFor="newsletter-email" className="sr-only">
                Email address for newsletter updates
              </label>
              <input
                id="newsletter-email"
                name="email"
                type="email"
                autoComplete="email"
                aria-describedby="newsletter-description"
                placeholder="Enter your email"
                className="min-w-0 flex-1 bg-transparent py-2 text-sm text-white placeholder-gray-500 focus:outline-none"
              />
              <button type="submit" className="btn-brand h-10 shrink-0 px-5 text-sm">
                Subscribe
              </button>
            </form>
          </div>
          <div className="flex flex-col gap-2 text-sm text-gray-400 md:items-end">
            <span>We accept (USD):</span>
            <PaymentMethodBadges />
            <span className="text-xs text-gray-500">Secure checkout by PayPal · Pay by card, no PayPal account needed</span>
          </div>
        </div>

        {/* Invisible scraper honeypot (disallowed in robots.txt; humans & verified SEO/AI bots never visit) */}
        <a
          href="/_vco_trap/parts-index"
          rel="nofollow noindex"
          aria-hidden="true"
          tabIndex={-1}
          style={{ position: 'absolute', left: '-9999px', width: '1px', height: '1px', overflow: 'hidden', opacity: 0, pointerEvents: 'none' }}
        >
          Catalog index
        </a>
        {/* Bottom Bar */}
        <div className="mt-10 flex flex-col items-center justify-between gap-4 border-t border-white/10 py-6 md:flex-row">
          <div className="text-sm text-gray-500">
            © {new Date().getFullYear()} Vcocnc. All rights reserved.
          </div>
          <div className="flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm">
            {legalLinks.map((item) => (
              <Link prefetch={false} key={item.name} href={item.href} className="text-gray-500 transition-colors hover:text-yellow-300">
                {item.name}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
