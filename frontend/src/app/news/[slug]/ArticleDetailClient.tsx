'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CalendarDaysIcon, EyeIcon, ArrowLeftIcon, UserIcon, WrenchScrewdriverIcon, ArrowRightIcon } from '@heroicons/react/24/outline';
import Layout from '@/components/layout/Layout';
import type { Article } from '@/types';

export interface RelatedCategoryLink {
  label: string;
  href: string;
  description: string;
}

function estimateReadTime(content: string): number {
  const words = content.split(/\s+/).length;
  return Math.max(1, Math.ceil(words / 200));
}

// `body` is the article Markdown rendered on the server (see page.tsx), so
// react-markdown/remark never ship to the browser.
export default function ArticleDetailClient({
  article,
  body,
  relatedArticles = [],
  relatedCategories = [],
}: {
  article: Article;
  body: ReactNode;
  relatedArticles?: Article[];
  relatedCategories?: RelatedCategoryLink[];
}) {
  const readTime = estimateReadTime(article.content);
  const authorDisplay =
    article.author?.full_name && !/^(admin|administrator|vcocnc)$/i.test(article.author.full_name.trim())
      ? article.author.full_name
      : 'Vcocnc Technical Engineering Team';

  return (
    <Layout>
      <div className="bg-white min-h-screen">
        {/* Hero */}
        {article.featured_image && (
          <div className="relative h-[300px] sm:h-[400px] lg:h-[500px] bg-gray-900">
            <img
              src={article.featured_image}
              alt={article.title}
              className="w-full h-full object-cover opacity-80"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent" />
          </div>
        )}

        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          {/* Breadcrumb */}
          <nav className="py-4 text-sm" aria-label="Breadcrumb">
            <ol className="flex items-center gap-2 text-gray-500">
              <li>
                <Link href="/" className="hover:text-yellow-700">Home</Link>
              </li>
              <li>/</li>
              <li>
                <Link href="/news" className="hover:text-yellow-700">News &amp; Guides</Link>
              </li>
              <li>/</li>
              <li className="text-gray-900 truncate max-w-[240px]">{article.title}</li>
            </ol>
          </nav>

          {/* Article Header */}
          <header className={`${article.featured_image ? '-mt-24 relative z-10' : 'mt-4'}`}>
            <div className={`${article.featured_image ? 'bg-white rounded-t-2xl p-6 sm:p-8 shadow-sm' : ''}`}>
              <h1 className="text-3xl sm:text-4xl font-bold text-gray-900 leading-tight mb-4">
                {article.title}
              </h1>
              {article.summary && (
                <div className="rounded-xl border border-yellow-200 bg-yellow-50/70 p-4 mb-6 text-base text-gray-800 leading-relaxed">
                  <span className="font-semibold text-gray-900">Key Takeaway: </span>
                  {article.summary}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-4 text-sm text-gray-500 pb-6 border-b border-gray-200">
                <span className="flex items-center gap-1.5">
                  <UserIcon className="h-4 w-4" />
                  {authorDisplay}
                </span>
                <span className="flex items-center gap-1.5">
                  <CalendarDaysIcon className="h-4 w-4" />
                  {new Date(article.published_at || article.created_at).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })}
                </span>
                <span className="flex items-center gap-1.5">
                  <EyeIcon className="h-4 w-4" />
                  {article.view_count} views
                </span>
                <span>{readTime} min read</span>
              </div>
            </div>
          </header>

          {/* Article Content */}
          <article className="py-8 sm:py-10">
            {body}
          </article>

          {/* Related Spare Parts Categories & Engineering Support CTA */}
          {relatedCategories.length > 0 && (
            <section className="my-8 rounded-2xl border border-gray-200 bg-gray-50 p-6 sm:p-8">
              <div className="flex items-center gap-2 text-gray-900 mb-2">
                <WrenchScrewdriverIcon className="h-5 w-5 text-yellow-600" />
                <h2 className="text-xl font-bold">Related Replacement Parts &amp; Brand Catalogs</h2>
              </div>
              <p className="text-sm text-gray-600 mb-5">
                All replacement units are inspected at our 5,000 sqm Kunshan drive center and backed by a 12-month warranty with tracked worldwide shipping.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
                {relatedCategories.map((cat) => (
                  <Link
                    key={cat.href}
                    href={cat.href}
                    className="group rounded-xl border border-gray-200 bg-white p-4 hover:border-yellow-500 hover:shadow-sm transition-all"
                  >
                    <div className="flex items-center justify-between font-semibold text-gray-900 group-hover:text-yellow-700">
                      <span>{cat.label}</span>
                      <ArrowRightIcon className="h-4 w-4 shrink-0" />
                    </div>
                    <p className="mt-1 text-xs text-gray-600 leading-relaxed">{cat.description}</p>
                  </Link>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Link
                  href="/contact"
                  className="inline-flex items-center gap-2 rounded-lg bg-yellow-500 px-5 py-2.5 text-sm font-semibold text-gray-950 hover:bg-yellow-400 transition-colors"
                >
                  Request Compatibility Check &amp; Quote
                </Link>
                <Link
                  href="/products"
                  className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-5 py-2.5 text-sm font-semibold text-gray-800 hover:border-gray-400 transition-colors"
                >
                  Search Parts by SKU
                </Link>
              </div>
            </section>
          )}

          {/* Related Technical Guides */}
          {relatedArticles.length > 0 && (
            <section className="my-8 pt-8 border-t border-gray-200">
              <h2 className="text-xl font-bold text-gray-900 mb-4">More Technical Guides</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {relatedArticles.map((rel) => (
                  <Link
                    key={rel.id}
                    href={`/news/${rel.slug}`}
                    className="group rounded-xl border border-gray-200 bg-white p-4 hover:border-yellow-500 hover:shadow-sm transition-all flex flex-col"
                  >
                    <h3 className="text-sm font-semibold text-gray-900 group-hover:text-yellow-700 line-clamp-2 mb-2">
                      {rel.title}
                    </h3>
                    {rel.summary && (
                      <p className="text-xs text-gray-600 line-clamp-3 flex-1">{rel.summary}</p>
                    )}
                    <span className="mt-3 text-xs font-medium text-yellow-700 inline-flex items-center gap-1">
                      Read guide <ArrowRightIcon className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          )}

          {/* Back to News */}
          <div className="border-t border-gray-200 py-8">
            <Link
              href="/news"
              className="inline-flex items-center gap-2 text-yellow-700 hover:text-yellow-800 font-medium"
            >
              <ArrowLeftIcon className="h-4 w-4" />
              Back to News &amp; Technical Guides
            </Link>
          </div>
        </div>
      </div>
    </Layout>
  );
}
