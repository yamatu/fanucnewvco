import { Metadata } from 'next';
import { Suspense } from 'react';
import { getSiteUrl } from '@/lib/url';
import { NewsService } from '@/services/news.service';
import { DEFAULT_OG_IMAGE } from '@/lib/seo';
import NewsPageClient from './NewsPageClient';

export async function generateMetadata({ searchParams }: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}): Promise<Metadata> {
  const params = await searchParams;
  const search = params.search;

  let title = 'CNC & Industrial Automation News & Technical Guides | Vcocnc';
  let description = 'CNC troubleshooting checklists, servo drive & motor replacement guides, part-number verification tips, and industrial automation news covering FANUC, Siemens, Mitsubishi, Yaskawa, Keyence & ABB.';

  if (search) {
    title = `Search: ${search} - News & Technical Guides | Vcocnc`;
    description = `Search results for "${search}" in Vcocnc CNC technical guides and industrial automation articles.`;
  }

  const baseUrl = getSiteUrl();
  const hasSearch = typeof search === 'string' && search.trim().length > 0;
  const pageNum = parseInt((params.page as string) || '1', 10);
  const isNonCanonical = hasSearch || (Number.isFinite(pageNum) && pageNum > 1);

  return {
    title: { absolute: title },
    description,
    robots: isNonCanonical ? { index: false, follow: true } : { index: true, follow: true },
    keywords: [
      'CNC technical guides',
      'industrial automation news',
      'FANUC troubleshooting',
      'Siemens automation guides',
      'servo drive replacement checklist',
      'Yaskawa Mitsubishi Keyence CNC parts',
      search,
    ].filter(Boolean).join(', '),
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${baseUrl}/news`,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [DEFAULT_OG_IMAGE.url],
    },
    alternates: {
      canonical: `${baseUrl}/news`,
    },
  };
}

async function getServerSideData(searchParams: { [key: string]: string | string[] | undefined }) {
  const search = searchParams.search;
  const page = parseInt((searchParams.page as string) || '1', 10);
  const searchStr = typeof search === 'string' && search.trim() ? search.trim() : undefined;

  try {
    const data = await NewsService.getArticles({
      search: searchStr,
      page,
      page_size: 12,
      is_published: 'true',
    });

    return {
      articles: data.data || [],
      totalPages: data.total_pages || 1,
      total: data.total || 0,
      currentPage: page,
      searchQuery: (search as string) || '',
    };
  } catch (error) {
    console.error('Failed to fetch news:', error);
    return {
      articles: [],
      totalPages: 1,
      total: 0,
      currentPage: 1,
      searchQuery: '',
    };
  }
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>
}) {
  const params = await searchParams;
  const serverData = await getServerSideData(params);

  const baseUrl = getSiteUrl();
  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'Vcocnc CNC & Industrial Automation Technical Guides & News',
    description: 'Troubleshooting guides, replacement checklists, and technical articles covering FANUC, Siemens, Mitsubishi, Yaskawa, Keyence and ABB industrial automation spare parts.',
    url: `${baseUrl}/news`,
    publisher: {
      '@type': 'Organization',
      '@id': `${baseUrl}/#organization`,
      name: 'Vcocnc',
      url: baseUrl,
      logo: { '@type': 'ImageObject', url: `${baseUrl}/android-chrome-512x512.png` },
    },
    blogPost: serverData.articles.slice(0, 10).map((article: any) => ({
      '@type': 'BlogPosting',
      headline: article.title,
      description: article.summary || article.meta_description || '',
      url: `${baseUrl}/news/${article.slug}`,
      datePublished: article.published_at || article.created_at,
      dateModified: article.updated_at,
      image: article.featured_image || `${baseUrl}${DEFAULT_OG_IMAGE.url}`,
      author: buildAuthorNode(article.author?.full_name, baseUrl),
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\u003c') }}
      />
      <Suspense
        fallback={
          <div className="min-h-screen flex items-center justify-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-600" />
          </div>
        }
      >
        <NewsPageClient initialData={serverData} searchParams={params} />
      </Suspense>
    </>
  );
}
