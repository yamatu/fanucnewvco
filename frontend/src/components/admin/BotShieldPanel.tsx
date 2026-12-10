"use client";

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  ShieldCheckIcon,
  ArrowPathIcon,
  TrashIcon,
  NoSymbolIcon,
  CpuChipIcon,
  CheckCircleIcon,
} from '@heroicons/react/24/outline';
import { apiClient } from '@/lib/api';
import { useAdminI18n } from '@/lib/admin-i18n';

interface ShieldSettings {
  enabled: boolean;
  block_fake_bots: boolean;
  pow_enabled: boolean;
  pow_difficulty: number;
  pow_ttl_minutes: number;
  strict_catalog_pow: boolean;
  force_global_pow: boolean;
  honeypot_enabled: boolean;
  honeypot_ban_hours: number;
  public_api_max_page_size: number;
  deep_page_threshold: number;
  subnet_rate_limit_per_min: number;
}

interface ShieldOverview {
  settings: ShieldSettings;
  verifier: {
    last_sync_at?: string | null;
    prefix_counts: Record<string, number>;
    total_cidrs: number;
    last_error?: string;
  };
  stats: Record<string, number>;
  verified_by_family: Record<string, number>;
  banned_count: number;
  banned_ips: Array<{ ip: string; reason: string; banned_at: string; ttl_seconds: number }>;
  pow_subnets?: string[];
  bot_clusters?: Array<{ key: string; reason: string; ip_count: number; sub16_count: number; detected_at: string; ttl_seconds: number }>;
  recent_events: Array<{ time: string; action: string; ip: string; path: string; ua: string; reason: string }>;
}

export default function BotShieldPanel() {
  const { locale } = useAdminI18n();
  const zh = locale === 'zh';
  const qc = useQueryClient();

  const overviewQuery = useQuery<ShieldOverview>({
    queryKey: ['admin', 'shield', 'overview'],
    queryFn: async () => {
      const res = await apiClient.get('/admin/shield/overview');
      return res.data.data;
    },
    staleTime: 10_000,
  });

  const [form, setForm] = useState<ShieldSettings>({
    enabled: true,
    block_fake_bots: true,
    pow_enabled: true,
    pow_difficulty: 16,
    pow_ttl_minutes: 45,
    strict_catalog_pow: true,
    force_global_pow: true,
    honeypot_enabled: true,
    honeypot_ban_hours: 24,
    public_api_max_page_size: 48,
    deep_page_threshold: 5,
    subnet_rate_limit_per_min: 120,
  });

  const [formDirty, setFormDirty] = useState(false);

  const updateForm = (updater: (prev: ShieldSettings) => ShieldSettings) => {
    setFormDirty(true);
    setForm(updater);
  };

  useEffect(() => {
    if (overviewQuery.data?.settings && !formDirty) {
      setForm(overviewQuery.data.settings);
    }
  }, [overviewQuery.data?.settings, formDirty]);

  const currentPowMode: 'off' | 'risk' | 'catalog' | 'global' = !form.pow_enabled
    ? 'off'
    : form.force_global_pow
      ? 'global'
      : form.strict_catalog_pow
        ? 'catalog'
        : 'risk';

  const setPowMode = (mode: 'off' | 'risk' | 'catalog' | 'global') => {
    updateForm((p) => ({
      ...p,
      pow_enabled: mode !== 'off',
      strict_catalog_pow: mode === 'catalog',
      force_global_pow: mode === 'global',
    }));
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.put('/admin/shield/settings', { ...form, pow_mode: currentPowMode });
      return res.data;
    },
    onSuccess: () => {
      setFormDirty(false);
      toast.success(zh ? '反爬防护规则已保存并即时生效' : 'Bot Shield settings saved');
      qc.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '保存失败' : 'Save failed')),
  });

  const syncMutation = useMutation({
    mutationFn: async () => {
      const res = await apiClient.post('/admin/shield/sync-bots');
      return res.data;
    },
    onSuccess: () => {
      toast.success(zh ? '官方搜索引擎 / AI 爬虫 IP 段同步完成' : 'Official bot CIDRs synced');
      qc.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '同步失败' : 'Sync failed')),
  });

  const [manualBanInput, setManualBanInput] = useState('');
  const [manualBanHours, setManualBanHours] = useState(168);

  const manualBanMutation = useMutation({
    mutationFn: async (vars: { target: string; hours: number; reason?: string }) => {
      const res = await apiClient.post('/admin/shield/bans', {
        target: vars.target.trim(),
        hours: vars.hours,
        reason: vars.reason || 'admin_shield_manual',
      });
      return res.data?.data;
    },
    onSuccess: (d: any) => {
      setManualBanInput('');
      toast.success(
        zh
          ? `已拉黑 ${d?.target || ''}，清除 ${d?.cleaned_sessions || 0} 条爬虫会话`
          : `Banned ${d?.target || ''} & purged ${d?.cleaned_sessions || 0} sessions`
      );
      qc.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || e?.message || (zh ? '拉黑失败' : 'Ban failed')),
  });

  const unbanMutation = useMutation({
    mutationFn: async (ip: string) => {
      await apiClient.delete(`/admin/shield/bans?target=${encodeURIComponent(ip)}`);
    },
    onSuccess: () => {
      toast.success(zh ? '已解封' : 'Unbanned');
      qc.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '解封失败' : 'Unban failed')),
  });

  const clearClusterMutation = useMutation({
    mutationFn: async (key: string) => {
      await apiClient.delete(`/admin/shield/clusters?key=${encodeURIComponent(key)}`);
    },
    onSuccess: () => {
      toast.success(zh ? '已清除该指纹聚类规则' : 'Fingerprint cluster cleared');
      qc.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '清除失败' : 'Clear failed')),
  });

  const resetStatsMutation = useMutation({
    mutationFn: async () => {
      await apiClient.post('/admin/shield/reset-stats');
    },
    onSuccess: () => {
      toast.success(zh ? '统计数据已清零' : 'Stats reset');
      qc.invalidateQueries({ queryKey: ['admin', 'shield', 'overview'] });
    },
  });

  const data = overviewQuery.data;
  const stats = data?.stats || {};
  const verifiedBy = data?.verified_by_family || {};
  const prefixCounts = data?.verifier?.prefix_counts || {};

  const approxPowMs = (bits: number) => {
    if (bits <= 13) return '~15ms';
    if (bits === 14) return '~30ms';
    if (bits === 15) return '~60ms';
    if (bits === 16) return '~100ms';
    if (bits === 17) return '~220ms';
    if (bits === 18) return '~450ms';
    return '~900ms+';
  };

  return (
    <div className="space-y-5">
      {/* Header Card */}
      <div className="rounded-[10px] border border-zinc-200 bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <ShieldCheckIcon className="h-5 w-5 text-zinc-900" />
              <h2 className="text-base font-semibold text-zinc-950">
                {zh ? '纯代码反爬与真 SEO/GEO 爬虫核验盾（不依赖 CF）' : 'Pure-Code Anti-Bot Shield & Verified SEO/GEO Bot Engine'}
              </h2>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              {zh
                ? '官方 CIDR 白名单 + FCrDNS 核验真爬虫（Google / Bing / OpenAI / Perplexity / Apple / Baidu），假 UA 直接 403，异常脚本自动走 3KB 无感 SHA-256 哈希质询 + 隐形蜜罐 24h 封禁。'
                : 'Verifies official search/AI bots via CIDR + FCrDNS, returns 403 for spoofed bots, runs invisible SHA-256 PoW for suspicious scrapers, and bans honeypot traps for 24h.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => syncMutation.mutate()}
              disabled={syncMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              <ArrowPathIcon className={`h-3.5 w-3.5 ${syncMutation.isPending ? 'animate-spin' : ''}`} />
              {syncMutation.isPending ? (zh ? '同步中…' : 'Syncing…') : zh ? '同步官方爬虫 IP 段' : 'Sync Official Bot IPs'}
            </button>
            <button
              type="button"
              onClick={() => overviewQuery.refetch()}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50"
            >
              {zh ? '刷新' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* 5 Minimalist KPI Cards */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3.5">
            <div className="text-[11px] font-medium text-zinc-500">{zh ? '真 SEO/GEO 爬虫放行' : 'Verified Bots Allowed'}</div>
            <div className="mt-1 text-xl font-semibold text-emerald-700 tabular-nums">{(stats.verified_bot || 0).toLocaleString()}</div>
            <div className="mt-1 text-[11px] text-zinc-400 tabular-nums">
              {zh ? `已加载官方网段 ${data?.verifier?.total_cidrs || 0} 条` : `${data?.verifier?.total_cidrs || 0} official CIDRs loaded`}
            </div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3.5">
            <div className="text-[11px] font-medium text-zinc-500">{zh ? '假爬虫 UA 拦截 (403)' : 'Fake Bots Blocked (403)'}</div>
            <div className="mt-1 text-xl font-semibold text-rose-600 tabular-nums">{(stats.fake_bot_blocked || 0).toLocaleString()}</div>
            <div className="mt-1 text-[11px] text-zinc-400">{zh ? '冒充 Google/GPT 等直接拦截' : 'Spoofed search/AI UAs'}</div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3.5">
            <div className="text-[11px] font-medium text-zinc-500">{zh ? 'SHA-256 哈希质询' : 'SHA-256 PoW Challenges'}</div>
            <div className="mt-1 text-xl font-semibold text-zinc-950 tabular-nums">
              {(stats.pow_issued || 0).toLocaleString()}{' '}
              <span className="text-xs font-normal text-zinc-400">/ {(stats.pow_passed || 0).toLocaleString()} {zh ? '通过' : 'passed'}</span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-400">
              {zh
                ? `难度 ${form.pow_difficulty} bit (${approxPowMs(form.pow_difficulty)}) · 跨IP聚类 ${(stats.pow_interactive_issued || 0).toLocaleString()}/${(stats.pow_interactive_passed || 0).toLocaleString()}`
                : `${form.pow_difficulty} bits (${approxPowMs(form.pow_difficulty)}) · Clusters ${(stats.pow_interactive_issued || 0).toLocaleString()}/${(stats.pow_interactive_passed || 0).toLocaleString()}`}
            </div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3.5">
            <div className="text-[11px] font-medium text-zinc-500">{zh ? '蜜罐捕获封禁 IP' : 'Honeypot Banned IPs'}</div>
            <div className="mt-1 text-xl font-semibold text-amber-700 tabular-nums">
              {data?.banned_count || 0}{' '}
              <span className="text-xs font-normal text-zinc-400">({(stats.honeypot_blocked || 0).toLocaleString()} {zh ? '次拦截' : 'blocked'})</span>
            </div>
            <div className="mt-1 text-[11px] text-zinc-400">{zh ? '触碰 /_vco_trap/ 自动封禁' : 'Trapped via /_vco_trap/'}</div>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-zinc-50/60 p-3.5">
            <div className="text-[11px] font-medium text-zinc-500">{zh ? '已排除爬虫独立访客' : 'Bot UVs Excluded'}</div>
            <div className="mt-1 text-xl font-semibold text-zinc-900 tabular-nums">{(stats.analytics_bots_excluded || 0).toLocaleString()}</div>
            <div className="mt-1 text-[11px] text-zinc-400">
              <a href="/admin/analytics" className="underline decoration-zinc-300 hover:text-zinc-700">
                {zh ? '已联动 Analytics，不计入 UV' : 'Linked with Analytics UV'}
              </a>
            </div>
          </div>
        </div>

        {/* Official CIDR & Bot Family Breakdown */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-100 bg-zinc-50 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-zinc-700">{zh ? '官方 CIDR 白名单：' : 'Official CIDRs:'}</span>
            {['google', 'openai', 'bing', 'perplexity', 'apple'].map((fam) => (
              <span key={fam} className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-white px-2 py-0.5 text-[11px] text-zinc-700 tabular-nums">
                <CheckCircleIcon className="h-3 w-3 text-emerald-600" />
                {fam}: <strong>{prefixCounts[fam] || 0}</strong>
                {(verifiedBy[fam] || 0) > 0 && <span className="text-emerald-600">(✓{verifiedBy[fam]})</span>}
              </span>
            ))}
            <span className="text-[11px] text-zinc-500">
              {zh ? '+ 国内/国际 AI 直通：' : '+ CN & Global AI Allowed: '}
              {(['doubao', 'deepseek', 'kimi', 'qwen', 'yuanbao', 'baidu', 'anthropic', 'meta', 'amazon', 'cloudflare_ai'] as const).map((fam) => (
                <span key={fam} className="ml-1 inline-flex items-center gap-0.5 rounded border border-emerald-200/80 bg-emerald-50/70 px-1.5 py-0.5 text-[10px] text-emerald-800 tabular-nums">
                  {fam}
                  {(verifiedBy[fam] || 0) > 0 && <strong>({verifiedBy[fam]})</strong>}
                </span>
              ))}
            </span>
          </div>
          {data?.verifier?.last_sync_at && (
            <span className="text-[11px] text-zinc-400 tabular-nums">
              {zh ? '上次同步：' : 'Synced: '}
              {new Date(data.verifier.last_sync_at).toLocaleString()}
            </span>
          )}
        </div>

        {/* Controls & Thresholds */}
        <div className="grid grid-cols-1 gap-4 border-t border-zinc-100 pt-4 md:grid-cols-2">
          <div className="space-y-2.5">
            <label className="flex items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-zinc-900">{zh ? '启用纯代码反爬总开关' : 'Enable Pure-Code Bot Shield'}</div>
                <div className="text-[11px] text-zinc-400">{zh ? '一键总控，关闭后所有请求直通' : 'Master toggle for all shield rules'}</div>
              </div>
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => updateForm((p) => ({ ...p, enabled: e.target.checked }))}
                className="h-4 w-4"
              />
            </label>
            <label className="flex items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-zinc-900">{zh ? '拦截假冒官方爬虫 UA（直接 403）' : 'Block Fake Search/AI Bot UAs (403)'}</div>
                <div className="text-[11px] text-zinc-400">{zh ? '真 Google/GPTBot 放行，伪造直接 403' : 'Verified bots pass; spoofed UAs get 403'}</div>
              </div>
              <input
                type="checkbox"
                checked={form.block_fake_bots}
                onChange={(e) => updateForm((p) => ({ ...p, block_fake_bots: e.target.checked }))}
                className="h-4 w-4"
              />
            </label>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 text-xs space-y-2">
              <div className="flex items-center justify-between">
                <div className="font-semibold text-zinc-950">{zh ? 'PoW 防爬模式（四选一，互斥不冲突）' : 'PoW Protection Mode (Mutually Exclusive)'}</div>
                <span className="rounded-full bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-white">
                  {currentPowMode === 'global'
                    ? zh ? '全站强制无感' : 'Global'
                    : currentPowMode === 'catalog'
                      ? zh ? '商品直连防爬' : 'Catalog'
                      : currentPowMode === 'risk'
                        ? zh ? '仅异常触发' : 'Risk Only'
                        : zh ? '已关闭' : 'Off'}
                </span>
              </div>
              <div className="space-y-1.5">
                {([
                  {
                    id: 'global' as const,
                    title: zh ? '全站强制无感 PoW 拦截（推荐 · 最强）' : 'Global Mandatory Silent PoW (Recommended)',
                    desc: zh
                      ? '全站公开页（含首页、商品/分类、/login）、RSC 预取及公网商品 JSON 均须先过 7 层浏览器完整度 + SHA-256 质询（429 拦截卡死代理池爬虫，仅核心真 SEO/AI：Google/Bing/Apple/OpenAI/Perplexity 与管理员直通 200）'
                      : 'All public pages (/, /products, /login), RSC & catalog APIs require 7-layer integrity + SHA-256 PoW (429 traps proxy bots; only core verified Google/Bing/Apple/OpenAI/Perplexity & admins bypass)',
                  },
                  {
                    id: 'catalog' as const,
                    title: zh ? '商品/分类直达防爬（平衡模式）' : 'Strict Catalog Direct-Hit PoW (Balanced)',
                    desc: zh
                      ? '首页与 Google/Bing 搜索落地免 PoW；直连商品/分类/登录页及异常流量触发无感 PoW'
                      : 'Homepage & Google/Bing landings pass directly; direct cold hits to catalog/login & risky traffic trigger PoW',
                  },
                  {
                    id: 'risk' as const,
                    title: zh ? '仅异常流量无感 PoW（轻量模式）' : 'Suspicious Risk-Only PoW (Light)',
                    desc: zh
                      ? '正常访客零质询；仅旧 Chrome、缺标准头、脚本 UA、深翻页及高危网段触发 PoW'
                      : 'Only triggers on ancient Chrome, missing headers, script UAs, deep pages & flagged subnets',
                  },
                  {
                    id: 'off' as const,
                    title: zh ? '关闭 PoW 质询（仅保留假爬虫 403 与蜜罐）' : 'Disable PoW (Keep Fake-Bot 403 & Honeypot)',
                    desc: zh ? '所有非黑名单流量直通，不触发 SHA-256 验证' : 'No PoW challenges issued; fake bots & bans still blocked',
                  },
                ]).map((opt) => {
                  const active = currentPowMode === opt.id;
                  return (
                    <label
                      key={opt.id}
                      className={`flex cursor-pointer items-start gap-2.5 rounded-lg border px-3 py-2 transition ${
                        active ? 'border-zinc-900 bg-white shadow-xs' : 'border-zinc-200/80 bg-white/60 hover:bg-white'
                      }`}
                    >
                      <input
                        type="radio"
                        name="pow_mode"
                        checked={active}
                        onChange={() => setPowMode(opt.id)}
                        className="mt-0.5 h-3.5 w-3.5 accent-zinc-900"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-zinc-900">{opt.title}</div>
                        <div className="text-[11px] text-zinc-500 leading-snug">{opt.desc}</div>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center justify-between rounded-lg border border-zinc-200 px-3.5 py-2.5 text-xs">
              <div>
                <div className="font-semibold text-zinc-900">{zh ? '隐形蜜罐自动封禁' : 'Invisible Honeypot Auto-Ban'}</div>
                <div className="text-[11px] text-zinc-400">{zh ? '无视 robots.txt 访问陷阱路径立即封 IP' : 'Auto-bans scrapers hitting /_vco_trap/'}</div>
              </div>
              <input
                type="checkbox"
                checked={form.honeypot_enabled}
                onChange={(e) => updateForm((p) => ({ ...p, honeypot_enabled: e.target.checked }))}
                className="h-4 w-4"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs content-start">
            <div className="col-span-2 rounded-lg border border-zinc-200 p-3">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1 font-semibold text-zinc-900">
                  <CpuChipIcon className="h-3.5 w-3.5" />
                  {zh ? 'PoW 哈希难度（前导零位数）' : 'PoW Difficulty (leading zero bits)'}
                </span>
                <span className="font-mono font-semibold text-zinc-900">
                  {form.pow_difficulty} bits ({approxPowMs(form.pow_difficulty)})
                </span>
              </div>
              <input
                type="range"
                min={12}
                max={20}
                step={1}
                value={form.pow_difficulty}
                onChange={(e) => updateForm((p) => ({ ...p, pow_difficulty: Number(e.target.value) }))}
                className="mt-2 w-full accent-zinc-900"
              />
              <div className="flex justify-between text-[10px] text-zinc-400">
                <span>12 (极快)</span>
                <span>16 (推荐 ~100ms)</span>
                <span>20 (严格)</span>
              </div>
            </div>

            <label className="block">
              <span className="font-medium text-zinc-700">{zh ? '通行 Cookie 有效期(分)' : 'Pass Cookie TTL (min)'}</span>
              <input
                type="number"
                min={5}
                max={1440}
                value={form.pow_ttl_minutes}
                onChange={(e) => updateForm((p) => ({ ...p, pow_ttl_minutes: Number(e.target.value) || 45 }))}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </label>

            <label className="block">
              <span className="font-medium text-zinc-700">{zh ? '公网 API 每页上限' : 'Public API max page_size'}</span>
              <input
                type="number"
                min={12}
                max={500}
                value={form.public_api_max_page_size}
                onChange={(e) => updateForm((p) => ({ ...p, public_api_max_page_size: Number(e.target.value) || 48 }))}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </label>

            <label className="block">
              <span className="font-medium text-zinc-700">{zh ? '匿名深翻页阈值 (page >)' : 'Deep page threshold'}</span>
              <input
                type="number"
                min={1}
                max={100}
                value={form.deep_page_threshold}
                onChange={(e) => updateForm((p) => ({ ...p, deep_page_threshold: Number(e.target.value) || 5 }))}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </label>

            <label className="block">
              <span className="font-medium text-zinc-700">{zh ? '蜜罐封禁时长(小时)' : 'Honeypot ban (hours)'}</span>
              <input
                type="number"
                min={1}
                max={720}
                value={form.honeypot_ban_hours}
                onChange={(e) => updateForm((p) => ({ ...p, honeypot_ban_hours: Number(e.target.value) || 24 }))}
                className="mt-1 w-full rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs tabular-nums"
              />
            </label>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-zinc-100 pt-3">
          <button
            type="button"
            onClick={() => resetStatsMutation.mutate()}
            className="text-xs text-zinc-500 hover:text-zinc-900"
          >
            {zh ? '清空统计与日志' : 'Reset stats & log'}
          </button>
          <button
            type="button"
            disabled={saveMutation.isPending}
            onClick={() => saveMutation.mutate()}
            className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
          >
            {saveMutation.isPending ? (zh ? '保存中…' : 'Saving…') : zh ? '保存反爬防护配置' : 'Save Bot Shield Settings'}
          </button>
        </div>
      </div>

      {/* Banned IPs + Recent Events */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        <div className="rounded-[10px] border border-zinc-200 bg-white overflow-hidden lg:col-span-5">
          <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-900">
              <NoSymbolIcon className="h-4 w-4 text-amber-600" />
              {zh ? `当前封禁 IP / 网段（${data?.banned_count || 0}）` : `Active Banned IPs / CIDRs (${data?.banned_count || 0})`}
            </span>
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!manualBanInput.trim()) return;
              manualBanMutation.mutate({ target: manualBanInput, hours: manualBanHours });
            }}
            className="flex items-center gap-1.5 border-b border-zinc-100 bg-zinc-50/70 px-3 py-2 text-xs"
          >
            <input
              type="text"
              value={manualBanInput}
              onChange={(e) => setManualBanInput(e.target.value)}
              placeholder={zh ? '输入 IP 或 /24 /16 网段（如 43.172.0.0/16）' : 'IP or CIDR (e.g. 43.172.0.0/16)'}
              className="min-w-0 flex-1 rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-xs font-mono text-zinc-900 focus:outline-none focus:border-zinc-400"
            />
            <select
              value={manualBanHours}
              onChange={(e) => setManualBanHours(Number(e.target.value))}
              className="rounded-md border border-zinc-200 bg-white px-1.5 py-1 text-[11px] text-zinc-700"
            >
              <option value={24}>24h</option>
              <option value={168}>7d</option>
              <option value={720}>30d</option>
            </select>
            <button
              type="submit"
              disabled={manualBanMutation.isPending || !manualBanInput.trim()}
              className="shrink-0 rounded-md bg-rose-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
            >
              {zh ? '拉黑' : 'Ban'}
            </button>
          </form>
          {(data?.bot_clusters || []).length > 0 && (
            <div className="border-b border-zinc-100 bg-violet-50/60 px-3 py-2 text-[11px]">
              <div className="font-semibold text-violet-900 mb-1">
                {zh ? `智能跨 IP 同指纹聚类拦截（静默拦截，${data?.bot_clusters?.length}）` : `Smart Cross-IP Fingerprint Clusters (Clusters Check, ${data?.bot_clusters?.length})`}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(data?.bot_clusters || []).map((cl) => (
                  <span key={cl.key} className="inline-flex items-center gap-1 rounded border border-violet-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-violet-950">
                    {cl.key}
                    <span className="font-sans text-[10px] text-violet-600">({cl.ip_count}IP/{cl.sub16_count}/16)</span>
                    <button
                      type="button"
                      onClick={() => clearClusterMutation.mutate(cl.key)}
                      className="text-zinc-500 hover:text-rose-600 font-sans font-semibold ml-0.5"
                      title={zh ? '释放该指纹聚类' : 'Clear cluster'}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
          {(data?.pow_subnets || []).length > 0 && (
            <div className="border-b border-zinc-100 bg-amber-50/50 px-3 py-2 text-[11px]">
              <div className="font-semibold text-amber-800 mb-1">
                {zh ? `自动识别的无头农场网段（强制 PoW，${data?.pow_subnets?.length}）` : `Auto-Detected Farm Subnets (Forced PoW, ${data?.pow_subnets?.length})`}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(data?.pow_subnets || []).map((sub) => (
                  <span key={sub} className="inline-flex items-center gap-1 rounded border border-amber-200 bg-white px-1.5 py-0.5 font-mono text-[10px] text-amber-900">
                    {sub}
                    <button
                      type="button"
                      onClick={() => manualBanMutation.mutate({ target: sub, hours: 168, reason: 'farm_escalated_ban' })}
                      className="text-rose-600 hover:underline font-sans font-semibold"
                      title={zh ? '升级为 403 直接拉黑' : 'Escalate to 403 ban'}
                    >
                      {zh ? '拉黑' : 'Ban'}
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
          <div className="max-h-72 overflow-y-auto divide-y divide-zinc-100 text-xs">
            {(data?.banned_ips || []).map((b) => (
              <div key={b.ip} className="flex items-center justify-between gap-2 px-4 py-2.5">
                <div className="min-w-0">
                  <div className="font-mono font-semibold text-zinc-900">{b.ip}</div>
                  <div className="truncate text-[11px] text-zinc-400">
                    {b.reason} · {Math.max(1, Math.round(b.ttl_seconds / 60))}m left
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => unbanMutation.mutate(b.ip)}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] text-zinc-600 hover:bg-zinc-50 hover:text-rose-600"
                >
                  <TrashIcon className="h-3 w-3" />
                  {zh ? '解封' : 'Unban'}
                </button>
              </div>
            ))}
            {(data?.banned_ips || []).length === 0 && (
              <div className="px-4 py-8 text-center text-zinc-400">{zh ? '当前无封禁 IP' : 'No banned IPs'}</div>
            )}
          </div>
        </div>

        <div className="rounded-[10px] border border-zinc-200 bg-white overflow-hidden lg:col-span-7">
          <div className="border-b border-zinc-100 px-4 py-3 text-xs font-semibold text-zinc-900">
            {zh ? '最近安全拦截与验证事件（最新 50 条）' : 'Recent Shield Events (latest 50)'}
          </div>
          <div className="max-h-72 overflow-y-auto">
            <table className="min-w-full divide-y divide-zinc-100 text-[11px]">
              <thead>
                <tr>
                  <th className="px-3 py-2 text-left">{zh ? '动作' : 'Action'}</th>
                  <th className="px-3 py-2 text-left">IP</th>
                  <th className="px-3 py-2 text-left">{zh ? '路径 / 原因' : 'Path / Reason'}</th>
                  <th className="px-3 py-2 text-right">{zh ? '时间' : 'Time'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(data?.recent_events || []).map((ev, i) => {
                  const badge =
                    ev.action === 'fake_bot_403' || ev.action === 'honeypot_ban'
                      ? 'bg-rose-50 text-rose-700 border-rose-200'
                      : ev.action === 'pow_passed'
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-700 border-amber-200';
                  return (
                    <tr key={`${ev.time}-${ev.ip}-${i}`}>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${badge}`}>
                          {ev.action}
                        </span>
                      </td>
                      <td className="px-3 py-2 font-mono text-zinc-800 whitespace-nowrap">{ev.ip}</td>
                      <td className="px-3 py-2 max-w-[260px]">
                        <div className="truncate font-medium text-zinc-800" title={ev.path}>{ev.path}</div>
                        <div className="truncate text-zinc-400" title={ev.ua}>{ev.reason} · {ev.ua}</div>
                      </td>
                      <td className="px-3 py-2 text-right text-zinc-400 whitespace-nowrap tabular-nums">
                        {ev.time ? new Date(ev.time).toLocaleTimeString() : '-'}
                      </td>
                    </tr>
                  );
                })}
                {(data?.recent_events || []).length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-zinc-400">
                      {zh ? '暂无拦截或验证事件' : 'No shield events recorded yet'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
