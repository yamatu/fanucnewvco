import { NextResponse } from 'next/server'
import { getRequestBaseUrl } from '@/lib/request-url'
import { NewsService } from '@/services/news.service'
import { sitemapUnavailable } from '@/lib/product-sitemap'
import type { Article } from '@/types'

export const dynamic = 'force-dynamic'
export const revalidate = 3600 // 1 hour

export async function GET() {
  const baseUrl = await getRequestBaseUrl()
  try {
    // The news API caps page_size at 100 (larger values fall back to 20), so
    // walk every page instead of asking for one oversized page.
    const articles: Article[] = []
    for (let page = 1; page <= 200; page++) {
      const response = await NewsService.getArticles({ page, page_size: 100, is_published: 'true' })
      const batch = response.data || []
      articles.push(...batch)
      if (batch.length < 100 || page >= (response.total_pages || 0)) break
    }

    const latestArticleLastMod = articles.reduce((latest, article) => {
      const candidate = article.updated_at || article.published_at || article.created_at;
      if (!candidate) return latest;
      const iso = new Date(candidate).toISOString();
      return !latest || iso > latest ? iso : latest;
    }, '') || '2026-12-09T00:00:00.000Z';

    const urls = [
      // News listing page
      {
        url: `${baseUrl}/news`,
        lastModified: latestArticleLastMod,
      },
      // Individual article pages
      ...articles.map((article) => ({
        url: `${baseUrl}/news/${article.slug}`,
        lastModified: article.updated_at
          ? new Date(article.updated_at).toISOString()
          : article.published_at
            ? new Date(article.published_at).toISOString()
            : new Date().toISOString(),
      })),
    ]

    const sitemap =
      `<?xml version="1.0" encoding="UTF-8"?>\n` +
      `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
      urls
        .map(
          (u) =>
            `  <url>\n    <loc>${u.url}</loc>\n    <lastmod>${u.lastModified}</lastmod>\n  </url>`
        )
        .join('\n') +
      `\n</urlset>`

    return new NextResponse(sitemap, {
      headers: {
        'Content-Type': 'application/xml',
        'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      },
    })
  } catch (error) {
    console.error('Error generating news sitemap:', error)
    return sitemapUnavailable()
  }
}
