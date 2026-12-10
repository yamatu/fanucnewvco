'use client';

import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { usePathname, useRouter } from 'next/navigation';
import {
  Bars3Icon,
  XMarkIcon,
  ShoppingCartIcon,
  MagnifyingGlassIcon,
  PhoneIcon,
  EnvelopeIcon,
  UserCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  TruckIcon,
  ChatBubbleLeftRightIcon,
} from '@heroicons/react/24/outline';
import { useCart } from '@/store/cart.store';
import { useCustomer } from '@/store/customer.store';
import { useQuoteModalStore } from '@/store/quote-modal.store';
import { cn, formatCurrency, getProductImageUrl, getDefaultProductImageWithSku, hasProductPrice, toProductPathId } from '@/lib/utils';
import type { APIResponse, Category, PaginationResponse, Product } from '@/types';
import { useSiteContactInfo } from '@/components/layout/ContactInfoProvider';

const CartSidebar = dynamic(
  () => import('@/components/cart/CartSidebar').then((module) => module.CartSidebar),
  { ssr: false }
);

const navigation = [
  { name: 'Home', href: '/' },
  { name: 'Products', href: '/products' },
  { name: 'Categories', href: '/categories' },
  { name: 'News', href: '/news' },
  { name: 'About', href: '/about' },
  { name: 'Contact', href: '/contact' },
];

function isActivePath(pathname: string | null, href: string) {
  if (!pathname) return false;
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

let cachedCompactCategories: Category[] | null = null;
let cachedCompactCategoriesPromise: Promise<Category[]> | null = null;

async function fetchPublicCategories(): Promise<Category[]> {
  if (cachedCompactCategories) return cachedCompactCategories;
  if (!cachedCompactCategoriesPromise) {
    cachedCompactCategoriesPromise = fetch('/api/v1/public/categories?compact=1', {
      headers: { Accept: 'application/json' },
    })
      .then(async (response) => {
        if (!response.ok) return [];
        const payload = (await response.json()) as APIResponse<Category[]>;
        const list = payload.success && Array.isArray(payload.data) ? payload.data : [];
        if (list.length > 0) cachedCompactCategories = list;
        return list;
      })
      .catch(() => {
        cachedCompactCategoriesPromise = null;
        return [];
      });
  }
  return cachedCompactCategoriesPromise;
}

async function fetchProductSuggestions(query: string, signal?: AbortSignal): Promise<Product[]> {
  const params = new URLSearchParams({
    search: query,
    is_active: 'true',
    page: '1',
    page_size: '3',
  });
  const response = await fetch(`/api/v1/public/products?${params.toString()}`, {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) return [];

  const payload = await response.json() as APIResponse<PaginationResponse<Product>>;
  return payload.success && Array.isArray(payload.data?.data) ? payload.data.data : [];
}

function useCategoryTree(enabled: boolean) {
  const [categories, setCategories] = useState<Category[]>(() => cachedCompactCategories || []);

  useEffect(() => {
    if (!enabled || categories.length > 0) return;

    let cancelled = false;
    void fetchPublicCategories().then((list) => {
      if (!cancelled && list.length > 0) setCategories(list);
    });
    return () => { cancelled = true; };
  }, [categories.length, enabled]);

  return categories;
}

export function Header() {
  const contact = useSiteContactInfo();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const searchDropdownRef = useRef<HTMLDivElement>(null);
  const mobileSearchDropdownRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestionAbortRef = useRef<AbortController | null>(null);
  const router = useRouter();
  const { itemCount, isOpen: cartOpen, toggleCart } = useCart();
  const { isAuthenticated, customer, logout } = useCustomer();
  const openQuoteModal = useQuoteModalStore((state) => state.openQuoteModal);
  const phoneHref = `tel:${String(contact.phone || '').replace(/[^\d+]/g, '')}`;

  const handleLogout = () => {
    logout();
    setUserMenuOpen(false);
    router.push('/');
  };

  // Header keeps a fixed height; scrolling only adds a shadow and accent line.
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Close the mobile menu after navigation.
  useEffect(() => {
    setMobileMenuOpen(false);
    setUserMenuOpen(false);
  }, [pathname]);

  const fetchSuggestions = useCallback((query: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!query.trim() || query.trim().length < 2) {
      suggestionAbortRef.current?.abort();
      setSuggestions([]);
      setSuggestionsLoading(false);
      return;
    }
    setSuggestionsLoading(true);
    debounceRef.current = setTimeout(async () => {
      suggestionAbortRef.current?.abort();
      const controller = new AbortController();
      suggestionAbortRef.current = controller;
      try {
        setSuggestions(await fetchProductSuggestions(query.trim(), controller.signal));
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      } finally {
        if (!controller.signal.aborted) setSuggestionsLoading(false);
      }
    }, 300);
  }, []);

  const handleSearchInput = (value: string) => {
    setSearchQuery(value);
    fetchSuggestions(value);
  };

  // Close desktop search / user dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setSuggestions([]);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      if (debounceRef.current) clearTimeout(debounceRef.current);
      suggestionAbortRef.current?.abort();
    };
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchQuery.trim()) {
      router.push(`/products?search=${encodeURIComponent(searchQuery.trim())}`);
      setSearchOpen(false);
      setSearchQuery('');
      setSuggestions([]);
      setMobileMenuOpen(false);
    }
  };

  const handleSuggestionClick = () => {
    setSearchOpen(false);
    setSearchQuery('');
    setSuggestions([]);
    setMobileMenuOpen(false);
  };

  const renderSuggestions = () => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) return null;
    return (
      <div className="border-t border-gray-100 mt-3 pt-3">
        {suggestionsLoading ? (
          <div className="flex items-center justify-center py-4">
            <div className="animate-spin rounded-full h-5 w-5 border-2 border-yellow-500 border-t-transparent" />
          </div>
        ) : suggestions.length > 0 ? (
          <div className="space-y-1">
            {suggestions.map((p) => {
              const imgSrc = getProductImageUrl(
                (p.image_urls && p.image_urls.length > 0) ? p.image_urls : (p.images || []),
                getDefaultProductImageWithSku(p.sku)
              );
              return (
                <Link prefetch={false}
                  key={p.id}
                  href={`/products/${toProductPathId(p.sku)}`}
                  onClick={handleSuggestionClick}
                  className="flex items-center gap-3 p-2 rounded-xl hover:bg-yellow-50 transition-colors"
                >
                  <div className="h-12 w-12 flex-shrink-0 rounded-lg bg-gray-100 overflow-hidden ring-1 ring-gray-200">
                    <Image
                      src={imgSrc}
                      alt={p.name}
                      width={48}
                      height={48}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-gray-900 truncate">{p.name}</p>
                    <p className="text-xs text-gray-500 font-mono">SKU: {p.sku}</p>
                  </div>
                  <div className="shrink-0 whitespace-nowrap">
                    {hasProductPrice(p) ? (
                      <span className="text-sm font-bold text-yellow-700">
                        {formatCurrency(p.price)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-full bg-gray-900 px-2.5 py-1 text-xs font-semibold text-white">
                        Contact for quote
                      </span>
                    )}
                  </div>
                </Link>
              );
            })}
            <Link prefetch={false}
              href={`/products?search=${encodeURIComponent(searchQuery.trim())}`}
              onClick={handleSuggestionClick}
              className="mt-1 flex items-center justify-center gap-1 rounded-xl py-2 text-sm font-semibold text-gray-900 hover:bg-gray-50"
            >
              View all results
              <ChevronRightIcon className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <p className="text-sm text-gray-500 text-center py-3">No products found</p>
        )}
      </div>
    );
  };

  return (
    <header
      data-scrolled={scrolled ? 'true' : 'false'}
      className="site-header sticky top-0 z-50 bg-white/90 backdrop-blur-xl supports-[backdrop-filter]:bg-white/80"
    >
      {/* Top Bar */}
      <div className="bg-[#0b0f17] text-gray-300">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex h-9 items-center justify-between gap-4 text-xs sm:text-[13px]">
            <div className="flex min-w-0 items-center gap-x-4 sm:gap-x-6">
              <a href={phoneHref} className="flex shrink-0 items-center gap-1.5 transition-colors hover:text-yellow-300">
                <PhoneIcon className="h-3.5 w-3.5 text-yellow-400" aria-hidden="true" />
                <span className="whitespace-nowrap" suppressHydrationWarning>{contact.phone}</span>
              </a>
              <a href={`mailto:${contact.email}`} className="flex min-w-0 items-center gap-1.5 transition-colors hover:text-yellow-300">
                <EnvelopeIcon className="h-3.5 w-3.5 shrink-0 text-yellow-400" aria-hidden="true" />
                <span className="truncate" suppressHydrationWarning>{contact.email}</span>
              </a>
            </div>
            <div className="hidden md:flex items-center gap-4">
              <span className="flex items-center gap-2 text-gray-400">
                <span className="h-1.5 w-1.5 rounded-full bg-yellow-400 shadow-[0_0_8px_2px_rgba(250,204,21,0.6)]" aria-hidden="true" />
                Professional FANUC Parts &amp; Services · Since 2005
              </span>
              <span className="h-3.5 w-px bg-white/15" aria-hidden="true" />
              <Link prefetch={false} href="/track-order" className="flex items-center gap-1.5 font-medium text-gray-200 transition-colors hover:text-yellow-300">
                <TruckIcon className="h-3.5 w-3.5 text-yellow-400" aria-hidden="true" />
                Track Order
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <div className="border-b border-gray-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex h-[72px] items-center justify-between gap-4">
            {/* Logo */}
            <Link href="/" className="group flex shrink-0 items-center gap-3" aria-label="Vcocnc home">
              <span className="inline-flex h-11 items-center rounded-xl bg-gradient-to-b from-yellow-300 to-yellow-500 px-3.5 text-lg font-black tracking-tight text-black shadow-[0_10px_22px_-12px_rgba(234,179,8,0.95)] ring-1 ring-black/5 transition-transform duration-300 group-hover:-rotate-2 group-hover:scale-[1.03]">
                Vcocnc
              </span>
              <span className="hidden sm:block lg:hidden xl:block leading-tight">
                <span className="block text-[15px] font-extrabold tracking-tight text-gray-900">CNC Solutions</span>
                <span className="block text-[11px] font-semibold uppercase tracking-[0.18em] text-gray-500">Since 2005</span>
              </span>
            </Link>

            {/* Desktop Navigation */}
            <nav className="hidden lg:flex items-center gap-0.5" aria-label="Main">
              {navigation.map((item) => {
                const active = isActivePath(pathname, item.href);
                if (item.name === 'Categories') {
                  return <CategoriesDropdown key={item.name} active={active} />;
                }
                return (
                  <Link
                    key={item.name}
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className="nav-link"
                  >
                    {item.name}
                  </Link>
                );
              })}
            </nav>

            {/* Right Side Actions */}
            <div className="flex items-center gap-1 sm:gap-1.5">
              {/* Search */}
              <div className="relative" ref={searchDropdownRef}>
                <button
                  type="button"
                  onClick={() => setSearchOpen(!searchOpen)}
                  className="icon-btn"
                  aria-label={searchOpen ? 'Close product search' : 'Search products'}
                  aria-expanded={searchOpen}
                >
                  <MagnifyingGlassIcon className="h-5 w-5" aria-hidden="true" />
                </button>

                {searchOpen && (
                  <div className="dropdown-panel absolute right-0 top-full mt-3 w-[min(26rem,calc(100vw-2rem))] rounded-2xl border border-gray-200/80 bg-white p-4 shadow-2xl shadow-gray-900/10 z-50">
                    <form onSubmit={handleSearch}>
                      <div className="flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 p-1 pl-4 focus-within:border-yellow-400 focus-within:ring-4 focus-within:ring-yellow-100">
                        <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                        <input
                          type="text"
                          placeholder="Part number, model or keyword..."
                          aria-label="Search products"
                          value={searchQuery}
                          onChange={(e) => handleSearchInput(e.target.value)}
                          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-gray-900 placeholder-gray-400 focus:outline-none"
                          autoFocus
                        />
                        <button type="submit" className="btn-brand h-9 px-4 text-sm">
                          Search
                        </button>
                      </div>
                    </form>
                    {renderSuggestions()}
                  </div>
                )}
              </div>

              {/* Cart */}
              <button
                type="button"
                onClick={toggleCart}
                className="icon-btn"
                aria-label={itemCount > 0 ? `Shopping cart, ${itemCount} item${itemCount === 1 ? '' : 's'}` : 'Shopping cart'}
              >
                <ShoppingCartIcon className="h-5 w-5" aria-hidden="true" />
                {itemCount > 0 && (
                  <span key={itemCount} className="cart-badge-pop absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-yellow-400 px-1 text-[11px] font-bold text-black ring-2 ring-white">
                    {itemCount > 99 ? '99+' : itemCount}
                  </span>
                )}
              </button>

              {/* User Menu */}
              {isAuthenticated && customer ? (
                <div className="relative" ref={userMenuRef}>
                  <button
                    type="button"
                    onClick={() => setUserMenuOpen(!userMenuOpen)}
                    className="flex h-10 items-center gap-2 rounded-full px-2 text-gray-700 transition-colors hover:bg-gray-100 hover:text-gray-900"
                    aria-label="Account menu"
                    aria-expanded={userMenuOpen}
                  >
                    <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gray-900 text-xs font-bold uppercase text-yellow-400">
                      {(customer.full_name || 'U').trim().charAt(0)}
                    </span>
                    <span className="hidden xl:inline max-w-[8rem] truncate text-sm font-semibold">{customer.full_name}</span>
                    <ChevronDownIcon className={cn('hidden md:block h-3.5 w-3.5 transition-transform', userMenuOpen && 'rotate-180')} aria-hidden="true" />
                  </button>

                  {userMenuOpen && (
                    <div className="dropdown-panel absolute right-0 top-full mt-3 w-56 overflow-hidden rounded-2xl border border-gray-200/80 bg-white py-2 shadow-2xl shadow-gray-900/10 z-50">
                      <div className="px-4 pb-2 pt-1 text-xs text-gray-500">
                        Signed in as
                        <span className="block truncate text-sm font-semibold text-gray-900">{customer.full_name}</span>
                      </div>
                      <div className="my-1 h-px bg-gray-100" />
                      {[
                        { href: '/account', label: 'My Account' },
                        { href: '/account/orders', label: 'My Orders' },
                        { href: '/account/tickets', label: 'Support Tickets' },
                        { href: '/track-order', label: 'Track Order' },
                      ].map((entry) => (
                        <Link prefetch={false}
                          key={entry.href}
                          href={entry.href}
                          onClick={() => setUserMenuOpen(false)}
                          className="block px-4 py-2 text-sm text-gray-700 transition-colors hover:bg-yellow-50 hover:text-gray-900"
                        >
                          {entry.label}
                        </Link>
                      ))}
                      <div className="my-1 h-px bg-gray-100" />
                      <button
                        type="button"
                        onClick={handleLogout}
                        className="block w-full text-left px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50"
                      >
                        Logout
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <Link prefetch={false}
                  href="/login"
                  className="icon-btn hidden md:inline-flex"
                  aria-label="Login or register"
                  title="Login / Register"
                >
                  <UserCircleIcon className="h-5 w-5" aria-hidden="true" />
                </Link>
              )}

              {/* Quote CTA */}
              <button
                type="button"
                onClick={() => openQuoteModal()}
                className="btn-brand ml-1.5 hidden h-10 px-5 text-sm xl:inline-flex"
              >
                <ChatBubbleLeftRightIcon className="h-4 w-4" aria-hidden="true" />
                Get a Quote
              </button>

              {/* Mobile menu button */}
              <button
                type="button"
                className="icon-btn lg:hidden"
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={mobileMenuOpen}
              >
                {mobileMenuOpen ? (
                  <XMarkIcon className="h-6 w-6" />
                ) : (
                  <Bars3Icon className="h-6 w-6" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Navigation */}
      {mobileMenuOpen && (
        <div className="dropdown-panel lg:hidden max-h-[calc(100vh-108px)] overflow-y-auto border-b border-gray-200 bg-white">
          <div className="px-4 py-4 space-y-1">
            {/* Mobile Search */}
            <div className="pb-3" ref={mobileSearchDropdownRef}>
              <form onSubmit={handleSearch} className="flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 p-1 pl-4 focus-within:border-yellow-400 focus-within:ring-4 focus-within:ring-yellow-100">
                <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-gray-400" aria-hidden="true" />
                <input
                  type="text"
                  placeholder="Search products..."
                  aria-label="Search products"
                  value={searchQuery}
                  onChange={(e) => handleSearchInput(e.target.value)}
                  className="min-w-0 flex-1 bg-transparent py-1.5 text-sm focus:outline-none"
                />
                <button type="submit" className="btn-brand h-9 px-4 text-sm">
                  Search
                </button>
              </form>
              {renderSuggestions()}
            </div>

            {navigation.map((item) => {
              if (item.name === 'Categories') {
                return <MobileCategoriesMenu key={item.name} onNavigate={() => setMobileMenuOpen(false)} />;
              }
              const active = isActivePath(pathname, item.href);
              return (
                <Link prefetch={false}
                  key={item.name}
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center justify-between rounded-xl px-3 py-3 text-[15px] font-semibold transition-colors',
                    active ? 'bg-yellow-50 text-gray-900' : 'text-gray-700 hover:bg-gray-50'
                  )}
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {item.name}
                  {active ? <span className="h-1.5 w-1.5 rounded-full bg-yellow-500" aria-hidden="true" /> : null}
                </Link>
              );
            })}

            <div className="grid grid-cols-2 gap-2 pt-3">
              <Link prefetch={false}
                href="/track-order"
                className="btn-outline h-11 text-sm"
                onClick={() => setMobileMenuOpen(false)}
              >
                <TruckIcon className="h-4 w-4" aria-hidden="true" />
                Track Order
              </Link>
              <button
                type="button"
                className="btn-brand h-11 text-sm"
                onClick={() => { setMobileMenuOpen(false); openQuoteModal(); }}
              >
                Get a Quote
              </button>
              {!isAuthenticated ? (
                <Link prefetch={false}
                  href="/login"
                  className="btn-dark col-span-2 h-11 text-sm"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  Login / Register
                </Link>
              ) : null}
            </div>
          </div>
        </div>
      )}

      {/* Search Overlay for mobile */}
      {searchOpen && (
        <div
          className="fixed inset-0 bg-black/40 z-40 lg:hidden"
          onClick={() => setSearchOpen(false)}
        />
      )}

      {/* Cart Sidebar */}
      {cartOpen ? <CartSidebar /> : null}
    </header>
  );
}

export default Header;

// --- Categories Dropdown (desktop) ---
function CategoriesDropdown({ active = false }: { active?: boolean }) {
  const [shouldLoad, setShouldLoad] = useState(false);
  const categories = useCategoryTree(shouldLoad);
  const [hoverPath, setHoverPath] = useState<number[]>([]);
  const [categorySearch, setCategorySearch] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const columnContainer = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => {
    const m = new Map<number, Category>();
    const walk = (nodes: Category[]) => {
      for (const n of nodes) {
        m.set(n.id, n);
        if (Array.isArray(n.children) && n.children.length > 0) walk(n.children);
      }
    };
    walk(categories);
    return m;
  }, [categories]);

  const matches = useMemo(() => {
    const query = categorySearch.trim().toLowerCase();
    return query
      ? [...byId.values()].filter((category) => `${category.name} ${category.path || ''}`.toLowerCase().includes(query))
      : [];
  }, [byId, categorySearch]);

  useEffect(() => {
    const panel = columnContainer.current;
    if (panel) panel.scrollLeft = panel.scrollWidth;
  }, [hoverPath.length]);

  const columns = useMemo(() => {
    const out: Category[][] = [];
    if (Array.isArray(categories) && categories.length > 0) out.push(categories);
    for (const id of hoverPath) {
      const node = byId.get(id);
      if (!node || !Array.isArray(node.children) || node.children.length === 0) break;
      out.push(node.children);
    }
    return out;
  }, [categories, byId, hoverPath]);

  const setHoverAtLevel = (level: number, id: number) => {
    setHoverPath((prev) => [...prev.slice(0, level), id]);
  };

  return (
    <div
      className="relative"
      onMouseEnter={() => { setShouldLoad(true); setMenuOpen(true); }}
      onMouseLeave={() => setMenuOpen(false)}
      onFocusCapture={() => { setShouldLoad(true); setMenuOpen(true); }}
      onBlurCapture={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false); }}
      onKeyDown={(event) => { if (event.key === 'Escape') { setMenuOpen(false); event.stopPropagation(); } }}
    >
      <Link
        href="/categories"
        aria-expanded={menuOpen}
        aria-controls="desktop-category-menu"
        aria-current={active ? 'page' : undefined}
        className="nav-link gap-1"
      >
        Categories
        <ChevronDownIcon className={cn('h-3.5 w-3.5 transition-transform duration-300', menuOpen && 'rotate-180')} aria-hidden="true" />
      </Link>
      {/* Invisible bridge to prevent hover gap */}
      <div className="absolute top-full left-0 w-full h-4 bg-transparent"></div>
      {/* Dropdown Panel */}
      {Array.isArray(categories) && categories.length > 0 && (
        <div
          id="desktop-category-menu"
          hidden={!menuOpen}
          className="dropdown-panel absolute left-0 top-full z-50 mt-3 w-[min(780px,65vw)] overflow-hidden rounded-2xl border border-gray-200/80 bg-white p-4 shadow-2xl shadow-gray-900/10"
        >
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-gray-100 pb-3">
            <h3 className="section-kicker">Product Categories</h3>
            <div className="flex items-center gap-2 rounded-full border border-gray-200 bg-gray-50 px-3 focus-within:border-yellow-400 focus-within:ring-4 focus-within:ring-yellow-100">
              <MagnifyingGlassIcon className="h-4 w-4 text-gray-400" aria-hidden="true" />
              <input
                type="search"
                value={categorySearch}
                onChange={(event) => setCategorySearch(event.target.value)}
                aria-label="Search categories"
                placeholder="Search categories"
                className="min-w-0 w-44 bg-transparent py-2 text-sm focus:outline-none"
              />
            </div>
          </div>
          {categorySearch.trim() ? (
            <ul className="h-[min(480px,60vh)] space-y-1 overflow-y-auto overscroll-contain">
              {matches.map((category) => (
                <li key={category.id}>
                  <Link
                    prefetch={false}
                    href={`/categories/${category.path || category.slug}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-xl px-3 py-2 text-sm text-gray-800 hover:bg-yellow-50"
                  >
                    <span className="block font-semibold">{category.name}</span>
                    <span className="block break-words text-xs text-gray-500">{category.path}</span>
                  </Link>
                </li>
              ))}
              {matches.length === 0 && <li className="p-3 text-sm text-gray-500">No matching categories</li>}
            </ul>
          ) : (
            <div ref={columnContainer} className="flex gap-3 overflow-x-auto overscroll-contain">
              {columns.map((col, level) => (
                <div
                  key={`${level}-${hoverPath[level - 1] || 'root'}`}
                  data-category-level={level}
                  className="h-[min(480px,60vh)] w-60 shrink-0 overflow-y-auto overscroll-contain border-r border-gray-100 pr-2 last:border-0"
                >
                  <ul className="space-y-0.5">
                    {col.map((cat) => {
                      const hasChildren = Array.isArray(cat.children) && cat.children.length > 0;
                      const isActive = hoverPath[level] === cat.id;
                      return (
                        <li key={cat.id}>
                          <Link
                            href={`/categories/${cat.path || cat.slug}`}
                            onMouseEnter={() => setHoverAtLevel(level, cat.id)}
                            onFocus={() => setHoverAtLevel(level, cat.id)}
                            onClick={() => setMenuOpen(false)}
                            prefetch={false}
                            scroll={false}
                            className={cn(
                              'flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors',
                              isActive ? 'bg-gray-900 text-white' : 'text-gray-800 hover:bg-yellow-50 hover:text-gray-900'
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate">{cat.name}</span>
                            {hasChildren ? <ChevronRightIcon className={cn('h-4 w-4', isActive ? 'text-yellow-400' : 'text-gray-400')} /> : null}
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MobileCategoriesMenu({ onNavigate }: { onNavigate: () => void }) {
  const [open, setOpen] = useState(false);
  const categories = useCategoryTree(open);
  const [openIds, setOpenIds] = useState<Set<number>>(new Set());
  const toggle = (id: number) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <div>
      <button
        type="button"
        className="w-full flex items-center justify-between rounded-xl px-3 py-3 text-[15px] font-semibold text-gray-700 hover:bg-gray-50"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span>Categories</span>
        <ChevronDownIcon className={cn('h-4 w-4 text-gray-400 transition-transform duration-300', open && 'rotate-180')} aria-hidden="true" />
      </button>
      {open && Array.isArray(categories) && categories.length > 0 && (
        <div className="mt-1 ml-3 pl-2 border-l-2 border-yellow-200 space-y-1">
          <MobileCategoryTree categories={categories} level={0} onNavigate={onNavigate} openIds={openIds} onToggle={toggle} />
        </div>
      )}
    </div>
  );
}

function MobileCategoryTree({
  categories,
  level,
  onNavigate,
  openIds,
  onToggle,
}: {
  categories: Category[];
  level: number;
  onNavigate: () => void;
  openIds: Set<number>;
  onToggle: (id: number) => void;
}) {
  return (
    <div className="space-y-1">
      {categories.map((cat) => (
        <div key={cat.id}>
          <div className="flex items-center gap-2 py-1" style={{ paddingLeft: level * 12 }}>
            {Array.isArray(cat.children) && cat.children.length > 0 ? (
              <button
                type="button"
                onClick={() => onToggle(cat.id)}
                className="p-0.5 rounded hover:bg-gray-100 text-gray-500"
                aria-label={openIds.has(cat.id) ? 'Collapse' : 'Expand'}
              >
                {openIds.has(cat.id) ? (
                  <ChevronDownIcon className="h-4 w-4" />
                ) : (
                  <ChevronRightIcon className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="w-5" />
            )}

            <Link prefetch={false}
              href={`/categories/${cat.path || cat.slug}`}
              className="block text-sm text-gray-700 hover:text-gray-900 py-0.5"
              onClick={onNavigate}
              scroll={false}
            >
              {cat.name}
            </Link>
          </div>

          {Array.isArray(cat.children) && cat.children.length > 0 && openIds.has(cat.id) && (
            <MobileCategoryTree
              categories={cat.children}
              level={level + 1}
              onNavigate={onNavigate}
              openIds={openIds}
              onToggle={onToggle}
            />
          )}
        </div>
      ))}
    </div>
  );
}
