"use client";

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import {
  CubeIcon,
  ShoppingBagIcon,
  UsersIcon,
  CurrencyDollarIcon,
  TagIcon,
  ArrowUpRightIcon,
  PlusIcon,
  ChartBarIcon,
} from '@heroicons/react/24/outline';
import AdminLayout from '@/components/admin/AdminLayout';
import { DashboardService } from '@/services';
import { queryKeys } from '@/lib/react-query';
import { formatCurrency } from '@/lib/utils';
import { useAdminI18n } from '@/lib/admin-i18n';

const emptyStats = {
  total_products: 0,
  active_products: 0,
  featured_products: 0,
  total_categories: 0,
  total_orders: 0,
  pending_orders: 0,
  completed_orders: 0,
  monthly_orders: 0,
  total_revenue: 0,
  monthly_revenue: 0,
  total_users: 0,
  active_users: 0,
  total_banners: 0,
  total_purchase_links: 0,
};

function MetricCard({
  label,
  value,
  sub,
  icon: Icon,
  href,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  href?: string;
}) {
  const inner = (
    <div className="group flex flex-col justify-between rounded-[10px] border border-zinc-200 bg-white p-5 transition hover:border-zinc-300">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-zinc-500">{label}</span>
        <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-50 text-zinc-500 ring-1 ring-zinc-200/70 transition group-hover:text-zinc-900">
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
      </div>
      <div className="mt-3 flex items-baseline justify-between gap-2">
        <span className="text-2xl font-semibold tracking-tight text-zinc-950 tabular-nums">
          {value}
        </span>
        {href && (
          <ArrowUpRightIcon className="h-3.5 w-3.5 text-zinc-300 transition group-hover:text-zinc-700" />
        )}
      </div>
      {sub && <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">{sub}</p>}
    </div>
  );
  return href ? <Link href={href} prefetch={false}>{inner}</Link> : inner;
}

export default function AdminDashboard() {
  const { locale, t } = useAdminI18n();
  const zh = locale === 'zh';

  const { data: dashboardData, isLoading: isStatsLoading } = useQuery({
    queryKey: queryKeys.dashboard.stats(),
    queryFn: DashboardService.getDashboardStats,
  });

  const {
    data: ordersData,
    isLoading: isRecentOrdersLoading,
    error: recentOrdersError,
  } = useQuery({
    queryKey: ['dashboard', 'recent-orders', { includePending: false }],
    queryFn: () => DashboardService.getRecentOrders(6, false),
  });

  const {
    data: productsData,
    isLoading: isTopProductsLoading,
    error: topProductsError,
  } = useQuery({
    queryKey: ['dashboard', 'top-products', 30],
    queryFn: () => DashboardService.getTopProducts(6, 30),
  });

  const { data: revenueData } = useQuery({
    queryKey: ['dashboard', 'revenue', 'month'],
    queryFn: () => DashboardService.getRevenueData('month'),
  });

  const stats = dashboardData ?? emptyStats;
  const recentOrders = ordersData ?? [];
  const topProducts = productsData ?? [];
  const series = Array.isArray(revenueData) ? revenueData : [];
  const maxRevenue = Math.max(...series.map((d) => Number(d.revenue || 0)), 1);
  const seriesTotal = series.reduce((sum, d) => sum + Number(d.revenue || 0), 0);
  const seriesOrders = series.reduce((sum, d) => sum + Number(d.orders || 0), 0);

  const activePct =
    stats.total_products > 0
      ? Math.round((stats.active_products / stats.total_products) * 100)
      : 0;

  const getOrderStatusMeta = (status: string) => {
    const s = String(status || '').toLowerCase();
    if (s === 'delivered' || s === 'completed') {
      return {
        label: t('orders.status.delivered', zh ? '已送达' : 'Delivered'),
        dot: 'bg-emerald-500',
        cls: 'text-emerald-700 bg-emerald-50 border-emerald-200/70',
      };
    }
    if (s === 'shipped') {
      return {
        label: t('orders.status.shipped', zh ? '已发货' : 'Shipped'),
        dot: 'bg-sky-500',
        cls: 'text-sky-700 bg-sky-50 border-sky-200/70',
      };
    }
    if (s === 'processing' || s === 'confirmed') {
      return {
        label: t('orders.status.processing', zh ? '处理中' : 'Processing'),
        dot: 'bg-zinc-700',
        cls: 'text-zinc-700 bg-zinc-100 border-zinc-200',
      };
    }
    if (s === 'cancelled') {
      return {
        label: t('orders.status.cancelled', zh ? '已取消' : 'Cancelled'),
        dot: 'bg-rose-500',
        cls: 'text-rose-700 bg-rose-50 border-rose-200/70',
      };
    }
    return {
      label: t('orders.status.pending', zh ? '待处理' : 'Pending'),
      dot: 'bg-amber-500',
      cls: 'text-amber-700 bg-amber-50 border-amber-200/70',
    };
  };

  if (isStatsLoading) {
    return (
      <AdminLayout>
        <div className="space-y-6 animate-pulse">
          <div className="h-7 w-44 rounded-md bg-zinc-200/80" />
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-28 rounded-[10px] border border-zinc-200 bg-white p-5" />
            ))}
          </div>
          <div className="h-52 rounded-[10px] border border-zinc-200 bg-white p-5" />
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <div className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
              {t('nav.dashboard', zh ? '概览' : 'Overview')}
            </h1>
            <p className="mt-0.5 text-sm text-zinc-500">
              {zh ? '店铺核心指标、营收趋势与近期订单动态。' : 'Store metrics, 30-day revenue trend, and recent activity.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/admin/analytics"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition hover:bg-zinc-50 hover:text-zinc-950"
            >
              <ChartBarIcon className="h-3.5 w-3.5" />
              {zh ? '访客分析' : 'Analytics'}
            </Link>
            <Link
              href="/admin/products/new"
              prefetch={false}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
            >
              <PlusIcon className="h-3.5 w-3.5" />
              {zh ? '新增商品' : 'New Product'}
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <MetricCard
            label={t('dashboard.card.totalRevenue', zh ? '累计营收' : 'Total Revenue')}
            value={formatCurrency(stats.total_revenue)}
            sub={zh ? `本月 ${formatCurrency(stats.monthly_revenue)}` : `${formatCurrency(stats.monthly_revenue)} this month`}
            icon={CurrencyDollarIcon}
            href="/admin/orders"
          />
          <MetricCard
            label={t('dashboard.card.totalOrders', zh ? '已支付订单' : 'Paid Orders')}
            value={stats.total_orders.toLocaleString()}
            sub={
              zh
                ? `本月 ${stats.monthly_orders} 单 · 待处理 ${stats.pending_orders} 单`
                : `${stats.monthly_orders} this month · ${stats.pending_orders} pending`
            }
            icon={ShoppingBagIcon}
            href="/admin/orders"
          />
          <MetricCard
            label={t('dashboard.card.totalProducts', zh ? '商品总数' : 'Total Products')}
            value={stats.total_products.toLocaleString()}
            sub={
              zh
                ? `在售 ${stats.active_products.toLocaleString()} (${activePct}%) · 精选 ${stats.featured_products.toLocaleString()}`
                : `${stats.active_products.toLocaleString()} active (${activePct}%) · ${stats.featured_products.toLocaleString()} featured`
            }
            icon={CubeIcon}
            href="/admin/products"
          />
          <MetricCard
            label={t('dashboard.card.totalCategories', zh ? '分类与成员' : 'Catalog & Team')}
            value={stats.total_categories.toLocaleString()}
            sub={
              zh
                ? `商品分类 · ${stats.active_users} 位活跃管理员`
                : `categories · ${stats.active_users} active admins`
            }
            icon={TagIcon}
            href="/admin/categories"
          />
        </div>

        <div className="rounded-[10px] border border-zinc-200 bg-white p-5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-950">
                {zh ? '近 30 天营收趋势' : '30-Day Revenue'}
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                {zh
                  ? `近 30 天成交 ${formatCurrency(seriesTotal)} · ${seriesOrders} 笔已支付订单`
                  : `${formatCurrency(seriesTotal)} across ${seriesOrders} paid orders`}
              </p>
            </div>
            <Link
              href="/admin/orders"
              prefetch={false}
              className="text-xs font-medium text-zinc-500 transition hover:text-zinc-950"
            >
              {zh ? '查看订单明细 →' : 'View orders →'}
            </Link>
          </div>
          <div className="mt-5 flex h-28 items-end gap-1" aria-label={zh ? '近 30 天营收柱状图' : '30-day revenue bars'}>
            {series.length > 0 ? (
              series.map((point, idx) => {
                const val = Number(point.revenue || 0);
                const pct = val > 0 ? Math.max(8, Math.round((val / maxRevenue) * 100)) : 4;
                return (
                  <div
                    key={`${point.month}-${idx}`}
                    className="group relative flex h-full flex-1 items-end"
                    title={`${point.month}: ${formatCurrency(val)} (${point.orders} ${zh ? '单' : 'orders'})`}
                  >
                    <div
                      className={`w-full rounded-t-[3px] transition-colors ${
                        val > 0
                          ? 'bg-zinc-900 group-hover:bg-zinc-600'
                          : 'bg-zinc-100 group-hover:bg-zinc-200'
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                );
              })
            ) : (
              <div className="flex h-full w-full items-center justify-center text-xs text-zinc-400">
                {zh ? '暂无营收数据' : 'No revenue data yet'}
              </div>
            )}
          </div>
          {series.length > 1 && (
            <div className="mt-2 flex items-center justify-between text-[11px] text-zinc-400 tabular-nums">
              <span>{series[0]?.month}</span>
              <span>{series[Math.floor(series.length / 2)]?.month}</span>
              <span>{series[series.length - 1]?.month}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <div className="rounded-[10px] border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-zinc-950">
                {t('dashboard.recentOrders', zh ? '最近订单' : 'Recent Orders')}
              </h3>
              <Link
                href="/admin/orders"
                prefetch={false}
                className="text-xs font-medium text-zinc-500 transition hover:text-zinc-950"
              >
                {zh ? '全部' : 'All'}
              </Link>
            </div>
            <div className="divide-y divide-zinc-100">
              {isRecentOrdersLoading ? (
                <div className="px-5 py-8 text-center text-xs text-zinc-400">
                  {zh ? '加载中…' : 'Loading…'}
                </div>
              ) : recentOrdersError ? (
                <div className="px-5 py-8 text-center text-xs text-rose-600">
                  {zh ? '加载最近订单失败' : 'Failed to load recent orders'}
                </div>
              ) : recentOrders.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-zinc-400">
                  {zh ? '暂无已支付订单' : 'No paid orders yet'}
                </div>
              ) : (
                recentOrders.map((order: any) => {
                  const st = getOrderStatusMeta(order.status);
                  return (
                    <Link
                      key={order.id}
                      href={`/admin/orders/${order.id}`}
                      prefetch={false}
                      className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-zinc-50"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-zinc-900">
                          #{order.order_number || order.id}
                        </p>
                        <p className="truncate text-xs text-zinc-400">
                          {order.customer_name || order.customer_email}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-3">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${st.cls}`}
                        >
                          <span className={`h-1.5 w-1.5 rounded-full ${st.dot}`} />
                          {st.label}
                        </span>
                        <span className="text-sm font-semibold text-zinc-950 tabular-nums">
                          {formatCurrency(order.total_amount || 0)}
                        </span>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </div>

          <div className="rounded-[10px] border border-zinc-200 bg-white">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-zinc-950">
                {t('dashboard.topProducts', zh ? '近 30 天热销商品' : 'Top Products (30d)')}
              </h3>
              <Link
                href="/admin/products"
                prefetch={false}
                className="text-xs font-medium text-zinc-500 transition hover:text-zinc-950"
              >
                {zh ? '商品库' : 'Catalog'}
              </Link>
            </div>
            <div className="divide-y divide-zinc-100">
              {isTopProductsLoading ? (
                <div className="px-5 py-8 text-center text-xs text-zinc-400">
                  {zh ? '加载中…' : 'Loading…'}
                </div>
              ) : topProductsError ? (
                <div className="px-5 py-8 text-center text-xs text-rose-600">
                  {zh ? '加载热销商品失败' : 'Failed to load top products'}
                </div>
              ) : topProducts.length === 0 ? (
                <div className="px-5 py-10 text-center text-xs text-zinc-400">
                  {zh ? '近 30 天暂无成交商品' : 'No product sales in the last 30 days'}
                </div>
              ) : (
                topProducts.map((product: any) => (
                  <Link
                    key={product.id}
                    href={`/admin/products/${product.id}`}
                    prefetch={false}
                    className="flex items-center justify-between gap-3 px-5 py-3 transition hover:bg-zinc-50"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-zinc-900">
                        {product.name}
                      </p>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-zinc-400">
                        {product.sku}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="text-sm font-semibold text-zinc-950">
                        {formatCurrency(product.revenue || 0)}
                      </p>
                      <p className="text-[11px] text-zinc-400">
                        {zh ? `售出 ${product.total_sold} 件` : `${product.total_sold} sold`}
                      </p>
                    </div>
                  </Link>
                ))
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-zinc-200 bg-white px-5 py-3 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center gap-4 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <UsersIcon className="h-3.5 w-3.5 text-zinc-400" />
              {zh ? `管理员 ${stats.active_users}/${stats.total_users}` : `Admins ${stats.active_users}/${stats.total_users}`}
            </span>
            <span>·</span>
            <span>{zh ? `轮播图 ${stats.total_banners}` : `Banners ${stats.total_banners}`}</span>
            <span>·</span>
            <span>{zh ? `采购外链 ${stats.total_purchase_links}` : `Links ${stats.total_purchase_links}`}</span>
          </div>
          <Link
            href="/admin/cache"
            prefetch={false}
            className="font-medium text-zinc-600 transition hover:text-zinc-950"
          >
            {zh ? '缓存与 CDN 状态 →' : 'Cache & CDN →'}
          </Link>
        </div>
      </div>
    </AdminLayout>
  );
}
