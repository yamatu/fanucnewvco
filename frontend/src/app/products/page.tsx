import { cache } from 'react';
import { Metadata } from 'next';
import { permanentRedirect } from 'next/navigation';
import { Suspense } from 'react';
import { ProductService } from '@/services/product.service';
import { CategoryService } from '@/services/category.service';
import type { Category, CategoryNavigationNode, Product } from '@/types';
import { buildCompactSidebarTree, toSlimListingProduct } from '@/lib/category-listing';
import { getSiteUrl } from '@/lib/url';
import { DEFAULT_OG_IMAGE } from '@/lib/seo';
import { toProductPathId } from '@/lib/utils';
import ProductsPageClient from './ProductsPageClient';
import ScrollRestorer from '@/components/common/ScrollRestorer';

type SearchParamValue = string | string[] | undefined;
type PageSearchParams = { [key: string]: SearchParamValue };
type CategoryNode = Category & { children?: CategoryNode[] };
const getCachedCompactCategories = cache(async (): Promise<Category[]> => {
  const backend = (process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080').replace(/\/+$/, '');
  try {
    const res = await fetch(`${backend}/api/v1/public/categories?compact=1`, {
      next: { revalidate: 300, tags: ['categories'] },
      signal: AbortSignal.timeout(4000),
    });
    if (res.ok) {
      const payload = (await res.json()) as { success?: boolean; data?: Category[] };
      if (payload.success && Array.isArray(payload.data)) return payload.data;
    }
  } catch {
    // Fallback
  }
  return CategoryService.getCategories();
});

type ProductsPageServerData = {
  products: Product[];
  totalPages: number;
  total: number;
  categories: CategoryNavigationNode[];
  totalCategoryRoots: number;
  currentPage: number;
  selectedCategory: string;
  searchQuery: string;
};

function getFirstParamValue(value: SearchParamValue): string | undefined {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    return trimmed || undefined;
  }

  if (Array.isArray(value)) {
    const firstNonEmpty = value.find((item) => typeof item === 'string' && item.trim().length > 0);
    return firstNonEmpty?.trim();
  }

  return undefined;
}

function findCategoryByParam(nodes: CategoryNode[], rawValue: string): CategoryNode | null {
  const normalized = rawValue.trim().toLowerCase();
  const exact = rawValue.trim();

  for (const node of nodes) {
    if (String(node.id) === exact) return node;
    if (typeof node.slug === 'string' && node.slug.toLowerCase() === normalized) return node;
    if (typeof node.path === 'string' && node.path.toLowerCase() === normalized) return node;

    if (Array.isArray(node.children) && node.children.length > 0) {
      const hit = findCategoryByParam(node.children, rawValue);
      if (hit) return hit;
    }
  }

  return null;
}

function getCategoryPath(category: CategoryNode | null): string | null {
  const path = category?.path || category?.slug;
  if (typeof path !== 'string' || !path.trim()) return null;
  return `/categories/${path}`;
}

function buildCategoryRedirectPath(category: CategoryNode | null, params: PageSearchParams): string | null {
  const categoryPath = getCategoryPath(category);
  if (!categoryPath) return null;

  const redirectParams = new URLSearchParams();
  const passthroughKeys = ['brand', 'sort_dir', 'page', 'page_size', 'sort_by', 'sort_order', 'min_price', 'max_price'];

  for (const key of passthroughKeys) {
    const value = getFirstParamValue(params[key]);
    if (!value) continue;
    if (key === 'page' && value === '1') continue;
    if (key === 'page_size' && value === '12') continue;
    redirectParams.set(key, value);
  }

  const queryString = redirectParams.toString();
  return queryString ? `${categoryPath}?${queryString}` : categoryPath;
}

async function resolveCategory(rawValue?: string): Promise<CategoryNode | null> {
  if (!rawValue) return null;

  try {
    const categories = await getCachedCompactCategories();
    return findCategoryByParam(categories as CategoryNode[], rawValue);
  } catch {
    return null;
  }
}

function hasNonCanonicalProductsParams(params: PageSearchParams): boolean {
  const page = Number.parseInt(getFirstParamValue(params.page) || '1', 10);
  if (Number.isFinite(page) && page > 1) return true;
  if (getFirstParamValue(params.search)) return true;
  if (getFirstParamValue(params.brand)) return true;
  if (getFirstParamValue(params.min_price)) return true;
  if (getFirstParamValue(params.max_price)) return true;
  const pageSize = getFirstParamValue(params.page_size);
  if (pageSize && pageSize !== '12') return true;
  const sortBy = getFirstParamValue(params.sort_by);
  if (sortBy && sortBy !== 'created_at') return true;
  const sortOrder = getFirstParamValue(params.sort_order) || getFirstParamValue(params.sort_dir);
  if (sortOrder && sortOrder !== 'desc') return true;
  return false;
}

// Generate dynamic metadata for products page
export async function generateMetadata({ searchParams }: {
  searchParams: Promise<PageSearchParams>
}): Promise<Metadata> {
  const params = await searchParams;
  const categoryParam = getFirstParamValue(params.category_id) || getFirstParamValue(params.category);
  const searchQuery = getFirstParamValue(params.search);
  const hasSearch = !!searchQuery;
  const page = Math.max(1, Number.parseInt(getFirstParamValue(params.page) || '1', 10) || 1);
  const isNonCanonical = hasNonCanonicalProductsParams(params);

  let title = 'CNC & Industrial Automation Spare Parts | Vcocnc';
  let description = 'Browse 150,000+ CNC drive, servo motor, power supply and industrial automation spare parts from FANUC, Mitsubishi, Yaskawa, Siemens, ABB and 20+ brands. 12-month warranty and worldwide shipping since 2005.';
  const baseUrl = getSiteUrl();

  if (categoryParam && !hasSearch && !getFirstParamValue(params.brand)) {
    const category = await resolveCategory(categoryParam);
    const categoryPath = getCategoryPath(category);

    if (category && categoryPath) {
      title = `${category.name} - Parts | Vcocnc`;
      description = `Professional ${category.name} for CNC and industrial automation systems. High-quality replacement components with worldwide shipping.`;
      const catUrl = `${baseUrl}${categoryPath}`;

      return {
        title: { absolute: title },
        description,
        robots: isNonCanonical ? { index: false, follow: true } : { index: true, follow: true },
        keywords: [
          'CNC parts', 'industrial automation', 'servo motors', 'PCB boards',
          'I/O modules', 'control units', category.name,
        ].filter(Boolean).join(', '),
        openGraph: {
          title,
          description,
          type: 'website',
          url: catUrl,
          images: [DEFAULT_OG_IMAGE],
        },
        alternates: {
          canonical: catUrl,
        },
      };
    }
  }

  if (hasSearch) {
    title = `Search: ${searchQuery} - Parts | Vcocnc`;
    description = `Search results for "${searchQuery}" in industrial automation parts and components. Professional supplier since 2005.`;
  } else if (page > 1) {
    title = `CNC & Industrial Automation Parts - Page ${page} | Vcocnc`;
  }

  return {
    title: { absolute: title },
    description,
    robots: isNonCanonical ? { index: false, follow: true } : { index: true, follow: true },
    keywords: [
      'CNC parts', 'industrial automation', 'servo motors', 'PCB boards',
      'I/O modules', 'control units', searchQuery,
    ].filter(Boolean).join(', '),
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${baseUrl}/products`,
      images: [DEFAULT_OG_IMAGE],
    },
    alternates: {
      canonical: `${baseUrl}/products`,
    },
  };
}

// Compact sidebar tree & slim product helpers live in @/lib/category-listing.

// Server-side data fetching for SEO
async function getServerSideData(searchParams: PageSearchParams): Promise<ProductsPageServerData> {
  const categoryId = getFirstParamValue(searchParams.category_id) || getFirstParamValue(searchParams.category);
  const search = getFirstParamValue(searchParams.search);
  const rawPage = Number(getFirstParamValue(searchParams.page) || '1');
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const rawPageSize = Number(getFirstParamValue(searchParams.page_size) || '12');
  const pageSize = Number.isSafeInteger(rawPageSize) && rawPageSize > 0 ? Math.min(rawPageSize, 100) : 12;
  const sortBy = getFirstParamValue(searchParams.sort_by) || 'created_at';
  const allowedSorts = ['created_at', 'updated_at', 'price', 'name', 'stock_quantity', 'is_featured'] as const;
  const sortColumn = allowedSorts.find((value) => value === sortBy) || 'created_at';
  const sortDirection = (getFirstParamValue(searchParams.sort_dir) || getFirstParamValue(searchParams.sort_order)) === 'asc' ? 'asc' : 'desc';
  const priceValue = (key: string) => {
    const raw = getFirstParamValue(searchParams[key]);
    const value = Number(raw);
    return raw && Number.isFinite(value) && value >= 0 ? value : undefined;
  };

  try {
    // Fetch products and categories in parallel to reduce TTFB
    const [productsData, categories] = await Promise.all([
      ProductService.getProducts({
        search,
        category_id: categoryId,
        include_descendants: categoryId ? 'true' : undefined,
        is_active: 'true',
        page,
        page_size: pageSize,
        brand: getFirstParamValue(searchParams.brand),
        min_price: priceValue('min_price'),
        max_price: priceValue('max_price'),
        sort_by: sortColumn,
        sort_dir: sortDirection,
      }),
      getCachedCompactCategories(),
    ]);

    const lastPage = Math.max(1, Math.ceil((productsData.total || 0) / pageSize));
    if (page > lastPage) return getServerSideData({ ...searchParams, page: String(lastPage) });
    const parsedCategoryId = categoryId ? Number.parseInt(categoryId, 10) : null;
    const { tree: compactCategories, totalRootCount } = buildCompactSidebarTree(
      categories || [],
      Number.isFinite(parsedCategoryId) ? parsedCategoryId : null,
      { topRootLimit: 24 },
    );

    return {
      products: (productsData.data || []).map(toSlimListingProduct),
      totalPages: Math.ceil((productsData.total || 0) / pageSize),
      total: productsData.total || 0,
      categories: compactCategories,
      totalCategoryRoots: totalRootCount,
      currentPage: page,
      selectedCategory: categoryId || '',
      searchQuery: search || '',
    };
  } catch (error) {
    console.error('Failed to fetch server-side data:', error);
    throw error;
  }
}

// Force no cache for this page to ensure fresh data for crawlers
export const dynamic = 'force-dynamic';
export const revalidate = 0;

// Main server component
export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>
}) {
  const params = await searchParams;
  const categoryParam = getFirstParamValue(params.category_id) || getFirstParamValue(params.category);
  const hasSearch = !!getFirstParamValue(params.search);

  if (categoryParam && !hasSearch && !getFirstParamValue(params.brand)) {
    const category = await resolveCategory(categoryParam);
    const redirectPath = buildCategoryRedirectPath(category, params);

    if (redirectPath) {
      permanentRedirect(redirectPath);
    }
  }

  const serverData = await getServerSideData(params);
  const requestedPage = getFirstParamValue(params.page);
  if (requestedPage && requestedPage !== String(serverData.currentPage)) {
    const normalized = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
      const first = getFirstParamValue(value);
      if (first && key !== 'page') normalized.set(key, first);
    }
    if (serverData.currentPage > 1) normalized.set('page', String(serverData.currentPage));
    permanentRedirect(`/products${normalized.size ? `?${normalized}` : ''}`);
  }

  // Generate CollectionPage + lightweight ItemList structured data (avoid
  // emitting invalid zero-price Offer/Product nodes on catalogue listing pages).
  const generateListingStructuredData = (data: ProductsPageServerData) => {
    const baseUrl = getSiteUrl().replace(/\/+$/, '');

    return {
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${baseUrl}/products#webpage`,
      'name': 'CNC & Industrial Automation Spare Parts',
      'description': 'Browse stocked and available CNC and industrial automation replacement parts from FANUC, Siemens, Mitsubishi, Schneider, ABB, SICK and 20+ brands.',
      'url': `${baseUrl}/products`,
      'isPartOf': { '@id': `${baseUrl}/#website` },
      'mainEntity': {
        '@type': 'ItemList',
        'numberOfItems': data.total,
        'itemListElement': data.products.slice(0, 12).map((product, index: number) => ({
          '@type': 'ListItem',
          'position': index + 1,
          'name': product.name,
          'url': `${baseUrl}/products/${toProductPathId(product.sku)}`,
        })),
      },
      'breadcrumb': {
        '@type': 'BreadcrumbList',
        'itemListElement': [
          {
            '@type': 'ListItem',
            'position': 1,
            'name': 'Home',
            'item': baseUrl,
          },
          {
            '@type': 'ListItem',
            'position': 2,
            'name': 'Products',
            'item': `${baseUrl}/products`,
          },
        ],
      },
    };
  };

  const structuredData = generateListingStructuredData(serverData);

  return (
    <>
      <ScrollRestorer storageKey="products-scroll-y" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(structuredData).replace(/</g, '\\u003c'),
        }}
      />
      <Suspense fallback={
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-600"></div>
        </div>
      }>
        <ProductsPageClient
          initialData={serverData}
        />
      </Suspense>
    </>
  );
}
