'use client';

import { useEffect, useRef, useState, ReactNode, useMemo, useCallback } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Bars3Icon,
  XMarkIcon,
  HomeIcon,
  CubeIcon,
  TagIcon,
  ShoppingBagIcon,
  UsersIcon,
  PhotoIcon,
  DocumentTextIcon,
  ArrowRightOnRectangleIcon,
  BellIcon,
  UserCircleIcon,
  EnvelopeIcon,
  PaperAirplaneIcon,
  TicketIcon,
  ChatBubbleLeftRightIcon,
  ArrowDownTrayIcon,
  ArrowPathIcon,
  CreditCardIcon,
  TruckIcon,
  ChartBarIcon,
  NewspaperIcon,
  ClipboardDocumentListIcon,
  ShareIcon,
  SparklesIcon,
  StarIcon,
  ShieldCheckIcon,
  KeyIcon,
  MagnifyingGlassIcon,
  ChevronDoubleLeftIcon,
  ChevronDoubleRightIcon,
  ArrowTopRightOnSquareIcon,
  ChevronRightIcon,
} from '@heroicons/react/24/outline';
import { useQuery } from '@tanstack/react-query';
import { useAuth, useLogout } from '@/hooks/useAuth';
import AuthGuard from '@/components/auth/AuthGuard';
import { useAdminI18n } from '@/lib/admin-i18n';
import { queryKeys } from '@/lib/react-query';
import { Order } from '@/types';
import { OrderService } from '@/services';
import { formatCurrency } from '@/lib/utils';
import AIAgentAssistant from '@/components/admin/AIAgentAssistant';

type NavItem = {
  key: string;
  name: string;
  href: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
};

type NavGroup = {
  id: string;
  label: { en: string; zh: string };
  items: NavItem[];
};

const navGroups: NavGroup[] = [
  {
    id: 'overview',
    label: { en: 'Overview', zh: '概览' },
    items: [
      { key: 'nav.dashboard', name: 'Dashboard', href: '/admin', icon: HomeIcon },
      { key: 'nav.analytics', name: 'Visitor Analytics', href: '/admin/analytics', icon: ChartBarIcon },
    ],
  },
  {
    id: 'catalog',
    label: { en: 'Catalog', zh: '商品目录' },
    items: [
      { key: 'nav.products', name: 'Products', href: '/admin/products', icon: CubeIcon },
      { key: 'nav.categories', name: 'Categories', href: '/admin/categories', icon: TagIcon },
      { key: 'nav.ebayDrafts', name: 'eBay Drafts', href: '/admin/ebay-import-drafts', icon: ClipboardDocumentListIcon },
      { key: 'nav.datasheets', name: 'Datasheets.com Lookup', href: '/admin/datasheets', icon: ClipboardDocumentListIcon },
      { key: 'nav.datasheetDrafts', name: 'Datasheet Drafts', href: '/admin/datasheet-drafts', icon: ClipboardDocumentListIcon },
      { key: 'nav.media', name: 'Media Library', href: '/admin/media', icon: PhotoIcon },
    ],
  },
  {
    id: 'sales',
    label: { en: 'Sales', zh: '销售' },
    items: [
      { key: 'nav.orders', name: 'Orders', href: '/admin/orders', icon: ShoppingBagIcon },
      { key: 'nav.customers', name: 'Customers', href: '/admin/customers', icon: UserCircleIcon },
      { key: 'nav.coupons', name: 'Coupon Management', href: '/admin/coupons', icon: TicketIcon },
      { key: 'nav.shipping', name: 'Shipping Rates', href: '/admin/shipping-rates', icon: TruckIcon },
      { key: 'nav.paypal', name: 'PayPal', href: '/admin/paypal', icon: CreditCardIcon },
    ],
  },
  {
    id: 'service',
    label: { en: 'Customer Service', zh: '客户服务' },
    items: [
      { key: 'nav.tickets', name: 'Support Tickets', href: '/admin/tickets', icon: ChatBubbleLeftRightIcon },
      { key: 'nav.contacts', name: 'Contact Messages', href: '/admin/contacts', icon: EnvelopeIcon },
      { key: 'nav.reviews', name: 'Product Reviews', href: '/admin/reviews', icon: StarIcon },
      { key: 'nav.email', name: 'Email', href: '/admin/email', icon: PaperAirplaneIcon },
    ],
  },
  {
    id: 'content',
    label: { en: 'Content & SEO', zh: '内容与 SEO' },
    items: [
      { key: 'nav.homepage', name: 'Homepage Content', href: '/admin/homepage', icon: DocumentTextIcon },
      { key: 'nav.news', name: 'News & Articles', href: '/admin/news', icon: NewspaperIcon },
      { key: 'nav.aiAssistant', name: 'AI Assistant', href: '/admin/ai-assistant', icon: SparklesIcon },
      { key: 'nav.aiSeo', name: 'AI SEO', href: '/admin/ai-seo', icon: SparklesIcon },
      { key: 'nav.socialLinks', name: 'Social & SEO', href: '/admin/social-links', icon: ShareIcon },
      { key: 'nav.indexnow', name: 'IndexNow / Bing', href: '/admin/indexnow', icon: BellIcon },
    ],
  },
  {
    id: 'system',
    label: { en: 'System', zh: '系统设置' },
    items: [
      { key: 'nav.users', name: 'All Users', href: '/admin/users', icon: UsersIcon },
      { key: 'nav.turnstile', name: 'Human Verification', href: '/admin/turnstile', icon: ShieldCheckIcon },
      { key: 'nav.googleLogin', name: 'Google Sign-in', href: '/admin/google-login', icon: KeyIcon },
      { key: 'nav.cache', name: 'Cache & CDN', href: '/admin/cache', icon: ArrowPathIcon },
      { key: 'nav.backup', name: 'Backup & Restore', href: '/admin/backup', icon: ArrowDownTrayIcon },
    ],
  },
];

const navigation: NavItem[] = navGroups.flatMap((g) => g.items);

interface AdminLayoutProps {
  children: ReactNode;
}

const LAST_SEEN_ORDER_ID_KEY = 'fanuc_admin_last_seen_order_id';
const SIDEBAR_COLLAPSED_KEY = 'vc_admin_sidebar_collapsed';

function getInitials(name?: string | null) {
  const s = (name || '').trim();
  if (!s) return 'A';
  const parts = s.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return s.slice(0, 2).toUpperCase();
}

function AdminLayoutInner({ children }: AdminLayoutProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [navQuery, setNavQuery] = useState('');
  const [isNotificationOpen, setIsNotificationOpen] = useState(false);
  const [lastSeenOrderId, setLastSeenOrderId] = useState<number | null>(null);
  const [notificationStateReady, setNotificationStateReady] = useState(false);
  const pathname = usePathname();
  const { user } = useAuth();
  const logoutMutation = useLogout();
  const { locale, setLocale, t } = useAdminI18n();

  const mainRef = useRef<HTMLElement | null>(null);
  const notificationPanelRef = useRef<HTMLDivElement | null>(null);
  const navSearchRef = useRef<HTMLInputElement | null>(null);

  const handleLogout = () => {
    logoutMutation.mutate();
  };

  // Nested routes (e.g. /admin/products/new, /admin/products/[id]/edit) highlight their parent entry.
  const activeNav = useMemo(
    () => navigation
      .filter((item) => pathname === item.href || pathname.startsWith(item.href + '/'))
      .sort((a, b) => b.href.length - a.href.length)[0],
    [pathname]
  );

  const activeGroup = useMemo(
    () => (activeNav ? navGroups.find((g) => g.items.some((i) => i.href === activeNav.href)) : undefined),
    [activeNav]
  );

  const groupLabel = useCallback(
    (g: NavGroup) => (locale === 'zh' ? g.label.zh : g.label.en),
    [locale]
  );

  const filteredGroups = useMemo(() => {
    const q = navQuery.trim().toLowerCase();
    if (!q) return navGroups;
    return navGroups
      .map((g) => ({
        ...g,
        items: g.items.filter((item) => {
          const label = t(item.key, item.name).toLowerCase();
          return label.includes(q) || item.name.toLowerCase().includes(q) || item.href.toLowerCase().includes(q);
        }),
      }))
      .filter((g) => g.items.length > 0);
  }, [navQuery, t]);

  // Restore collapsed state (desktop only).
  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY) === '1');
    } catch {
      // ignore
    }
  }, []);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  // Ctrl/Cmd + K focuses the menu search.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (window.matchMedia('(max-width: 1023px)').matches) setSidebarOpen(true);
        setCollapsed(false);
        requestAnimationFrame(() => navSearchRef.current?.focus());
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Close the mobile drawer on navigation.
  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  const { data: recentOrdersData, isFetching: isRecentOrdersFetching } = useQuery({
    queryKey: queryKeys.orders.recent(),
    queryFn: () => OrderService.getOrders({ page: 1, page_size: 20 }),
    enabled: !!user,
    refetchInterval: 30000,
    refetchIntervalInBackground: true,
    staleTime: 5000,
  });

  const recentOrders = useMemo<Order[]>(() => recentOrdersData?.data ?? [], [recentOrdersData]);

  const persistLastSeenOrderId = useCallback((orderId: number) => {
    setLastSeenOrderId(orderId);
    try {
      window.localStorage.setItem(LAST_SEEN_ORDER_ID_KEY, String(orderId));
    } catch {
      // ignore
    }
  }, []);

  const markOrderNotificationsAsRead = useCallback(() => {
    if (!notificationStateReady || recentOrders.length === 0) {
      return;
    }

    const newestOrderId = recentOrders[0].id;
    if (!Number.isFinite(newestOrderId) || newestOrderId <= 0) {
      return;
    }
    if (lastSeenOrderId !== null && newestOrderId <= lastSeenOrderId) {
      return;
    }

    persistLastSeenOrderId(newestOrderId);
  }, [notificationStateReady, recentOrders, lastSeenOrderId, persistLastSeenOrderId]);

  const closeNotificationPanel = useCallback(() => {
    setIsNotificationOpen(false);
    markOrderNotificationsAsRead();
  }, [markOrderNotificationsAsRead]);

  const handleNotificationToggle = useCallback(() => {
    setIsNotificationOpen((prev) => {
      if (prev) {
        markOrderNotificationsAsRead();
        return false;
      }
      return true;
    });
  }, [markOrderNotificationsAsRead]);

  const newOrders = useMemo<Order[]>(() => {
    if (!notificationStateReady || lastSeenOrderId === null) {
      return [];
    }
    return recentOrders.filter((order) => order.id > lastSeenOrderId);
  }, [notificationStateReady, lastSeenOrderId, recentOrders]);

  const unreadOrderCount = newOrders.length;

  const formatNotificationTime = useCallback((createdAt: string) => {
    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) {
      return createdAt;
    }
    return date.toLocaleString(locale === 'zh' ? 'zh-CN' : 'en-US', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [locale]);

  // Persist and restore scroll position for admin pages.
  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;

    const key = `admin-scroll:${pathname}`;

    try {
      const raw = window.sessionStorage.getItem(key);
      const y = raw ? Number(raw) : 0;
      if (Number.isFinite(y) && y > 0) {
        requestAnimationFrame(() => {
          el.scrollTop = y;
        });
      }
    } catch {
      // ignore
    }

    const onScroll = () => {
      try {
        window.sessionStorage.setItem(key, String(el.scrollTop || 0));
      } catch {
        // ignore
      }
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      try {
        window.sessionStorage.setItem(key, String(el.scrollTop || 0));
      } catch {
        // ignore
      }
    };
  }, [pathname]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(LAST_SEEN_ORDER_ID_KEY);
      if (raw !== null) {
        const parsed = Number(raw);
        if (Number.isFinite(parsed) && parsed > 0) {
          setLastSeenOrderId(parsed);
        }
      }
    } catch {
      // ignore
    } finally {
      setNotificationStateReady(true);
    }
  }, []);

  useEffect(() => {
    if (!notificationStateReady || lastSeenOrderId !== null || recentOrders.length === 0) {
      return;
    }

    const newestOrderId = recentOrders[0].id;
    if (!Number.isFinite(newestOrderId) || newestOrderId <= 0) {
      return;
    }

    persistLastSeenOrderId(newestOrderId);
  }, [notificationStateReady, lastSeenOrderId, recentOrders, persistLastSeenOrderId]);

  useEffect(() => {
    if (!isNotificationOpen) {
      return;
    }

    const handleClickOutside = (event: MouseEvent) => {
      if (!notificationPanelRef.current) {
        return;
      }
      if (notificationPanelRef.current.contains(event.target as Node)) {
        return;
      }
      closeNotificationPanel();
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeNotificationPanel();
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isNotificationOpen, closeNotificationPanel]);

  const displayName = user?.full_name || user?.username || 'Admin';
  const pageTitle = activeNav ? t(activeNav.key, activeNav.name) : t('admin.panel', 'Admin Panel');
  // On mobile the drawer is always full width, so "collapsed" only applies at lg+.
  const rail = collapsed;

  return (
    <div className={`admin-shell flex h-screen h-dvh overflow-hidden ${rail ? 'admin-shell--rail' : ''}`}>
      {/* Mobile overlay */}
      <div
        className={`fixed inset-0 z-40 bg-[#0b0f17]/60 backdrop-blur-[2px] transition-opacity duration-300 lg:hidden ${
          sidebarOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
        }`}
        onClick={() => setSidebarOpen(false)}
        aria-hidden="true"
      />

      {/* Sidebar */}
      <aside
        className={`admin-sidebar fixed inset-y-0 left-0 z-50 flex h-screen h-dvh w-[17rem] max-w-[86vw] flex-col transition-[transform,width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] lg:static lg:translate-x-0 ${
          rail ? 'lg:w-[4.75rem]' : 'lg:w-[17rem]'
        } ${sidebarOpen ? 'translate-x-0' : '-translate-x-full'}`}
        aria-label={t('admin.menu', 'Menu')}
      >
        {/* Brand */}
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-4">
          <Link href="/admin" prefetch={false} className="flex min-w-0 items-center gap-3">
            <span className="admin-logo-mark">V</span>
            <span className={`admin-rail-hide min-w-0 leading-tight`}>
              <span className="block truncate text-[15px] font-extrabold tracking-tight text-white">Vcocnc</span>
              <span className="block truncate text-[11px] font-medium uppercase tracking-[0.16em] text-yellow-400/80">
                {t('admin.panel', 'Admin Panel')}
              </span>
            </span>
          </Link>
          <button
            className="flex h-8 w-8 items-center justify-center rounded-lg text-gray-400 hover:bg-white/10 hover:text-white lg:hidden"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close menu"
          >
            <XMarkIcon className="h-5 w-5" />
          </button>
        </div>

        {/* Menu search */}
        <div className="admin-rail-hide shrink-0 px-3 pb-2">
          <label className="admin-nav-search">
            <MagnifyingGlassIcon className="h-4 w-4 shrink-0 text-gray-500" aria-hidden="true" />
            <input
              ref={navSearchRef}
              value={navQuery}
              onChange={(e) => setNavQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setNavQuery('');
                  (e.target as HTMLInputElement).blur();
                }
              }}
              placeholder={locale === 'zh' ? '搜索菜单…' : 'Search menu…'}
              aria-label={locale === 'zh' ? '搜索菜单' : 'Search menu'}
            />
            <kbd className="hidden rounded border border-white/10 px-1.5 text-[10px] font-semibold text-gray-500 lg:inline">Ctrl K</kbd>
          </label>
        </div>

        <nav className="admin-sidebar-scroll min-h-0 flex-1 overflow-y-auto px-3 pb-4">
          {filteredGroups.length === 0 && (
            <p className="px-3 py-6 text-center text-xs text-gray-500">
              {locale === 'zh' ? '没有匹配的菜单' : 'No matching menu'}
            </p>
          )}
          {filteredGroups.map((group) => (
            <div key={group.id} className="admin-nav-group">
              <p className="admin-nav-heading">
                <span className="admin-rail-hide">{groupLabel(group)}</span>
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const isActive = activeNav?.href === item.href;
                  const label = t(item.key, item.name);
                  const showOrderBadge = item.href === '/admin/orders' && unreadOrderCount > 0;
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        prefetch={false}
                        title={rail ? label : undefined}
                        aria-current={isActive ? 'page' : undefined}
                        className={`admin-nav-link ${isActive ? 'is-active' : ''}`}
                        onClick={() => setNavQuery('')}
                      >
                        <item.icon className="admin-nav-icon" aria-hidden="true" />
                        <span className="admin-rail-hide min-w-0 flex-1 truncate">{label}</span>
                        {showOrderBadge && (
                          <span className="admin-nav-badge">{unreadOrderCount > 99 ? '99+' : unreadOrderCount}</span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* User + collapse */}
        <div className="shrink-0 border-t border-white/[0.06] p-3">
          <div className="flex items-center gap-3 rounded-xl px-2 py-2">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-yellow-300 to-amber-500 text-xs font-black text-black">
              {getInitials(displayName)}
            </span>
            <div className="admin-rail-hide min-w-0 flex-1">
              <p className="truncate text-sm font-semibold text-white">{displayName}</p>
              <p className="truncate text-[11px] uppercase tracking-wider text-gray-500">{user?.role}</p>
            </div>
            <button
              onClick={handleLogout}
              className="admin-rail-hide flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-gray-400 transition hover:bg-white/10 hover:text-white"
              title={t('action.signOut', 'Sign out')}
              aria-label={t('action.signOut', 'Sign out')}
            >
              <ArrowRightOnRectangleIcon className="h-4 w-4" />
            </button>
          </div>
          <button
            type="button"
            onClick={toggleCollapsed}
            className="mt-1 hidden w-full items-center justify-center gap-2 rounded-lg px-2 py-2 text-xs font-medium text-gray-500 transition hover:bg-white/5 hover:text-gray-200 lg:flex"
            aria-label={rail ? (locale === 'zh' ? '展开侧栏' : 'Expand sidebar') : (locale === 'zh' ? '收起侧栏' : 'Collapse sidebar')}
            title={rail ? (locale === 'zh' ? '展开侧栏' : 'Expand sidebar') : (locale === 'zh' ? '收起侧栏' : 'Collapse sidebar')}
          >
            {rail ? <ChevronDoubleRightIcon className="h-4 w-4" /> : <ChevronDoubleLeftIcon className="h-4 w-4" />}
            <span className="admin-rail-hide">{locale === 'zh' ? '收起侧栏' : 'Collapse'}</span>
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="admin-topbar">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <button
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-600 hover:bg-gray-100 lg:hidden"
                onClick={() => setSidebarOpen(true)}
                aria-label={t('admin.menu', 'Menu')}
              >
                <Bars3Icon className="h-5 w-5" />
              </button>

              <div className="min-w-0">
                {activeGroup && activeNav?.href !== '/admin' && (
                  <p className="hidden items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-gray-400 sm:flex">
                    {groupLabel(activeGroup)}
                    <ChevronRightIcon className="h-3 w-3" aria-hidden="true" />
                  </p>
                )}
                <h1 className="truncate text-base font-bold tracking-tight text-gray-900 sm:text-lg">{pageTitle}</h1>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <a
                href="/"
                target="_blank"
                rel="noopener noreferrer"
                className="hidden items-center gap-1.5 rounded-full border border-gray-200 px-3 py-1.5 text-xs font-semibold text-gray-600 transition hover:border-gray-900 hover:text-gray-900 md:inline-flex"
              >
                {locale === 'zh' ? '查看网站' : 'View site'}
                <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" aria-hidden="true" />
              </a>

              {/* Notifications */}
              <div className="sm:relative" ref={notificationPanelRef}>
                <button
                  onClick={handleNotificationToggle}
                  className="admin-icon-btn"
                  aria-haspopup="menu"
                  aria-expanded={isNotificationOpen}
                  aria-label={t('orders.notice.button', locale === 'zh' ? '订单提醒' : 'Order notifications')}
                  title={t('orders.notice.button', locale === 'zh' ? '订单提醒' : 'Order notifications')}
                >
                  <BellIcon className={`h-5 w-5 ${unreadOrderCount > 0 ? 'admin-bell-ring' : ''}`} />
                  {unreadOrderCount > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold leading-none text-white ring-2 ring-white">
                      {unreadOrderCount > 99 ? '99+' : unreadOrderCount}
                    </span>
                  )}
                </button>

                {isNotificationOpen && (
                  <div className="admin-pop fixed inset-x-2 top-16 z-50 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-96">
                    <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3">
                      <h3 className="text-sm font-bold text-gray-900">
                        {t('orders.notice.title', locale === 'zh' ? '新订单提醒' : 'New Order Alerts')}
                      </h3>
                      {isRecentOrdersFetching && (
                        <span className="text-xs text-gray-400">{t('orders.notice.refreshing', locale === 'zh' ? '刷新中...' : 'Refreshing...')}</span>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto">
                      {newOrders.length > 0 ? (
                        <ul className="divide-y divide-gray-100">
                          {newOrders.slice(0, 10).map((order) => (
                            <li key={order.id}>
                              <Link
                                href={`/admin/orders/${order.id}`}
                                prefetch={false}
                                onClick={closeNotificationPanel}
                                className="flex items-start gap-3 px-4 py-3 transition hover:bg-gray-50"
                              >
                                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                                  <ShoppingBagIcon className="h-4 w-4" aria-hidden="true" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-3">
                                    <p className="truncate text-sm font-semibold text-gray-900">#{order.order_number || order.id}</p>
                                    <p className="whitespace-nowrap text-xs font-bold text-emerald-600">
                                      {formatCurrency(order.total_amount || 0, order.currency || 'USD')}
                                    </p>
                                  </div>
                                  <p className="truncate text-xs text-gray-500">{order.customer_name || order.customer_email}</p>
                                  <p className="mt-0.5 text-[11px] text-gray-400">{formatNotificationTime(order.created_at)}</p>
                                </div>
                              </Link>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <div className="px-4 py-10 text-center">
                          <BellIcon className="mx-auto h-8 w-8 text-gray-300" aria-hidden="true" />
                          <p className="mt-2 text-sm text-gray-500">
                            {t('orders.notice.empty', locale === 'zh' ? '没有新的内容' : 'No new content')}
                          </p>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between border-t border-gray-100 bg-gray-50 px-4 py-2.5">
                      <Link
                        href="/admin/orders"
                        prefetch={false}
                        onClick={closeNotificationPanel}
                        className="text-xs font-semibold text-blue-600 hover:text-blue-700"
                      >
                        {t('orders.notice.viewAll', locale === 'zh' ? '查看全部订单' : 'View all orders')}
                      </Link>
                      {newOrders.length > 0 && (
                        <button
                          onClick={closeNotificationPanel}
                          className="text-xs font-semibold text-gray-500 hover:text-gray-700"
                        >
                          {t('orders.notice.markRead', locale === 'zh' ? '标记为已读' : 'Mark as read')}
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Language segmented toggle */}
              <div className="admin-seg" role="group" aria-label={t('action.language', 'Language')}>
                <button
                  type="button"
                  onClick={() => setLocale('zh')}
                  className={locale === 'zh' ? 'is-on' : ''}
                  aria-pressed={locale === 'zh'}
                >
                  中
                </button>
                <button
                  type="button"
                  onClick={() => setLocale('en')}
                  className={locale === 'en' ? 'is-on' : ''}
                  aria-pressed={locale === 'en'}
                >
                  EN
                </button>
              </div>

              {/* User chip */}
              <div className="ml-1 hidden items-center gap-2.5 border-l border-gray-200 pl-3 md:flex">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0b0f17] text-[11px] font-black text-yellow-400">
                  {getInitials(displayName)}
                </span>
                <div className="hidden leading-tight xl:block">
                  <p className="max-w-[10rem] truncate text-sm font-semibold text-gray-900">{displayName}</p>
                  <p className="text-[11px] uppercase tracking-wider text-gray-500">{user?.role}</p>
                </div>
              </div>

              <button
                onClick={handleLogout}
                className="admin-icon-btn"
                title={t('action.signOut', 'Sign out')}
                aria-label={t('action.signOut', 'Sign out')}
              >
                <ArrowRightOnRectangleIcon className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main ref={mainRef} className="admin-main min-w-0 flex-1 overflow-y-auto">
          <div key={pathname} className="admin-page p-4 sm:p-6 lg:p-8">
            {children}
          </div>
        </main>
        <AIAgentAssistant />
      </div>
    </div>
  );
}

export function AdminLayout({ children }: AdminLayoutProps) {
  return (
    <AuthGuard>
      <AdminLayoutInner>{children}</AdminLayoutInner>
    </AuthGuard>
  );
}

export default AdminLayout;
