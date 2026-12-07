'use client';

import { useState, useEffect, useRef, useCallback, useMemo, useId, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import Image from 'next/image';
import Link from 'next/link';
import {
  ShoppingCartIcon,
  CheckIcon,
  TruckIcon,
  ShieldCheckIcon,
  ArrowLeftIcon,
  GlobeAltIcon,
  ClockIcon,
  MagnifyingGlassIcon,
  ChevronDownIcon,
  EnvelopeIcon,
} from '@heroicons/react/24/outline';
import Layout from '@/components/layout/Layout';
import ProductImageViewer from '@/components/product/ProductImageViewer';
import ProductReviews, { RatingStars, summarizeReviews } from '@/components/product/ProductReviews';
import ProductSEO from '@/components/seo/ProductSEO';
import { ProductService } from '@/services/product.service';
import { CategoryService } from '@/services/category.service';
import { ShippingRateService } from '@/services/shipping-rate.service';
import type { ShippingRatePublic, ShippingQuote } from '@/services/shipping-rate.service';
import type { PaginationResponse, Product, ProductImage, Category } from '@/types';
import type { MerchantShippingQuoteItem } from '@/services/shipping.server';
import { queryKeys } from '@/lib/react-query';
import { formatCurrency, getDefaultProductImageWithSku, getProductImageUrl, isDefaultProductImageUrl, withDefaultImageWidth, hasProductPrice, toProductPathId } from '@/lib/utils';
import { buildQuoteProductContext, useQuoteModalStore } from '@/store/quote-modal.store';
import { descriptionParameterKeys, normalizeDescriptionParameterKey } from '@/lib/product-description-parameters';
import { buildDisplayedProductDescription, descriptionFingerprint } from '@/lib/product-description-display';
import {
  buildProductFaqs,
  customCompatibilityInfo,
  customInstallationGuide,
  customMaintenanceTips,
  extraSpecRows,
  resolveLeadTime,
  resolveWarrantyPeriod,
  WARRANTY_COVERAGE_TEXT,
} from '@/lib/product-content';
import { buildSemanticProductName } from '@/lib/product-seo';
import { useCartStore } from '@/store/cart.store';
import QuantityPicker from '@/components/cart/QuantityPicker';
import { useRouter } from 'next/navigation';

// The server normally passes the description already rendered from Markdown,
// so react-markdown stays out of the page bundle. This lazy chunk is only
// fetched if the client ends up showing a description the server did not render.
const MarkdownContent = dynamic(() => import('@/components/MarkdownContent'));

interface ProductDetailClientProps {
  productSku: string;
  initialProduct?: Product;
  // Server-rendered context; when absent the client fetches it after hydration.
  initialCategory?: Category;
  initialCategoryBreadcrumb?: Category[];
  initialRelatedProducts?: PaginationResponse<Product>;
  // null = the server looked the category up and it has no nested path.
  initialCategoryPath?: string | null;
  // Canonical site origin (same source as the page's canonical URL).
  siteUrl?: string;
  merchantShippingQuotes?: MerchantShippingQuoteItem[];
  referenceDate?: string;
  // Server-rendered Markdown description and the fingerprint of its source text.
  renderedDescription?: ReactNode;
  renderedDescriptionKey?: string;
}

function parseTechnicalSpecs(raw?: string): Record<string, string> | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) && Object.keys(parsed).length > 0) {
      return parsed as Record<string, string>;
    }
  } catch { /* ignore */ }
  return null;
}

function FAQAccordionItem({ question, answer }: { question: string; answer: string }) {
  const [open, setOpen] = useState(false);
  const answerId = useId();
  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={answerId}
        className="flex w-full items-center justify-between px-6 py-4 text-left text-sm font-medium text-gray-900 hover:bg-gray-50"
      >
        <span>{question}</span>
        <ChevronDownIcon
          className={`h-5 w-5 text-gray-500 transition-transform duration-200 ${open ? 'rotate-180' : ''}`}
        />
      </button>
      {/*
        The answer stays in the server-rendered HTML (only hidden while
        collapsed) so the visible FAQ matches the FAQPage structured data.
      */}
      <div
        id={answerId}
        hidden={!open}
        className="px-6 pb-4 text-sm text-gray-700 leading-relaxed"
      >
        {answer}
      </div>
    </div>
  );
}

export default function ProductDetailClient({
  productSku,
  initialProduct,
  initialCategory,
  initialCategoryBreadcrumb,
  initialRelatedProducts,
  initialCategoryPath,
  siteUrl,
  merchantShippingQuotes = [],
  referenceDate,
  renderedDescription,
  renderedDescriptionKey,
}: ProductDetailClientProps) {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [justAdded, setJustAdded] = useState(false);
  const [showBuyBar, setShowBuyBar] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  const justAddedTimer = useRef<number | undefined>(undefined);

  const [shippingCountry, setShippingCountry] = useState('');
  const [shippingQuote, setShippingQuote] = useState<ShippingQuote | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingError, setShippingError] = useState('');
  const [countrySearch, setCountrySearch] = useState('');
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const countryInputRef = useRef<HTMLInputElement>(null);
  const countryDropdownRef = useRef<HTMLDivElement>(null);

  const { addItem } = useCartStore();
  const openQuoteModal = useQuoteModalStore((state) => state.openQuoteModal);
  const router = useRouter();

  // Fetch product details by SKU
  const { data: product, isLoading, error } = useQuery({
    queryKey: queryKeys.products.detailBySku(productSku),
    queryFn: () => ProductService.getProductBySku(productSku),
    enabled: !!productSku && !initialProduct,
    initialData: initialProduct,
    staleTime: 120000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: false,
  });

  // Category + breadcrumb normally come from the server; the trail endpoint is
  // a small fallback (never the full category tree or the category's products).
  const { data: fetchedTrail } = useQuery({
    queryKey: ['categoryTrail', product?.category_id],
    queryFn: () => CategoryService.getCategoryTrail(product!.category_id),
    enabled: !!product?.category_id && !initialCategory,
    staleTime: 300000,
  });
  const category = initialCategory ?? fetchedTrail?.category;
  const categoryBreadcrumb = initialCategoryBreadcrumb ?? fetchedTrail?.breadcrumb;
  const categoryPath = initialCategoryPath !== undefined ? initialCategoryPath : fetchedTrail?.category.path;

  // Fetch related products
  const { data: relatedProducts = { data: [] } as unknown as PaginationResponse<Product> } = useQuery<PaginationResponse<Product>>({
    queryKey: queryKeys.products.list({ category: product?.category_id }),
    queryFn: () => ProductService.getProducts({
      category_id: product?.category_id ? String(product.category_id) : undefined,
      page_size: 4
    }),
    enabled: !!product?.category_id && !initialRelatedProducts,
    initialData: initialRelatedProducts,
  });

  const resolveCategoryHref = () => {
    if (!product?.category_id) return null;
    if (categoryPath) return `/categories/${categoryPath}`;
    if (product?.category?.slug) return `/categories/${product.category.slug}`;
    return null;
  };

  // Shipping countries are identical for every product: load them once the
  // browser is idle (off the hydration/LCP path) and reuse them across product
  // views. On failure the calculator just stays hidden.
  const [shippingDataEnabled, setShippingDataEnabled] = useState(false);
  useEffect(() => {
    const idleWindow = window as Window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };
    if (idleWindow.requestIdleCallback) {
      const handle = idleWindow.requestIdleCallback(() => setShippingDataEnabled(true), { timeout: 2000 });
      return () => idleWindow.cancelIdleCallback?.(handle);
    }
    const timer = window.setTimeout(() => setShippingDataEnabled(true), 800);
    return () => window.clearTimeout(timer);
  }, []);
  const { data: shippingData } = useQuery({
    queryKey: ['shipping-rates', 'public-countries'],
    queryFn: async () => {
      const [countries, freeCountries] = await Promise.all([
        ShippingRateService.publicCountries(),
        ShippingRateService.publicFreeShippingCountries(),
      ]);
      return { countries, freeCodes: freeCountries.map((c) => c.country_code) };
    },
    enabled: shippingDataEnabled,
    staleTime: 30 * 60 * 1000,
    retry: false,
  });
  const shippingCountries = useMemo<ShippingRatePublic[]>(() => shippingData?.countries ?? [], [shippingData]);
  const freeShippingCodes = useMemo(() => new Set(shippingData?.freeCodes ?? []), [shippingData]);

  // Auto-calculate shipping when country changes
  useEffect(() => {
    if (!shippingCountry || !product) return;
    if (freeShippingCodes.has(shippingCountry)) {
      setShippingQuote(null);
      setShippingError('');
      return;
    }
    let cancelled = false;
    setShippingLoading(true);
    setShippingError('');
    (async () => {
      try {
        const weight = product.weight || 0.5;
        const quote = await ShippingRateService.quote(shippingCountry, weight);
        if (!cancelled) setShippingQuote(quote);
      } catch {
        if (!cancelled) setShippingError('Unable to calculate shipping for this destination');
      } finally {
        if (!cancelled) setShippingLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [shippingCountry, product, freeShippingCodes]);

  // Fuzzy-filtered countries for searchable dropdown
  const filteredCountries = useMemo(() => {
    if (!countrySearch.trim()) return shippingCountries;
    const q = countrySearch.toLowerCase();
    return shippingCountries.filter(c =>
      c.country_name.toLowerCase().includes(q) ||
      c.country_code.toLowerCase().includes(q)
    );
  }, [shippingCountries, countrySearch]);

  // Close country dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        countryDropdownRef.current &&
        !countryDropdownRef.current.contains(e.target as Node)
      ) {
        setCountryDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const selectCountry = useCallback((code: string, name: string) => {
    setShippingCountry(code);
    setCountrySearch(name);
    setCountryDropdownOpen(false);
  }, []);

  const handleWhatsAppInquiry = () => {
    if (!product) return;
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const text = [
      `Hi, I'd like to inquire about this product:`,
      ``,
      `Product: ${computedHeading}`,
      `SKU: ${product.sku}`,
      ...(hasProductPrice(product) ? [`Price: ${formatCurrency(product.price)}`] : []),
      ``,
      `Link: ${url}`,
      ``,
      `Please send me a quote. Thank you!`,
    ].join('\n');
    window.open(`https://wa.me/8613348028050?text=${encodeURIComponent(text)}`, '_blank');
  };

  const handleOpenQuoteModal = () => {
    if (!product) return;
    openQuoteModal(
      buildQuoteProductContext(product, {
        name: computedHeading,
        quantity,
        productUrl: `/products/${toProductPathId(product.sku)}`,
      })
    );
  };

  const handleBuyNow = () => {
    if (!product || !hasProductPrice(product)) return;
    addItem(product, quantity);
    router.push('/checkout/guest');
  };

  const handleAddToCart = () => {
    if (product && hasProductPrice(product)) {
      addItem(product, quantity);
      setJustAdded(true);
      window.clearTimeout(justAddedTimer.current);
      justAddedTimer.current = window.setTimeout(() => setJustAdded(false), 1800);
    }
  };

  const handleImageIndexChange = (index: number) => {
    setSelectedImageIndex(index);
  };

  // Mobile buy bar: shown once the main action buttons have scrolled above the viewport.
  const productId = product?.id;
  useEffect(() => {
    const el = actionsRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => setShowBuyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [productId]);

  // Lets the floating cart / WhatsApp buttons move up above the bar.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('has-buy-bar', showBuyBar);
    return () => root.classList.remove('has-buy-bar');
  }, [showBuyBar]);

  useEffect(() => () => window.clearTimeout(justAddedTimer.current), []);

  if (isLoading) {
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-600"></div>
        </div>
      </Layout>
    );
  }

  // Show Not Found when we have no product
  if (!product) {
    if (error || !isLoading) {
      return (
        <Layout>
          <div className="min-h-screen flex items-center justify-center">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-gray-900 mb-4">Product Not Found</h1>
              <p className="text-gray-600 mb-8">The product you&apos;re looking for doesn&apos;t exist.</p>
              <Link prefetch={false}
                href="/products"
                className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-yellow-600 hover:bg-yellow-700"
              >
                <ArrowLeftIcon className="h-4 w-4 mr-2" />
                Back to Products
              </Link>
            </div>
          </div>
        </Layout>
      );
    }
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-yellow-600"></div>
        </div>
      </Layout>
    );
  }

  // Below is identical rendering from original client component
  // ... to keep patch minimal, we re-use exactly the same JSX

  // Normalize image arrays
  const rawImages: string[] | ProductImage[] | string | ProductImage | null =
    product.image_urls && product.image_urls.length > 0
      ? product.image_urls
      : (product.images || []);

  const images: Array<string | ProductImage> = Array.isArray(rawImages)
    ? rawImages
    : (typeof rawImages === 'string'
        ? (() => {
            try {
              const parsed = JSON.parse(rawImages);
              if (Array.isArray(parsed)) return parsed as Array<string | ProductImage>;
            } catch {}
            return rawImages ? [rawImages] : [];
          })()
        : (rawImages && typeof rawImages === 'object'
            ? [rawImages]
            : []));

  const categoryName = product.category?.name || 'Part';
  const brandName = (product.brand || '').trim();
  const computedHeading = product.name || `${brandName} ${product.sku || ''} ${categoryName}`.trim();

  const specs = parseTechnicalSpecs(product.technical_specs);
  const reviewSummary = summarizeReviews(product.reviews);
  const descriptionToShow = buildDisplayedProductDescription(product);
  const useServerDescription = Boolean(renderedDescription)
    && renderedDescriptionKey === descriptionFingerprint(descriptionToShow);
  const categoryHref = resolveCategoryHref();
  const shownWarranty = resolveWarrantyPeriod(product);
  const shownLeadTime = resolveLeadTime(product);
  // Same builder as the FAQPage JSON-LD in ProductSEO.
  const activeFaqs = buildProductFaqs(product);
  const compatibilityText = customCompatibilityInfo(product);
  const installationText = customInstallationGuide(product);
  const maintenanceText = customMaintenanceTips(product);
  const describedParameters = descriptionParameterKeys(descriptionToShow);
  const extraSpecs = extraSpecRows(specs, product).filter(([key]) => !describedParameters.has(normalizeDescriptionParameterKey(key)));
  const resourceLinks = [
    product.datasheet_url ? { href: product.datasheet_url, label: 'Datasheet' } : null,
    product.manual_url ? { href: product.manual_url, label: 'Manual' } : null,
  ].filter(Boolean) as Array<{ href: string; label: string }>;

  return (
    <Layout>
      {/* Enhanced SEO with structured data */}
      <ProductSEO
        product={product}
        category={category}
        categoryBreadcrumb={categoryBreadcrumb}
        baseUrl={siteUrl}
        merchantShippingQuotes={merchantShippingQuotes}
        referenceDate={referenceDate}
      />

      <div className="min-h-screen bg-gray-50">
        {/* Breadcrumb */}
        <div className="bg-white border-b">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
            <nav className="flex items-center space-x-2 text-sm text-gray-500">
              <Link prefetch={false} href="/" className="hover:text-yellow-600">Home</Link>
              <span>/</span>
              <Link prefetch={false} href="/products" className="hover:text-yellow-600">Products</Link>
              <span>/</span>
              {product.category && (
                <>
                  {(() => {
                    const href = resolveCategoryHref();
                    if (!href) return <span>{product.category.name}</span>;
                    return (
                      <Link prefetch={false} href={href} className="hover:text-yellow-600">
                        {product.category.name}
                      </Link>
                    );
                  })()}
                  <span>/</span>
                </>
              )}
              <span className="text-gray-900 font-medium">{product.name}</span>
            </nav>
          </div>
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
          <div className="lg:grid lg:grid-cols-2 lg:gap-x-8 lg:items-start">
            {/* Product Images */}
            <ProductImageViewer
              images={images}
              productName={product.name}
              selectedImageIndex={selectedImageIndex}
              onImageChange={handleImageIndexChange}
				  fallbackImage={getDefaultProductImageWithSku(product.sku, '/images/default-product.svg')}
              productSku={product.sku}
              categoryName={categoryName}
            />

            {/* Product Info */}
            <div className="mt-10 px-4 sm:px-0 sm:mt-16 lg:mt-0">
              <h1 className="text-3xl font-bold tracking-tight text-gray-900">{computedHeading}</h1>
              {reviewSummary.count > 0 && (
                <a href="#reviews" className="mt-2 inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-yellow-700">
                  <RatingStars rating={reviewSummary.average} />
                  <span className="font-semibold text-gray-900">{reviewSummary.average.toFixed(1)}</span>
                  <span>({reviewSummary.count} {reviewSummary.count === 1 ? 'review' : 'reviews'})</span>
                </a>
              )}
              
              <h2 className="sr-only">Product information</h2>
              {hasProductPrice(product) && (
                <div className="mt-3 space-y-1.5">
                  <div className="flex flex-wrap items-baseline gap-3">
                    <p className="text-3xl font-bold tracking-tight text-gray-900">
                      {formatCurrency(product.price)} <span className="text-base font-semibold text-gray-500">USD</span>
                    </p>
                    {product.compare_price && product.compare_price > product.price && (
                      <span className="text-lg text-gray-400 line-through">
                        {formatCurrency(product.compare_price)}
                      </span>
                    )}
                    <span className="inline-flex items-center rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium capitalize text-gray-700">
                      Condition: {product.condition_type || 'new'}
                    </span>
                  </div>
                  <p className="text-xs text-gray-500">
                    Shipping calculated at checkout ({' '}
                    <Link prefetch={false} href="/shipping-policy" className="underline hover:text-gray-800">Shipping Policy</Link>
                    {' · '}
                    <Link prefetch={false} href="/returns" className="underline hover:text-gray-800">30-Day Returns</Link>
                    {' '})
                  </p>
                </div>
              )}

              {/* SKU */}
              <div className="mt-4 space-y-1">
                <p className="text-sm text-gray-500">SKU: <span className="font-medium text-gray-900">{product.sku}</span></p>
                {product.sku && (
                  <p className="text-xs text-gray-500">Alternate: <span className="font-mono">{String(product.sku).replace(/-/g, '')}</span></p>
                )}
              </div>

              {/* Actions — moved above specs */}
              {hasProductPrice(product) ? (
                <div ref={actionsRef} className="mt-6">
                <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="text-sm font-semibold text-gray-900">Quantity</span>
                  <QuantityPicker value={quantity} onChange={setQuantity} label={`Quantity for ${product.sku}`} />
                  {quantity > 1 && (
                    <span className="text-sm text-gray-500">
                      Subtotal <span className="font-bold tabular-nums text-gray-900">{formatCurrency(product.price * quantity)}</span>
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    aria-live="polite"
                    className={`inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-semibold shadow-sm transition-colors active:scale-[0.98] ${justAdded ? 'bg-emerald-500 text-white hover:bg-emerald-600' : 'bg-yellow-500 text-black hover:bg-yellow-600'}`}
                  >
                    {justAdded ? <CheckIcon className="h-5 w-5 shrink-0" /> : <ShoppingCartIcon className="h-5 w-5 shrink-0" />}
                    <span>{justAdded ? 'Added to Cart' : quantity > 1 ? `Add ${quantity} to Cart` : 'Add to Cart'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleBuyNow}
                    className="inline-flex h-11 items-center justify-center whitespace-nowrap rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-blue-700"
                  >
                    Buy Now
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenQuoteModal}
                    className="group/quote inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-gray-900 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-yellow-500 hover:text-black"
                  >
                    <EnvelopeIcon className="h-5 w-5 shrink-0 text-yellow-400 transition-colors group-hover/quote:text-black" />
                    <span>Request Quote</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsAppInquiry}
                    className="inline-flex h-11 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-green-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-700"
                  >
                    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                    </svg>
                    <span>WhatsApp Us</span>
                  </button>
                </div>
                </div>
              ) : (
                <div ref={actionsRef} className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={handleOpenQuoteModal}
                    className="group/quote inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-gray-900 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-yellow-500 hover:text-black"
                  >
                    <EnvelopeIcon className="h-5 w-5 shrink-0 text-yellow-400 transition-colors group-hover/quote:text-black" />
                    <span>Contact for quote</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleWhatsAppInquiry}
                    className="inline-flex h-12 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-green-600 px-5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-green-700"
                  >
                    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z"/>
                    </svg>
                    <span>WhatsApp Us</span>
                  </button>
                </div>
              )}

              {/* Key specs */}
              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-gray-200 bg-white p-4">
                <div className="text-sm">
                  <div className="text-xs text-gray-500">Brand</div>
                  <div className="font-medium text-gray-900">{brandName || '-'}</div>
                </div>
                <div className="text-sm">
                  <div className="text-xs text-gray-500">Part No.</div>
                  <div className="font-mono text-gray-900">{product.part_number || product.model || product.sku}</div>
                </div>
                <div className="text-sm">
                  <div className="text-xs text-gray-500">Warranty</div>
                  <div className="font-medium text-gray-900">{shownWarranty}</div>
                </div>
                <div className="text-sm">
                  <div className="text-xs text-gray-500">Lead time</div>
                  <div className="font-medium text-gray-900">{shownLeadTime}</div>
                </div>
              </div>


              {/* Shipping Calculator */}
              {shippingCountries.length > 0 && (
                <div className="mt-6 rounded-lg border border-gray-200 bg-white p-4">
                  <h3 className="text-sm font-semibold text-gray-900 flex items-center mb-3">
                    <TruckIcon className="h-4 w-4 mr-2 text-yellow-600" />
                    Shipping Estimate
                  </h3>
                  <div className="relative" ref={countryDropdownRef}>
                    <div className="relative">
                      <MagnifyingGlassIcon className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400 pointer-events-none" />
                      <input
                        ref={countryInputRef}
                        type="text"
                        placeholder="Search or select country..."
                        value={countrySearch}
                        onChange={(e) => {
                          setCountrySearch(e.target.value);
                          setCountryDropdownOpen(true);
                          if (!e.target.value) {
                            setShippingCountry('');
                            setShippingQuote(null);
                          }
                        }}
                        onFocus={() => setCountryDropdownOpen(true)}
                        className="w-full rounded-md border border-gray-300 py-2 pl-9 pr-8 text-sm text-gray-900 focus:border-yellow-500 focus:ring-yellow-500"
                      />
                      {countrySearch && (
                        <button
                          type="button"
                          onClick={() => {
                            setCountrySearch('');
                            setShippingCountry('');
                            setShippingQuote(null);
                            setCountryDropdownOpen(false);
                          }}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                        >
                          <svg className="h-4 w-4" viewBox="0 0 20 20" fill="currentColor"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd"/></svg>
                        </button>
                      )}
                    </div>
                    {countryDropdownOpen && (
                      <ul className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-md border border-gray-200 bg-white shadow-lg">
                        {filteredCountries.length === 0 ? (
                          <li className="px-3 py-2 text-sm text-gray-500">No countries found</li>
                        ) : (
                          filteredCountries.map((c) => (
                            <li
                              key={c.country_code}
                              onClick={() => selectCountry(c.country_code, c.country_name)}
                              className={`cursor-pointer px-3 py-2 text-sm hover:bg-yellow-50 flex items-center justify-between ${
                                shippingCountry === c.country_code ? 'bg-yellow-50 text-yellow-900 font-medium' : 'text-gray-900'
                              }`}
                            >
                              <span>{c.country_name}</span>
                              {freeShippingCodes.has(c.country_code) && (
                                <span className="text-xs text-green-600 font-medium">Free</span>
                              )}
                            </li>
                          ))
                        )}
                      </ul>
                    )}
                  </div>
                  {shippingCountry && (
                    <div className="mt-3">
                      {shippingLoading ? (
                        <div className="flex items-center text-sm text-gray-500">
                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-yellow-600 mr-2" />
                          Calculating...
                        </div>
                      ) : shippingError ? (
                        <p className="text-sm text-red-600">{shippingError}</p>
                      ) : freeShippingCodes.has(shippingCountry) ? (
                        <div className="flex items-center text-sm font-medium text-green-700">
                          <CheckIcon className="h-4 w-4 mr-1" />
                          Free Shipping
                        </div>
                      ) : shippingQuote ? (
                        <div className="text-sm text-gray-900">
                          <span className="font-medium">
                            {shippingQuote.currency === 'USD' ? '$' : shippingQuote.currency + ' '}
                            {shippingQuote.shipping_fee.toFixed(2)}
                          </span>
                          <span className="text-gray-500 ml-1">
                            (weight: {shippingQuote.weight_kg}kg)
                          </span>
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>
              )}

              {/* Stock & Availability */}
              <div className="mt-6 rounded-lg border border-gray-200 bg-white p-4 space-y-3">
                <div className="flex items-center text-sm">
                  {product.stock_quantity && product.stock_quantity > 0 ? (
                    <>
                      <CheckIcon className="h-4 w-4 text-green-600 mr-2 flex-shrink-0" />
                      <span className="text-green-700 font-medium">In Stock</span>
                      <span className="text-gray-500 ml-1">— Ready to ship</span>
                    </>
                  ) : (
                    <>
                      <ClockIcon className="h-4 w-4 text-yellow-600 mr-2 flex-shrink-0" />
                      <span className="text-yellow-700 font-medium">Available to Order</span>
                      <span className="text-gray-500 ml-1">— {shownLeadTime} lead time</span>
                    </>
                  )}
                </div>
                <div className="flex items-center text-sm text-gray-600">
                  <TruckIcon className="h-4 w-4 mr-2 flex-shrink-0" />
                  Worldwide shipping available
                </div>
              </div>

              {/* Trust Badges */}
              <div className="mt-6 grid grid-cols-3 gap-3">
                <Link prefetch={false}
                  href="/warranty-policy"
                  title={WARRANTY_COVERAGE_TEXT}
                  className="flex flex-col items-center text-center p-3 rounded-lg bg-gray-50 hover:bg-yellow-50"
                >
                  <ShieldCheckIcon className="h-6 w-6 text-yellow-600 mb-1" />
                  <span className="text-xs font-medium text-gray-700">{shownWarranty} Warranty</span>
                </Link>
                <div className="flex flex-col items-center text-center p-3 rounded-lg bg-gray-50">
                  <GlobeAltIcon className="h-6 w-6 text-yellow-600 mb-1" />
                  <span className="text-xs font-medium text-gray-700">Worldwide Shipping</span>
                </div>
                <div className="flex flex-col items-center text-center p-3 rounded-lg bg-gray-50">
                  <CheckIcon className="h-6 w-6 text-yellow-600 mb-1" />
                  <span className="text-xs font-medium text-gray-700">Quality Tested</span>
                </div>
              </div>
            </div>
          </div>

          {/* Product Description — full width below the grid */}
          <div className="mt-12 space-y-8">
            {/* Main Description */}
            <section>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Product Description</h2>
              <div className="bg-white rounded-lg border border-gray-200 p-6">
                <div className="product-description text-base text-gray-700 leading-relaxed max-w-none">
                  {useServerDescription ? renderedDescription : <MarkdownContent content={descriptionToShow} />}
                </div>
              </div>
            </section>

            {/* Part details + any specification rows they don't already cover */}
            <section>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Technical Specifications</h2>
              <div className="bg-white rounded-lg border border-gray-200 p-6 product-specs">
                <dl className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <dt className="text-sm text-gray-500">SKU</dt>
                    <dd className="mt-1 text-sm font-medium text-gray-900">{product.sku}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Brand</dt>
                    <dd className="mt-1 text-sm font-medium text-gray-900">{brandName || '-'}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Part Number</dt>
                    <dd className="mt-1 text-sm font-medium text-gray-900">{product.part_number || product.sku}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Category</dt>
                    <dd className="mt-1 text-sm font-medium text-gray-900">{categoryName}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Condition</dt>
                    <dd className="mt-1 text-sm font-medium text-gray-900 capitalize">{product.condition_type || 'new'}</dd>
                  </div>
                  <div>
                    <dt className="text-sm text-gray-500">Warranty</dt>
                    <dd className="mt-1 text-sm font-medium text-gray-900">{shownWarranty}</dd>
                    <dd className="mt-1 text-xs text-gray-500">
                      {WARRANTY_COVERAGE_TEXT}{' '}
                      <Link prefetch={false} href="/warranty-policy" className="text-yellow-700 hover:underline">Warranty policy</Link>
                    </dd>
                  </div>
                  {product.origin_country && (
                    <div>
                      <dt className="text-sm text-gray-500">Country of Origin</dt>
                      <dd className="mt-1 text-sm font-medium text-gray-900">{product.origin_country}</dd>
                    </div>
                  )}
                  {product.certifications && (
                    <div>
                      <dt className="text-sm text-gray-500">Certifications</dt>
                      <dd className="mt-1 text-sm font-medium text-gray-900">{product.certifications}</dd>
                    </div>
                  )}
                  {extraSpecs.map(([key, value]) => (
                    <div key={key}>
                      <dt className="text-sm text-gray-500">{key}</dt>
                      <dd className="mt-1 text-sm font-medium text-gray-900 break-words">{value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>

            {/* Only operator-written guidance; generated template text is hidden. */}
            {compatibilityText && (
              <section>
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Compatibility Information</h2>
                <div className="bg-white rounded-lg border border-gray-200 p-6">
                  <p className="text-base text-gray-700 leading-relaxed">{compatibilityText}</p>
                </div>
              </section>
            )}

            {/* Installation Guide */}
            {installationText && (
              <section>
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Installation Guide</h2>
                <div className="bg-white rounded-lg border border-gray-200 p-6">
                  <p className="text-base text-gray-700 leading-relaxed">{installationText}</p>
                </div>
              </section>
            )}

            {/* Maintenance Tips */}
            {maintenanceText && (
              <section>
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Maintenance Tips</h2>
                <div className="bg-white rounded-lg border border-gray-200 p-6">
                  <p className="text-base text-gray-700 leading-relaxed">{maintenanceText}</p>
                </div>
              </section>
            )}

            {resourceLinks.length > 0 && (
              <section>
                <h2 className="text-xl font-semibold text-gray-900 mb-4">Downloads and References</h2>
                <div className="bg-white rounded-lg border border-gray-200 p-6">
                  <div className="flex flex-wrap gap-3">
                    {resourceLinks.map((resource) => (
                      <a
                        key={resource.label}
                        href={resource.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-900 hover:border-yellow-500 hover:text-yellow-700"
                      >
                        {resource.label}
                      </a>
                    ))}
                  </div>
                </div>
              </section>
            )}

            {/* Product FAQ */}
            <section>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Frequently Asked Questions</h2>
              <div className="bg-white rounded-lg border border-gray-200 divide-y divide-gray-200">
                {activeFaqs.map((faq) => (
                  <FAQAccordionItem key={faq.id || faq.question} question={faq.question} answer={faq.answer} />
                ))}
              </div>
            </section>

            <ProductReviews productId={product.id} reviews={product.reviews} />

            <section>
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Explore More Options</h2>
              <div className="bg-white rounded-lg border border-gray-200 p-6 flex flex-wrap gap-3 text-sm">
                <Link prefetch={false}
                  href="/products"
                  className="inline-flex items-center rounded-md border border-gray-300 px-4 py-2 font-medium text-gray-900 hover:border-yellow-500 hover:text-yellow-700"
                >
                  Browse all products
                </Link>
                {categoryHref && (
                  <Link prefetch={false}
                    href={categoryHref}
                    className="inline-flex items-center rounded-md border border-gray-300 px-4 py-2 font-medium text-gray-900 hover:border-yellow-500 hover:text-yellow-700"
                  >
                    More {categoryName}
                  </Link>
                )}
                {product.brand && (
                  <Link prefetch={false}
                    href={categoryHref || '/products'}
                    className="inline-flex items-center rounded-md border border-gray-300 px-4 py-2 font-medium text-gray-900 hover:border-yellow-500 hover:text-yellow-700"
                  >
                    More {product.brand} parts
                  </Link>
                )}
              </div>
            </section>
          </div>

          {/* Related Products */}
          {relatedProducts?.data?.length > 0 && (
            <div className="mt-12">
              <h2 className="text-xl font-semibold text-gray-900 mb-4">Related Products</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                {relatedProducts.data.map((relatedProduct) => (
                  <div key={relatedProduct.id} className="bg-white rounded-lg shadow p-4">
                    <div className="aspect-w-1 aspect-h-1 w-full overflow-hidden rounded-md bg-gray-200">
                      <Image
                        src={withDefaultImageWidth(getProductImageUrl((relatedProduct.image_urls && relatedProduct.image_urls.length > 0) ? relatedProduct.image_urls : (relatedProduct.images || []), getDefaultProductImageWithSku(relatedProduct.sku, '/images/placeholder.svg', 400)), 400)}
                        unoptimized={isDefaultProductImageUrl(getProductImageUrl((relatedProduct.image_urls && relatedProduct.image_urls.length > 0) ? relatedProduct.image_urls : (relatedProduct.images || []), getDefaultProductImageWithSku(relatedProduct.sku)))}
                        alt={relatedProduct.name}
                        width={200}
                        height={200}
                        className="h-40 w-full object-cover object-center"
                      />
                    </div>
                    <div className="mt-2">
                      <Link prefetch={false}
                        href={`/products/${toProductPathId(relatedProduct.sku)}`}
                        className="text-sm font-medium text-gray-900 hover:text-yellow-600"
                      >
                        {buildSemanticProductName(relatedProduct)}
                      </Link>
                      <p className="text-sm text-gray-500">SKU: {relatedProduct.sku}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Floating Quick-Quote Button (stays accessible while scrolling specs/FAQ) */}
      <button
        type="button"
        onClick={handleOpenQuoteModal}
        aria-label={`Request quote for ${product.sku}`}
        title={`Quick quote for ${product.sku}`}
        className="fab-quote group/float fixed z-40 hidden lg:inline-flex items-center gap-2 rounded-full bg-gray-900 px-4 py-3 text-sm font-semibold text-white shadow-2xl ring-2 ring-yellow-400/90 transition-all duration-200 hover:scale-105 hover:bg-yellow-500 hover:text-black active:scale-95"
      >
        <EnvelopeIcon className="h-5 w-5 shrink-0 text-yellow-400 transition-colors group-hover/float:text-black" />
        <span className="hidden sm:inline">Get Quote</span>
      </button>

      {/* Mobile sticky buy bar (appears after the main buttons scroll away) */}
      <div className={`buy-bar ${showBuyBar ? 'is-visible' : ''}`} aria-hidden={!showBuyBar}>
        {hasProductPrice(product) ? (
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <div className="min-w-0 flex-1">
              <p className="truncate font-mono text-[11px] text-gray-500">
                {product.sku}{quantity > 1 ? ` · Qty ${quantity}` : ''}
              </p>
              <p className="text-lg font-bold leading-tight tabular-nums text-gray-900">
                {formatCurrency(product.price * quantity)}
              </p>
            </div>
            <button
              type="button"
              onClick={handleAddToCart}
              tabIndex={showBuyBar ? 0 : -1}
              className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-sm font-bold transition-colors active:scale-95 ${justAdded ? 'bg-emerald-500 text-white' : 'bg-yellow-400 text-black'}`}
            >
              {justAdded ? <CheckIcon className="h-5 w-5" /> : <ShoppingCartIcon className="h-5 w-5" />}
              <span>{justAdded ? 'Added' : 'Add to Cart'}</span>
            </button>
            <button
              type="button"
              onClick={handleBuyNow}
              tabIndex={showBuyBar ? 0 : -1}
              className="inline-flex h-11 shrink-0 items-center rounded-full bg-gray-900 px-4 text-sm font-bold text-white transition-transform active:scale-95"
            >
              Buy Now
            </button>
          </div>
        ) : (
          <div className="mx-auto flex max-w-3xl items-center gap-2">
            <button
              type="button"
              onClick={handleOpenQuoteModal}
              tabIndex={showBuyBar ? 0 : -1}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-gray-900 px-4 text-sm font-bold text-white transition-transform active:scale-95"
            >
              <EnvelopeIcon className="h-5 w-5 text-yellow-400" />
              Contact for quote
            </button>
            <button
              type="button"
              onClick={handleWhatsAppInquiry}
              tabIndex={showBuyBar ? 0 : -1}
              className="inline-flex h-11 shrink-0 items-center rounded-full bg-green-600 px-4 text-sm font-bold text-white transition-transform active:scale-95"
            >
              WhatsApp
            </button>
          </div>
        )}
      </div>
    </Layout>
  );
}
