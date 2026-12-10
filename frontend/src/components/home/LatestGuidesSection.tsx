import Link from 'next/link';
import type { Article } from '@/types';

async function getLatestPublishedGuides(): Promise<Article[]> {
  if (process.env.NEXT_PHASE === 'phase-production-build') return [];
  const backendUrl = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
  try {
    const res = await fetch(
      `${backendUrl}/api/v1/public/news?page=1&page_size=4`,
      { next: { revalidate: 300, tags: ['news'] }, signal: AbortSignal.timeout(3500) }
    );
    if (!res.ok) return [];
    const payload = await res.json();
    const list = Array.isArray(payload?.data?.data) ? payload.data.data : [];
    return list.slice(0, 4);
  } catch {
    return [];
  }
}

export default async function LatestGuidesSection() {
  const guides = await getLatestPublishedGuides();
  if (guides.length === 0) return null;

  return (
    <section className="py-16 bg-gray-50 border-t border-gray-200" aria-labelledby="latest-guides-heading">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-10">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-yellow-700">
              Engineering Knowledge Base
            </p>
            <h2 id="latest-guides-heading" className="mt-2 text-2xl sm:text-3xl font-black tracking-tight text-gray-900">
              Latest CNC &amp; Automation Technical Guides
            </h2>
            <p className="mt-2 text-sm sm:text-base text-gray-600 max-w-2xl">
              Field-tested troubleshooting steps, drive replacement checklists, and pre-power-up verification guides from our Kunshan service team.
            </p>
          </div>
          <Link
            href="/news"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-yellow-700 hover:text-yellow-800 shrink-0"
          >
            View all guides &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
          {guides.map((guide) => (
            <Link
              key={guide.id}
              href={`/news/${guide.slug}`}
              className="group bg-white rounded-xl border border-gray-200 p-5 hover:border-yellow-500 hover:shadow-md transition-all flex flex-col"
            >
              <div className="text-xs text-gray-400 mb-2">
                {new Date(guide.published_at || guide.created_at).toLocaleDateString('en-US', {
                  year: 'numeric',
                  month: 'short',
                  day: 'numeric',
                })}
              </div>
              <h3 className="text-base font-bold text-gray-900 group-hover:text-yellow-700 transition-colors line-clamp-2 mb-2">
                {guide.title}
              </h3>
              {guide.summary && (
                <p className="text-sm text-gray-600 line-clamp-3 flex-1 leading-relaxed">
                  {guide.summary}
                </p>
              )}
              <span className="mt-4 text-xs font-semibold text-yellow-700">
                Read technical guide &rarr;
              </span>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
