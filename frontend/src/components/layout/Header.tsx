'use client';

import { useMemo, useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import {
  Bars3Icon,
  XMarkIcon,
  ShoppingCartIcon,
  MagnifyingGlassIcon,
  PhoneIcon,
  EnvelopeIcon,
  UserCircleIcon,
  ChevronDownIcon,
  ChevronRightIcon
} from '@heroicons/react/24/outline';
import { useCart } from '@/store/cart.store';
import { useCustomer } from '@/store/customer.store';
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

async function fetchPublicCategories(signal?: AbortSignal): Promise<Category[]> {
  const response = await fetch('/api/v1/public/categories', {
    headers: { Accept: 'application/json' },
    signal,
  });
  if (!response.ok) return [];

  const payload = await response.json() as APIResponse<Category[]>;
  return payload.success && Array.isArray(payload.data) ? payload.data : [];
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
  const [categories, setCategories] = useState<Category[]>([]);

  useEffect(() => {
    if (!enabled || categories.length > 0) return;

    const controller = new AbortController();
    void fetchPublicCategories(controller.signal).then(setCategories).catch(() => undefined);
    return () => controller.abort();
  }, [categories.length, enabled]);

  return categories;
}

export function Header() {
  const contact = useSiteContactInfo();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [suggestionsLoading, setSuggestionsLoading] = useState(false);
  const searchDropdownRef = useRef<HTMLDivElement>(null);
  const mobileSearchDropdownRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suggestionAbortRef = useRef<AbortController | null>(null);
  const router = useRouter();
  const { itemCount, isOpen: cartOpen, toggleCart } = useCart();
  const { isAuthenticated, customer, logout } = useCustomer();

  const handleLogout = () => {
    logout();
    setUserMenuOpen(false);
    router.push('/');
  };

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

  // Close desktop search dropdown on outside click
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchDropdownRef.current && !searchDropdownRef.current.contains(e.target as Node)) {
        setSearchOpen(false);
        setSuggestions([]);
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
      <div className="border-t border-gray-100 mt-2 pt-2">
        {suggestionsLoading ? (
          <div className="flex items-center justify-center py-4">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-yellow-600" />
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
                  className="flex items-center gap-3 p-2 rounded-lg hover:bg-yellow-50 transition-colors"
                >
                  <div className="h-12 w-12 flex-shrink-0 rounded-md bg-gray-100 overflow-hidden">
                    <Image
                      src={imgSrc}
                      alt={p.name}
                      width={48}
                      height={48}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-gray-900 truncate">{p.name}</p>
                    <p className="text-xs text-gray-500">SKU: {p.sku}</p>
                  </div>
                  <div className="shrink-0 whitespace-nowrap">
                    {hasProductPrice(p) ? (
                      <span className="text-sm font-semibold text-yellow-700">
                        {formatCurrency(p.price)}
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md bg-gray-900 px-2 py-1 text-xs font-medium text-white">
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
              className="block text-center text-sm text-yellow-600 hover:text-yellow-700 font-medium py-2"
            >
              View all results
            </Link>
          </div>
        ) : (
          <p className="text-sm text-gray-500 text-center py-3">No products found</p>
        )}
      </div>
    );
  };

  return (
    <header className="bg-white shadow-lg sticky top-0 z-50">
      {/* Top Bar */}
      <div className="bg-yellow-500 text-black py-2">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center text-xs sm:text-sm">
            <div className="flex min-w-0 items-center gap-x-3 sm:gap-x-6">
              <div className="flex shrink-0 items-center space-x-1.5 sm:space-x-2">
                <PhoneIcon className="h-4 w-4" />
                <span className="whitespace-nowrap" suppressHydrationWarning>{contact.phone}</span>

              </div>
              <div className="flex min-w-0 items-center space-x-1.5 sm:space-x-2">
                <EnvelopeIcon className="h-4 w-4 shrink-0" />
                <span className="truncate" suppressHydrationWarning>{contact.email}</span>

              </div>
            </div>
            <div className="hidden md:flex items-center space-x-4">
              <span suppressHydrationWarning>Professional FANUC Parts & Services | Vcocnc Since 2005</span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Header */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center py-4">
          {/* Logo */}
          <div className="flex items-center">
            <Link prefetch={false} href="/" className="flex items-center space-x-3">
              <div className="bg-yellow-500 text-black px-4 py-2 rounded-lg font-bold text-xl">
                Vcocnc
              </div>
              <div className="hidden sm:block">
                <div className="text-xl font-bold text-gray-900">CNC Solutions</div>
                <div className="text-sm text-gray-600">Since 2005</div>
              </div>
            </Link>
          </div>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center space-x-8">
            {navigation.map((item) => {
              if (item.name === 'Categories') {
                return (
                  <CategoriesDropdown key={item.name} />
                );
              }
              return (
                <Link prefetch={false}
                  key={item.name}
                  href={item.href}
                  className="text-gray-700 hover:text-yellow-600 font-medium transition-colors duration-200"
                >
                  {item.name}
                </Link>
              );
            })}
          </nav>

          {/* Right Side Actions */}
          <div className="flex items-center space-x-4">
            {/* Search */}
            <div className="relative" ref={searchDropdownRef}>
              <button
                type="button"
                onClick={() => setSearchOpen(!searchOpen)}
                className="p-2 text-gray-600 hover:text-yellow-600 transition-colors"
                aria-label={searchOpen ? 'Close product search' : 'Search products'}
                aria-expanded={searchOpen}
              >
                <MagnifyingGlassIcon className="h-6 w-6" aria-hidden="true" />
              </button>

              {searchOpen && (
                <div className="absolute right-0 top-full mt-2 w-96 bg-white border border-gray-200 rounded-lg shadow-lg p-4 z-50">
                  <form onSubmit={handleSearch}>
                    <div className="flex">
                      <input
                        type="text"
                        placeholder="Search products..."
                        aria-label="Search products"
                        value={searchQuery}
                        onChange={(e) => handleSearchInput(e.target.value)}
                        className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-l-md focus:outline-none focus:ring-2 focus:ring-yellow-500"
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="px-4 py-2 bg-yellow-500 text-black rounded-r-md hover:bg-yellow-600 transition-colors font-semibold"
                      >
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
              className="relative p-2 text-gray-600 hover:text-yellow-600 transition-colors"
              aria-label={itemCount > 0 ? `Shopping cart, ${itemCount} item${itemCount === 1 ? '' : 's'}` : 'Shopping cart'}
            >
              <ShoppingCartIcon className="h-6 w-6" aria-hidden="true" />
              {itemCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-yellow-500 text-black text-xs rounded-full h-5 w-5 flex items-center justify-center font-semibold">
                  {itemCount}
                </span>
              )}
            </button>

            {/* User Menu */}
            {isAuthenticated && customer ? (
              <div className="relative">
                <button
                  onClick={() => setUserMenuOpen(!userMenuOpen)}
                  className="flex items-center space-x-2 p-2 text-gray-600 hover:text-yellow-600 transition-colors"
                  aria-label="Account menu"
                  aria-expanded={userMenuOpen}
                >
                  <UserCircleIcon className="h-6 w-6" aria-hidden="true" />
                  <span className="hidden md:inline text-sm font-medium">{customer.full_name}</span>
                </button>

                {userMenuOpen && (
                  <div className="absolute right-0 top-full mt-2 w-48 bg-white border border-gray-200 rounded-lg shadow-lg py-1 z-50">
                    <Link prefetch={false}
                      href="/account"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      My Account
                    </Link>
                    <Link prefetch={false}
                      href="/account/orders"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      My Orders
                    </Link>
                    <Link prefetch={false}
                      href="/account/tickets"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      Support Tickets
                    </Link>
                    <Link prefetch={false}
                      href="/track-order"
                      onClick={() => setUserMenuOpen(false)}
                      className="block px-4 py-2 text-sm text-gray-700 hover:bg-gray-100"
                    >
                      Track Order
                    </Link>
                    <hr className="my-1" />
                    <button
                      onClick={handleLogout}
                      className="block w-full text-left px-4 py-2 text-sm text-red-600 hover:bg-gray-100"
                    >
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="hidden md:flex items-center space-x-2">
                <Link prefetch={false}
                  href="/login"
                  className="px-3 py-2 text-sm font-medium text-gray-700 hover:text-yellow-600 transition-colors"
                >
                  Login
                </Link>
                <Link prefetch={false}
                  href="/register"
                  className="px-3 py-2 text-sm font-medium text-black bg-yellow-500 rounded-md hover:bg-yellow-600 transition-colors"
                >
                  Register
                </Link>
                <Link prefetch={false}
                  href="/track-order"
                  className="px-3 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50 transition-colors"
                >
                  Track Order
                </Link>
              </div>
            )}

            {/* Mobile menu button */}
            <button
              type="button"
              className="lg:hidden p-2 text-gray-600 hover:text-yellow-600"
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

      {/* Mobile Navigation */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-gray-200">
          <div className="px-4 py-4 space-y-4">
            {navigation.map((item) => {
              if (item.name === 'Categories') {
                return <MobileCategoriesMenu key={item.name} onNavigate={() => setMobileMenuOpen(false)} />;
              }
              return (
                <Link prefetch={false}
                  key={item.name}
                  href={item.href}
                  className="block text-gray-700 hover:text-yellow-600 font-medium py-2"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  {item.name}
                </Link>
              );
            })}
            
            {/* Mobile Search */}
            <div className="pt-4 border-t border-gray-200" ref={mobileSearchDropdownRef}>
              <form onSubmit={handleSearch} className="flex">
                <input
                  type="text"
                  placeholder="Search products..."
                  aria-label="Search products"
                  value={searchQuery}
                  onChange={(e) => handleSearchInput(e.target.value)}
                  className="flex-1 min-w-0 px-3 py-2 border border-gray-300 rounded-l-md focus:outline-none focus:ring-2 focus:ring-yellow-500"
                />
                <button
                  type="submit"
                  className="px-4 py-2 bg-yellow-500 text-black rounded-r-md hover:bg-yellow-600 transition-colors font-semibold"
                >
                  Search
                </button>
              </form>
              {renderSuggestions()}
            </div>

            {/* Mobile Track Order */}
            <div className="pt-4 border-t border-gray-200">
              <Link prefetch={false}
                href="/track-order"
                className="block w-full text-center px-4 py-2 text-sm font-medium text-gray-700 border border-gray-300 rounded-md hover:bg-gray-50"
                onClick={() => setMobileMenuOpen(false)}
              >
                Track Order
              </Link>
            </div>
          </div>
        </div>
      )}

      {/* Search Overlay for mobile */}
      {searchOpen && (
        <div 
          className="fixed inset-0 bg-black bg-opacity-50 z-40 lg:hidden"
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
function CategoriesDropdown() {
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
      <Link prefetch={false}
        href="/categories"
        aria-expanded={menuOpen}
        aria-controls="desktop-category-menu"
        className="text-gray-700 hover:text-yellow-600 font-medium transition-colors duration-200 py-2 px-1 block"
      >
        Categories
      </Link>
      {/* Invisible bridge to prevent hover gap */}
      <div className="absolute top-full left-0 w-full h-2 bg-transparent"></div>
      {/* Dropdown Panel */}
      {Array.isArray(categories) && categories.length > 0 && (
        <div
          id="desktop-category-menu"
          hidden={!menuOpen}
          className="absolute left-0 top-full z-50 mt-1 w-[min(760px,65vw)] overflow-hidden rounded-xl border border-gray-100 bg-white p-4 shadow-2xl"
        >
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-gray-100 pb-3">
            <h3 className="text-sm font-semibold text-gray-800 uppercase tracking-wide">Product Categories</h3>
            <input
              type="search"
              value={categorySearch}
              onChange={(event) => setCategorySearch(event.target.value)}
              aria-label="Search categories"
              placeholder="Search categories"
              className="min-w-0 w-48 rounded-lg border border-gray-200 px-3 py-2 text-sm focus:border-yellow-500 focus:outline-none focus:ring-2 focus:ring-yellow-200"
            />
          </div>
          {categorySearch.trim() ? (
            <ul className="h-[min(480px,60vh)] space-y-1 overflow-y-auto overscroll-contain">
              {matches.map((category) => (
                <li key={category.id}>
                  <Link
                    prefetch={false}
                    href={`/categories/${category.path || category.slug}`}
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-md px-3 py-2 text-sm text-gray-800 hover:bg-yellow-50"
                  >
                    <span className="block font-medium">{category.name}</span>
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
                              'flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                              isActive ? 'bg-yellow-100 text-yellow-900' : 'text-gray-800 hover:bg-yellow-50 hover:text-yellow-800'
                            )}
                          >
                            <span className="min-w-0 flex-1 truncate">{cat.name}</span>
                            {hasChildren ? <ChevronRightIcon className="h-4 w-4 text-gray-400" /> : null}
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
        className="w-full flex items-center justify-between text-gray-700 hover:text-yellow-600 font-medium py-2"
        onClick={() => setOpen((v) => !v)}
      >
        <span>Categories</span>
        <span className="text-gray-400">{open ? '–' : '+'}</span>
      </button>
      {open && Array.isArray(categories) && categories.length > 0 && (
        <div className="mt-2 pl-2 border-l border-gray-200 space-y-1">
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
              className="block text-sm text-gray-700 hover:text-yellow-600 py-0.5"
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
