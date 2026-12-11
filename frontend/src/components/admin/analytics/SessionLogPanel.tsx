'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import { NoSymbolIcon, ShieldCheckIcon } from '@heroicons/react/24/outline';
import {
  MagnifyingGlassIcon,
  ArrowPathIcon,
  ArrowDownTrayIcon,
} from '@heroicons/react/24/outline';
import {
  AnalyticsService,
  type V2BaseQuery,
} from '@/services/analytics.service';
import { queryKeys } from '@/lib/react-query';
import {
  channelBadgeClass,
  countryFlag,
  eventBadgeClass,
  eventLabel,
  formatDuration,
  formatNumber,
  formatRelativeTime,
} from './AnalyticsUtils';
import { keywordBasisMeta } from './InboundKeywordsCard';

type SessionQuickFilter = '' | 'live' | 'engaged' | 'add_to_cart' | 'begin_checkout' | 'purchase' | 'customer';

interface SessionLogPanelProps {
  query: V2BaseQuery;
  onSelectSession: (sessionId: string) => void;
  zh: boolean;
}

export default function SessionLogPanel({
  query,
  onSelectSession,
  zh,
}: SessionLogPanelProps) {
  const [page, setPage] = useState(1);
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState('');

  const banMutation = useMutation({
    mutationFn: (vars: { ip: string; scope: 'ip' | 'subnet24' }) =>
      AnalyticsService.banShieldTarget({
        target: vars.ip,
        scope: vars.scope,
        reason: vars.scope === 'subnet24' ? 'sessions_manual_ban_24' : 'sessions_manual_ban',
        hours: 168,
      }),
    onSuccess: (res) => {
      toast.success(
        zh
          ? `已拉黑 ${res.target}，清除 ${res.cleaned_sessions} 条爬虫会话`
          : `Banned ${res.target} & purged ${res.cleaned_sessions} sessions`
      );
      queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() });
      queryClient.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '拉黑失败' : 'Ban failed')),
  });

  const unbanMutation = useMutation({
    mutationFn: (ip: string) => AnalyticsService.unbanShieldTarget(ip),
    onSuccess: () => {
      toast.success(zh ? '已解封' : 'Unbanned');
      queryClient.invalidateQueries({ queryKey: queryKeys.analytics.all() });
      queryClient.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '解封失败' : 'Unban failed')),
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [hasFilter, setHasFilter] = useState<SessionQuickFilter>('');
  const [exporting, setExporting] = useState(false);

  const opts = {
    page,
    page_size: 25,
    q: searchTerm || undefined,
    has: hasFilter || undefined,
  };

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: queryKeys.analytics.v2Sessions(query, opts),
    queryFn: () => AnalyticsService.getV2Sessions(query, opts),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const chips: Array<{ key: SessionQuickFilter; en: string; zh: string }> = [
    { key: '', en: 'All Visits', zh: '全部访问' },
    { key: 'live', en: 'Live Now', zh: '当前在线' },
    { key: 'engaged', en: 'Engaged', zh: '深度浏览' },
    { key: 'add_to_cart', en: 'Added to Cart', zh: '已加购' },
    { key: 'begin_checkout', en: 'Checkout', zh: '已结账' },
    { key: 'purchase', en: 'Purchased', zh: '已购买' },
    { key: 'customer', en: 'Customers', zh: '登录客户' },
  ];

  const handleExportCSV = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      await AnalyticsService.exportV2SessionsCSV(query, {
        q: searchTerm || undefined,
        has: hasFilter || undefined,
      });
    } catch {
      // keep silent in UI, browser network log records any auth/network error
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
      {/* Toolbar */}
      <div className="p-5 border-b border-slate-100 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-slate-900">
                {zh ? '实时访客会话日志 (Visitor Log)' : 'Real-Time Visitor Session Log'}
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                {zh ? '每 10 秒同步' : 'Auto-sync 10s'}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              {zh
                ? '每次真实浏览器访问实时聚合为一条会话；点击任意行查看完整点击轨迹与停留深度'
                : 'Each real browser visit aggregated in near real-time; click any row for full clickstream journey'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleExportCSV()}
              disabled={exporting || !data?.total}
              title={zh ? '导出当前筛选范围内的全部会话（最多 5,000 条，Excel 兼容 UTF-8）' : 'Export up to 5,000 filtered sessions as Excel-friendly CSV'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              <ArrowDownTrayIcon className={`w-3.5 h-3.5 ${exporting ? 'animate-bounce' : ''}`} />
              {exporting ? (zh ? '导出中…' : 'Exporting…') : (zh ? '导出全量 CSV' : 'Export CSV')}
            </button>
            <button
              type="button"
              onClick={() => void refetch()}
              disabled={isFetching}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              <ArrowPathIcon className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
              {zh ? '刷新' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Search + Quick Chips */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {chips.map((c) => (
              <button
                key={c.key || 'all'}
                type="button"
                onClick={() => {
                  setHasFilter(c.key);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  hasFilter === c.key
                    ? 'bg-slate-900 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200/80'
                }`}
              >
                {zh ? c.zh : c.en}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSearchTerm(searchInput.trim());
              setPage(1);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <MagnifyingGlassIcon className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={zh ? '搜索 IP / 关键词 / 城市 / 页面 / 来源 / 邮箱…' : 'Search IP, keyword, city, path, referrer, email…'}
                className="w-64 sm:w-72 rounded-lg border border-slate-200 pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
              />
            </div>
            <button
              type="submit"
              className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
            >
              {zh ? '搜索' : 'Search'}
            </button>
            {searchTerm && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSearchTerm('');
                  setPage(1);
                }}
                className="text-xs text-slate-500 hover:text-slate-800 underline"
              >
                {zh ? '清除' : 'Clear'}
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="min-w-full text-xs">
          <thead>
            <tr className="bg-slate-50/80 text-left text-[11px] font-semibold uppercase tracking-wide text-slate-500 border-b border-slate-200/70">
              <th className="py-3 pl-5 pr-3">{zh ? '访客 / IP' : 'Visitor / IP'}</th>
              <th className="py-3 px-3">{zh ? '地区' : 'Location'}</th>
              <th className="py-3 px-3">{zh ? '流量来源' : 'Source'}</th>
              <th className="py-3 px-3">{zh ? '着陆页 → 退出页' : 'Entry → Exit'}</th>
              <th className="py-3 px-3">{zh ? '设备环境' : 'Device'}</th>
              <th className="py-3 px-3 text-right">{zh ? '页数 / 时长' : 'PV / Dur'}</th>
              <th className="py-3 px-3">{zh ? '转化事件' : 'Events'}</th>
              <th className="py-3 pl-3 pr-5 text-right">{zh ? '最近活跃' : 'Last Active'}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={8} className="px-5 py-3">
                    <div className="h-8 rounded-lg bg-slate-100 animate-pulse" />
                  </td>
                </tr>
              ))
            ) : data?.data && data.data.length > 0 ? (
              data.data.map((row) => (
                <tr
                  key={row.session_id}
                  onClick={() => onSelectSession(row.session_id)}
                  className="hover:bg-indigo-50/40 cursor-pointer transition-colors"
                >
                  <td className="py-3 pl-5 pr-3">
                    <div className="flex items-center gap-2">
                      {row.is_live ? (
                        <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0 animate-pulse" title="Live" />
                      ) : (
                        <span className="h-2 w-2 rounded-full bg-slate-300 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {row.customer_email ? (
                            <span className="font-semibold text-indigo-700 truncate max-w-[160px]" title={row.customer_email}>
                              {row.customer_name || row.customer_email}
                            </span>
                          ) : (
                            <span className="font-mono text-slate-800">{row.ip_address || '-'}</span>
                          )}
                          {row.is_new_visitor ? (
                            <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-bold text-emerald-700">
                              {zh ? '新' : 'NEW'}
                            </span>
                          ) : row.visit_count > 1 ? (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">
                              ×{row.visit_count}
                            </span>
                          ) : null}
                          {row.is_bot && (
                            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                              BOT
                            </span>
                          )}
                          {row.pow_status === 'passed' ? (
                            <span className="inline-flex items-center gap-0.5 rounded bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              <ShieldCheckIcon className="w-3 h-3" />
                              {zh ? '已过PoW' : 'PoW ✓'}
                            </span>
                          ) : row.pow_status === 'challenged' ? (
                            <span className="rounded bg-amber-50 border border-amber-200 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                              {zh ? '未过PoW' : 'PoW !'}
                            </span>
                          ) : null}
                        </div>
                        {row.customer_email && (
                          <div className="font-mono text-[11px] text-slate-400">{row.ip_address}</div>
                        )}
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <span className="text-sm leading-none">{countryFlag(row.country_code)}</span>
                      <div>
                        <div className="font-medium text-slate-800">
                          {row.country || row.country_code || (zh ? '未知' : 'Unknown')}
                        </div>
                        {row.city && <div className="text-[11px] text-slate-400">{row.city}</div>}
                      </div>
                    </div>
                  </td>

                  <td className="py-3 px-3">
                    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium ${channelBadgeClass(row.channel)}`}>
                      {row.channel || 'Direct'}
                    </span>
                    {(row.referrer_host || row.utm_source) && (
                      <div className="mt-0.5 text-[11px] text-slate-400 truncate max-w-[160px]" title={row.referrer_host || row.utm_source}>
                        {row.referrer_host || row.utm_source}
                      </div>
                    )}
                    {row.inferred_keyword && (() => {
                      const km = keywordBasisMeta(row.keyword_basis, zh);
                      return (
                        <div
                          className="mt-1 flex items-center gap-1 max-w-[200px]"
                          title={`${km.label}: ${row.inferred_keyword}${row.keyword_detail ? ` (${row.keyword_detail})` : ''}`}
                        >
                          <span className={`shrink-0 rounded border px-1 py-0.2 text-[9px] font-bold ${km.className}`}>
                            {km.shortLabel}
                          </span>
                          <span className="truncate text-[11px] font-semibold text-slate-700">
                            {row.inferred_keyword}
                          </span>
                        </div>
                      );
                    })()}
                  </td>

                  <td className="py-3 px-3 max-w-[240px]">
                    <div className="font-mono text-slate-800 truncate" title={row.entry_path}>
                      {row.entry_path || '/'}
                    </div>
                    {row.exit_path && row.exit_path !== row.entry_path && (
                      <div className="font-mono text-[11px] text-slate-400 truncate" title={row.exit_path}>
                        → {row.exit_path}
                      </div>
                    )}
                  </td>

                  <td className="py-3 px-3 whitespace-nowrap text-slate-600">
                    <div className="font-medium capitalize">{row.device || 'desktop'}</div>
                    <div className="text-[11px] text-slate-400">
                      {[row.browser, row.os].filter(Boolean).join(' · ')}
                    </div>
                  </td>

                  <td className="py-3 px-3 text-right whitespace-nowrap tabular-nums">
                    <div className="font-bold text-slate-900">{row.pageviews} PV</div>
                    <div className="text-[11px] text-slate-400">{formatDuration(row.duration)}</div>
                  </td>

                  <td className="py-3 px-3">
                    {row.event_names && row.event_names.length > 0 ? (
                      <div className="flex flex-wrap gap-1">
                        {row.event_names.map((ev) => (
                          <span
                            key={ev}
                            className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold ${eventBadgeClass(ev)}`}
                          >
                            {eventLabel(ev, zh)}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-slate-300">—</span>
                    )}
                  </td>

                  <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-2">
                      <div>
                        <div className="font-medium text-slate-700">{formatRelativeTime(row.last_seen_at, zh)}</div>
                        <div className="text-[11px] text-slate-400 tabular-nums">
                          {new Date(row.last_seen_at).toLocaleTimeString()}
                        </div>
                      </div>
                      {row.ip_address && (
                        row.is_banned ? (
                          <button
                            type="button"
                            onClick={() => unbanMutation.mutate(row.ip_address)}
                            className="rounded border border-rose-200 bg-rose-50 px-1.5 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-100"
                          >
                            {zh ? '解封' : 'Unban'}
                          </button>
                        ) : (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => banMutation.mutate({ ip: row.ip_address, scope: 'ip' })}
                              className="inline-flex items-center gap-0.5 rounded border border-rose-200 bg-white px-1.5 py-1 text-[10px] font-semibold text-rose-600 hover:bg-rose-50"
                              title={zh ? `拉黑 ${row.ip_address}` : `Ban ${row.ip_address}`}
                            >
                              <NoSymbolIcon className="w-3 h-3" />
                              {zh ? '拉黑' : 'Ban'}
                            </button>
                            {row.ip_address.includes('.') && (
                              <button
                                type="button"
                                onClick={() => banMutation.mutate({ ip: row.ip_address, scope: 'subnet24' })}
                                className="rounded border border-slate-200 bg-white px-1.5 py-1 text-[10px] text-slate-500 hover:border-rose-300 hover:text-rose-700"
                                title={zh ? '拉黑 /24 网段' : 'Ban /24 subnet'}
                              >
                                /24
                              </button>
                            )}
                          </div>
                        )
                      )}
                    </div>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={8} className="py-14 text-center text-slate-400">
                  {zh
                    ? '当前筛选条件下暂无会话记录。打开无痕窗口访问前台页面，1 秒内即可在此看到实时轨迹。'
                    : 'No visitor sessions match your filters yet. Visit the storefront in an incognito tab to see a live session within ~1s.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {data && data.total > 0 && (
        <div className="px-5 py-3.5 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>
            {zh
              ? `第 ${data.page} / ${Math.max(1, data.total_pages)} 页 · 共 ${formatNumber(data.total)} 条会话`
              : `Page ${data.page} of ${Math.max(1, data.total_pages)} · ${formatNumber(data.total)} total sessions`}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={data.page <= 1}
              className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              {zh ? '上一页' : 'Prev'}
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
              disabled={data.page >= data.total_pages}
              className="rounded-lg border border-slate-200 px-3 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              {zh ? '下一页' : 'Next'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
