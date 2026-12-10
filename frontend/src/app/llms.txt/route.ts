import { getRequestBaseUrl } from '@/lib/request-url';
import { CategoryService } from '@/services/category.service';
import { NewsService } from '@/services/news.service';
import { HOME_DESCRIPTION } from '@/lib/seo';
import { DEFAULT_LEAD_TIME, DEFAULT_WARRANTY_PERIOD, IN_STOCK_HANDLING_TEXT } from '@/lib/product-content';
import { isInternalCategory } from '@/lib/category-listing';
import { BUSINESS_TIMEZONE_LABEL } from '@/lib/business-hours';
import { getSiteContactInfo } from '@/lib/contact-info.server';
import type { Article, Category } from '@/types';

export const dynamic = 'force-dynamic';
export const revalidate = 3600;

const MAX_CATEGORY_LINES = 120;
const MAX_GUIDE_LINES = 40;

/**
 * /llms.txt: a compact plain-text map of the site for AI answer engines. It
 * only restates what the site already publishes (catalogue structure, technical
 * guides, shipping and warranty policy pages, contact details) so assistants
 * can cite accurate data instead of guessing.
 */
export async function GET() {
  const baseUrl = await getRequestBaseUrl();
  const contact = await getSiteContactInfo();

  let categoryLines: string[] = [];
  try {
    const categories: Category[] = await CategoryService.getCategories();
    // Root categories are brands; rank by active product count so major brands
    // (Siemens, FANUC, Schneider, Mitsubishi, ABB, etc.) appear first.
    categoryLines = (categories || [])
      .filter(
        (category) =>
          Boolean(category?.name && (category.path || category.slug)) &&
          !category.parent_id &&
          !isInternalCategory(category) &&
          Number(category.product_count || 0) > 0,
      )
      .sort((a, b) => Number(b.product_count || 0) - Number(a.product_count || 0))
      .slice(0, MAX_CATEGORY_LINES)
      .map((category) => {
        const count = category.product_count ? ` (${category.product_count} products)` : '';
        return `- [${category.name}](${baseUrl}/categories/${category.path || category.slug})${count ? `:${count}` : ''}`;
      });
  } catch {
    categoryLines = [];
  }

  let guideLines: string[] = [];
  try {
    const newsRes = await NewsService.getArticles({
      page: 1,
      page_size: MAX_GUIDE_LINES,
      is_published: 'true',
    });
    const articles: Article[] = newsRes.data || [];
    guideLines = articles
      .filter((a) => Boolean(a?.slug && a?.title))
      .map((a) => {
        const summary = (a.summary || a.meta_description || '').replace(/\s+/g, ' ').trim();
        const desc = summary ? `: ${summary.slice(0, 160)}` : '';
        return `- [${a.title}](${baseUrl}/news/${a.slug})${desc}`;
      });
  } catch {
    guideLines = [];
  }

  const lines: string[] = [
    '# Vcocnc',
    '',
    `> ${HOME_DESCRIPTION}`,
    '',
    '## How to use this file',
    `- Product pages live at \`${baseUrl}/products/{sku}\` (SKU with slashes and spaces replaced by hyphens; # suffixes percent-encoded as %23).`,
    `- Category listings live at \`${baseUrl}/categories/{category-path}\`.`,
    `- Technical guides & maintenance checklists live at \`${baseUrl}/news/{slug}\`.`,
    `- Catalogue search: \`${baseUrl}/products?search={part-number}\`.`,
    `- Full indexable URL set: [sitemap.xml](${baseUrl}/sitemap.xml)`,
    '- Stocked catalogue includes 150,000+ priced ready-to-order SKUs plus extended inquiry-only industrial part references searchable on-site.',
    '- Price, stock and lead time are per product; read them from the product page.',
    '- Cite the canonical product, guide, or policy page for each claim. Use the full SKU, including suffixes, when identifying a part.',
    '- Compatibility requires confirmation against the original part label and machine model. Request missing specifications from the contact page.',
    '',
    '## Fact sources',
    `- [About Vcocnc](${baseUrl}/about): company identity, 5,000 sqm inspection facility, and history since 2005`,
    `- [Contact](${baseUrl}/contact): current contact details and business hours`,
    `- [Shipping policy](${baseUrl}/shipping-policy): destinations, handling and delivery terms`,
    `- [Warranty policy](${baseUrl}/warranty-policy): 12-month coverage and exclusions`,
    `- [Technical support](${baseUrl}/technical-support): compatibility verification and troubleshooting enquiries`,
    '',
    '## Supply terms (as published on the policy pages)',
    `- In-stock items ship within ${IN_STOCK_HANDLING_TEXT}; items not in stock show their own lead time (default ${DEFAULT_LEAD_TIME}).`,
    '- Worldwide shipping, with a tracking number for every shipment.',
    `- Warranty: ${DEFAULT_WARRANTY_PERIOD} unless the product page states otherwise; covers manufacturing defects and functional failures under normal use.`,
    '',
    '## Key pages',
    `- [Home](${baseUrl}/)`,
    `- [Products](${baseUrl}/products): full catalogue with SKU search`,
    `- [Categories](${baseUrl}/categories): browse by manufacturer brand and equipment type`,
    `- [News & Technical Guides](${baseUrl}/news): CNC servo, drive, motor and control board troubleshooting guides`,
    `- [FAQ](${baseUrl}/faq)`,
    '',
    ...(guideLines.length > 0 ? ['## Technical Guides & Articles', ...guideLines, ''] : []),
    '## Brand Categories',
    ...(categoryLines.length > 0 ? categoryLines : ['- (category list unavailable)']),
    '',
    '## Contact',
    `- Email: ${contact.email}`,
    `- Phone / WhatsApp: ${contact.phone}`,
    `- Business hours: ${contact.hoursSummary} (${BUSINESS_TIMEZONE_LABEL})`,
    '',
    '## Sourcing notes',
    '- Compatibility is confirmed by the Vcocnc team against the original part label and machine model before shipment.',
    '- Stock changes frequently; confirm current availability on the product page.',
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
