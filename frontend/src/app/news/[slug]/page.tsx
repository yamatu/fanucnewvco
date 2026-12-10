import { Metadata } from 'next';
import { getSiteUrl } from '@/lib/url';
import { DEFAULT_OG_IMAGE } from '@/lib/seo';
import { getArticleBySlug } from '@/services/news.server';
import { NewsService } from '@/services/news.service';
import ArticleDetailClient, { type RelatedCategoryLink } from './ArticleDetailClient';
import MarkdownContent from '@/components/MarkdownContent';
import type { Article } from '@/types';

// ISR: the backend revalidates the article path and the 'news' tag on change.
export const revalidate = 900;

// Nothing is prerendered at build time (the Docker build has no backend).
export async function generateStaticParams() {
  return [];
}

function buildAuthorNode(authorName: string | undefined, baseUrl: string) {
  const name = String(authorName || '').trim();
  if (!name || /^(vcocnc|admin|administrator)$/i.test(name)) {
    return {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: 'Vcocnc Technical Engineering Team',
      url: baseUrl,
    };
  }
  return {
    '@type': 'Person',
    name,
    worksFor: {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: 'Vcocnc',
    },
  };
}

function deriveContextualCategories(article: Article): RelatedCategoryLink[] {
  const haystack = `${article.title || ''} ${article.meta_keywords || ''} ${article.summary || ''}`.toLowerCase();
  const links: RelatedCategoryLink[] = [];
  const add = (label: string, href: string, description: string) => {
    if (!links.some((l) => l.href === href)) links.push({ label, href, description });
  };

  if (/fanuc|a06b|a16b|a20b|a860|pulsecoder/.test(haystack)) {
    add('FANUC CNC Spare Parts', '/categories/fanuc', 'Servo amplifiers (A06B), control PCBs (A16B/A20B), encoders & spindle modules');
  }
  if (/siemens|simatic|sinamics|simodrive|6es7|6av2|6sn1|a5e/.test(haystack)) {
    add('Siemens Automation Parts', '/categories/siemens', 'SIMATIC PLCs, HMI panels, IPC workstations & SINAMICS drive modules');
  }
  if (/yaskawa|sgdb|sgdh|sgdv|sgmg|servopack/.test(haystack)) {
    add('Yaskawa Servo Drives & Motors', '/categories/yaskawa', 'Sigma series ServoPacks, AC servo motors & motion controllers');
  }
  if (/mitsubishi|melservo|mr-j|mds-|melsec/.test(haystack)) {
    add('Mitsubishi Servo & PLC Parts', '/categories/mitsubishi', 'MELSERVO amplifiers, cables, batteries & MELSEC automation modules');
  }
  if (/keyence|gl-v|lj-s|tm-x/.test(haystack)) {
    add('KEYENCE Sensors & Vision', '/categories/keyence', 'Safety light curtains, 3D laser profilers & optical measurement systems');
  }
  if (/abb|3hac|robot/.test(haystack)) {
    add('ABB Automation & Robot Parts', '/categories/abb', 'Industrial robot spares, safety relays & drive components');
  }
  if (/lenze|delta|rexroth|omron|vfd|servo|spindle|control board|motor/.test(haystack)) {
    add('Browse All Brand Categories', '/categories', 'Explore bench-tested spare parts across FANUC, Siemens, Mitsubishi, Yaskawa, Keyence & more');
  }
  if (links.length < 2) {
    add('FANUC CNC Spare Parts', '/categories/fanuc', 'Bench-tested FANUC servo drives, motors & control boards with 12-month warranty');
    add('Siemens Automation Parts', '/categories/siemens', 'SIMATIC PLC, HMI & SINAMICS drive spare parts shipped worldwide');
  }
  return links.slice(0, 4);
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  try {
    const article = await getArticleBySlug(slug);
    const baseUrl = getSiteUrl();
    const canonicalUrl = `${baseUrl}/news/${article.slug}`;

    const rawTitle = (article.meta_title || '').trim() || article.title;
    const metaTitle = /\bvcocnc\b/i.test(rawTitle) ? rawTitle : `${rawTitle} | Vcocnc`;
    const metaDescription =
      (article.meta_description || '').trim() ||
      article.summary ||
      `${article.title} - Technical guide from Vcocnc.`;
    const metaKeywords =
      (article.meta_keywords || '').trim() ||
      [article.title, 'CNC spare parts', 'industrial automation', 'technical guide'].join(', ');

    const images = article.featured_image ? [article.featured_image] : [DEFAULT_OG_IMAGE.url];

    return {
      title: { absolute: metaTitle },
      description: metaDescription,
      keywords: metaKeywords,
      openGraph: {
        title: metaTitle,
        description: metaDescription,
        type: 'article',
        url: canonicalUrl,
        images,
        publishedTime: article.published_at || article.created_at,
        modifiedTime: article.updated_at,
        authors: article.author?.full_name ? [article.author.full_name] : ['Vcocnc Technical Engineering Team'],
      },
      alternates: { canonical: canonicalUrl },
      twitter: {
        card: 'summary_large_image',
        title: metaTitle,
        description: metaDescription,
        images,
      },
    };
  } catch {
    return {
      title: { absolute: 'Article Not Found | Vcocnc' },
      description: 'The requested article could not be found.',
      robots: { index: false, follow: false },
    };
  }
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const article = await getArticleBySlug(slug);

  let relatedArticles: Article[] = [];
  try {
    const listRes = await NewsService.getArticles({ page: 1, page_size: 8, is_published: 'true' });
    relatedArticles = (listRes.data || [])
      .filter((item) => item.slug !== article.slug)
      .slice(0, 3);
  } catch {
    relatedArticles = [];
  }

  const relatedCategories = deriveContextualCategories(article);

  const baseUrl = getSiteUrl();
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'BlogPosting',
    headline: article.title,
    description: article.summary || article.meta_description || '',
    image: article.featured_image || `${baseUrl}${DEFAULT_OG_IMAGE.url}`,
    datePublished: article.published_at || article.created_at,
    dateModified: article.updated_at,
    url: `${baseUrl}/news/${article.slug}`,
    articleSection: 'CNC & Industrial Automation Technical Guides',
    ...(article.meta_keywords ? { keywords: article.meta_keywords } : {}),
    author: buildAuthorNode(article.author?.full_name, baseUrl),
    publisher: {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: 'Vcocnc',
      url: baseUrl,
      logo: { '@type': 'ImageObject', url: `${baseUrl}/android-chrome-512x512.png` },
    },
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': `${baseUrl}/news/${article.slug}`,
    },
  };

  const breadcrumbData = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Home', item: baseUrl },
      { '@type': 'ListItem', position: 2, name: 'News & Technical Guides', item: `${baseUrl}/news` },
      {
        '@type': 'ListItem',
        position: 3,
        name: article.title,
        item: `${baseUrl}/news/${article.slug}`,
      },
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\u003c') }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbData).replace(/</g, '\u003c') }}
      />
      <ArticleDetailClient
        article={article}
        body={<MarkdownContent content={article.content} className="max-w-none text-lg" />}
        relatedArticles={relatedArticles}
        relatedCategories={relatedCategories}
      />
    </>
  );
}
