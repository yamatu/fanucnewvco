'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  ArrowPathIcon,
  ArrowTopRightOnSquareIcon,
  CheckCircleIcon,
  ChevronDownIcon,
  DocumentMagnifyingGlassIcon,
  MagnifyingGlassCircleIcon,
  PencilSquareIcon,
  RocketLaunchIcon,
  SparklesIcon,
  TrashIcon,
  WrenchScrewdriverIcon,
  XMarkIcon,
} from '@heroicons/react/24/outline';
import { CategoryService, ProductService } from '@/services';
import type { CategoryCleanupOptions, CategoryCleanupPlan, CategoryCleanupResult } from '@/services/category.service';
import type { ProductClassificationAudit, ProductClassificationIssue, ProductTitleProposal, ProductTitleStandardizationResult } from '@/services/product.service';
import { AIAgentService } from '@/services/ai-agent.service';
import type { ProductSEOAudit, ProductSEOIssueSample } from '@/services/ai-agent.service';
import { queryKeys } from '@/lib/react-query';
import { useAdminI18n } from '@/lib/admin-i18n';
import { useAuth } from '@/hooks/useAuth';

function errorText(error: unknown, fallback: string) {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export default function CategoryAIToolsPanel() {
  const { locale } = useAdminI18n();
  const zh = locale === 'zh';
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [aiMenuOpen, setAiMenuOpen] = useState(false);
  const aiMenuRef = useRef<HTMLDivElement | null>(null);

  const [cleanupOptions, setCleanupOptions] = useState<Required<CategoryCleanupOptions>>({
    merge_duplicates: true,
    delete_empty: true,
    delete_empty_active: false,
  });
  const [cleanupPlan, setCleanupPlan] = useState<CategoryCleanupPlan | null>(null);
  const [cleanupResult, setCleanupResult] = useState<CategoryCleanupResult | null>(null);
  const [cleanupModalOpen, setCleanupModalOpen] = useState(false);
  const [previewingCleanup, setPreviewingCleanup] = useState(false);
  const [applyingCleanup, setApplyingCleanup] = useState(false);

  const [startingClassifyJob, setStartingClassifyJob] = useState(false);

  const [audit, setAudit] = useState<ProductClassificationAudit | null>(null);
  const [auditModalOpen, setAuditModalOpen] = useState(false);
  const [auditing, setAuditing] = useState(false);
  const [startingRework, setStartingRework] = useState(false);

  const [seoAudit, setSeoAudit] = useState<ProductSEOAudit | null>(null);
  const [seoAuditModalOpen, setSeoAuditModalOpen] = useState(false);
  const [seoAuditing, setSeoAuditing] = useState(false);
  const [startingSeoFix, setStartingSeoFix] = useState(false);

  const [categorySeoRunning, setCategorySeoRunning] = useState(false);
  const [categorySeoProgress, setCategorySeoProgress] = useState<{ processed: number; updated: number } | null>(null);

  const [titleModalOpen, setTitleModalOpen] = useState(false);
  const [titlePreview, setTitlePreview] = useState<ProductTitleStandardizationResult | null>(null);
  const [previewingTitles, setPreviewingTitles] = useState(false);
  const [applyingTitles, setApplyingTitles] = useState(false);
  const [titleProgress, setTitleProgress] = useState<{ updated: number; processed: number } | null>(null);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (aiMenuRef.current && !aiMenuRef.current.contains(e.target as Node)) {
        setAiMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  const invalidateCategoryData = () => {
    queryClient.invalidateQueries({ queryKey: queryKeys.categories.lists() });
    queryClient.invalidateQueries({ queryKey: queryKeys.categories.tree() });
    queryClient.invalidateQueries({ queryKey: queryKeys.products.lists() });
  };

  const previewCleanup = async () => {
    setPreviewingCleanup(true);
    setCleanupResult(null);
    try {
      const plan = await CategoryService.previewCleanup(cleanupOptions);
      setCleanupPlan(plan);
      setCleanupModalOpen(true);
      if (plan.merges.length === 0 && plan.deletions.length === 0) {
        toast.success(zh ? '没有发现重复或空分类，分类树很干净！' : 'No duplicate or empty categories found — the tree is clean!');
      }
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '分类检查失败' : 'Category scan failed'));
    } finally {
      setPreviewingCleanup(false);
    }
  };

  const applyCleanup = async () => {
    if (!cleanupPlan) return;
    const summary = zh
      ? `确认执行清理？将合并 ${cleanupPlan.merges.length} 个重复分类、删除 ${cleanupPlan.deletions.length} 个空分类。产品会被移动到保留的分类，此操作不可撤销。`
      : `Apply cleanup? ${cleanupPlan.merges.length} duplicates will be merged and ${cleanupPlan.deletions.length} empty categories deleted. Products move to the surviving category; this cannot be undone.`;
    if (!window.confirm(summary)) return;
    setApplyingCleanup(true);
    try {
      const result = await CategoryService.applyCleanup(cleanupOptions);
      setCleanupResult(result);
      setCleanupPlan(result.plan);
      invalidateCategoryData();
      toast.success(zh
        ? `清理完成：合并 ${result.merged_count} 个、删除 ${result.deleted_count} 个分类，移动 ${result.moved_products} 个产品`
        : `Cleanup done: ${result.merged_count} merged, ${result.deleted_count} deleted, ${result.moved_products} products moved`);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '分类清理失败' : 'Category cleanup failed'));
    } finally {
      setApplyingCleanup(false);
    }
  };

  const startClassificationJob = async () => {
    setAiMenuOpen(false);
    const message = zh
      ? '启动 AI 智能分类后台任务？系统会按品牌/型号规则并结合官方资料联网核验，为产品匹配或创建规范的「品牌 > 类型」分类，无法核验的产品保留原分类并标记待审核。'
      : 'Start the AI classification background job? Products are verified against brand/model rules plus official web sources and moved into canonical "Brand > Type" categories; uncertain results retain their original category for review.';
    if (!window.confirm(message)) return;
    setStartingClassifyJob(true);
    try {
      const job = await AIAgentService.startCategoryOptimizationJob({
        limit: 0,
        status: 'all',
        include_inactive: true,
        use_web_search: true,
        create_missing_categories: true,
        activate_resolved: true,
        use_llm_fallback: true,
      });
      toast.success(zh
        ? `智能分类任务已启动（${job.total.toLocaleString()} 个产品），可到 AI SEO 页面查看进度`
        : `Classification job started for ${job.total.toLocaleString()} products — track it on the AI SEO page`);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '无法启动智能分类任务' : 'Could not start the classification job'));
    } finally {
      setStartingClassifyJob(false);
    }
  };

  const runAudit = async () => {
    setAiMenuOpen(false);
    setAuditing(true);
    try {
      const result = await ProductService.auditClassification();
      setAudit(result);
      setAuditModalOpen(true);
      if (result.product_ids.length === 0) {
        toast.success(zh ? '没有发现分类或描述需要返工的产品！' : 'No product classifications or descriptions need rework!');
      }
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '返工检测失败' : 'Rework audit failed'));
    } finally {
      setAuditing(false);
    }
  };

  const startReworkJob = async () => {
    setAiMenuOpen(false);
    const message = zh
      ? '启动综合返工任务？将对全部未占用的产品先重新核验分类，再检测产品描述；缺失、单薄、型号/品牌不一致或重复的描述会由 AI 重写。无法核验时保留原数据并标记待审核。'
      : 'Start the combined rework job? Available products will be reclassified first, then weak, missing, repetitive, or inconsistent descriptions will be rewritten by AI.';
    if (!window.confirm(message)) return;
    setStartingRework(true);
    try {
      const job = await AIAgentService.startCategoryOptimizationJob({
        rework_only: true,
        limit: 0,
        status: 'all',
        include_inactive: true,
        use_web_search: true,
        create_missing_categories: true,
        activate_resolved: true,
        use_llm_fallback: true,
        repair_content: true,
      });
      setAuditModalOpen(false);
      toast.success(zh
        ? `返工任务已启动（${job.total.toLocaleString()} 个产品），可到 AI SEO 页面查看进度`
        : `Rework job started for ${job.total.toLocaleString()} products — track it on the AI SEO page`);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '无法启动返工任务' : 'Could not start the rework job'));
    } finally {
      setStartingRework(false);
    }
  };

  const previewTitles = async () => {
    setPreviewingTitles(true);
    setTitleProgress(null);
    try {
      const result = await ProductService.standardizeTitles({ limit: 100, include_inactive: true });
      setTitlePreview(result);
      setTitleModalOpen(true);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '标题预览失败' : 'Title preview failed'));
    } finally {
      setPreviewingTitles(false);
    }
  };

  const applyTitles = async () => {
    const message = zh
      ? '将所有可核验产品的标题统一为「品牌 型号 类型」格式？只有品牌和类型都验证通过的产品才会被重命名，URL 不受影响。'
      : 'Rename all verifiable products to the "Brand Model Type" format? Only products with a verified brand and type are renamed; URLs are unchanged.';
    if (!window.confirm(message)) return;
    setApplyingTitles(true);
    setTitleProgress({ updated: 0, processed: 0 });
    try {
      let afterId = 0;
      let updated = 0;
      let processed = 0;
      for (let batch = 0; batch < 200; batch++) {
        const result = await ProductService.standardizeTitles({
          limit: 500,
          include_inactive: true,
          after_id: afterId,
          apply: true,
        });
        updated += result.updated;
        processed += result.processed;
        setTitleProgress({ updated, processed });
        if (!result.has_more || !result.next_after_id || result.next_after_id <= afterId) break;
        afterId = result.next_after_id;
      }
      invalidateCategoryData();
      toast.success(zh
        ? `标题规范化完成：检查 ${processed.toLocaleString()} 个产品，重命名 ${updated.toLocaleString()} 个`
        : `Title standardization done: ${processed.toLocaleString()} checked, ${updated.toLocaleString()} renamed`);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '标题规范化失败' : 'Title standardization failed'));
    } finally {
      setApplyingTitles(false);
    }
  };

  const runSeoAudit = async () => {
    setAiMenuOpen(false);
    setSeoAuditing(true);
    try {
      const result = await AIAgentService.auditSEO();
      setSeoAudit(result);
      setSeoAuditModalOpen(true);
      if (result.product_ids.length === 0) {
        toast.success(zh ? '所有上架产品的 SEO 都是健康的！' : 'Every active product has healthy SEO!');
      }
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? 'SEO 体检失败' : 'SEO audit failed'));
    } finally {
      setSeoAuditing(false);
    }
  };

  const startSeoAutoFix = async () => {
    if (!seoAudit || seoAudit.product_ids.length === 0) return;
    const message = zh
      ? `一键修复 ${seoAudit.product_ids.length.toLocaleString()} 个产品的 SEO？AI 会按已验证的品牌、型号和当前分类重写 SEO 标题和描述。`
      : `Fix SEO for ${seoAudit.product_ids.length.toLocaleString()} products?`;
    if (!window.confirm(message)) return;
    setStartingSeoFix(true);
    try {
      const result = await AIAgentService.startSEOAutoFix(['seo']);
      setSeoAuditModalOpen(false);
      toast.success(zh
        ? `一键 SEO 修复任务已启动（${result.job.total.toLocaleString()} 个产品），可到 AI SEO 页面查看进度`
        : `One-click SEO fix started for ${result.job.total.toLocaleString()} products`);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '无法启动 SEO 修复任务' : 'Could not start the SEO fix job'));
    } finally {
      setStartingSeoFix(false);
    }
  };

  const runCategorySeo = async () => {
    const message = zh
      ? '为所有描述缺失或过于简单的分类生成 SEO 描述？AI 会按「品牌 + 类型 + 示例型号」生成 2-3 句介绍文案，已有完整描述的分类自动跳过。'
      : 'Generate SEO descriptions for categories with missing or thin descriptions? Complete descriptions are skipped.';
    if (!window.confirm(message)) return;
    setCategorySeoRunning(true);
    setCategorySeoProgress({ processed: 0, updated: 0 });
    try {
      let afterId = 0;
      let processed = 0;
      let updated = 0;
      for (let batch = 0; batch < 300; batch++) {
        const result = await AIAgentService.optimizeCategorySEO({ limit: 8, after_id: afterId });
        processed += result.processed;
        updated += result.updated;
        setCategorySeoProgress({ processed, updated });
        if (!result.has_more || !result.next_after_id || result.next_after_id <= afterId) break;
        afterId = result.next_after_id;
      }
      invalidateCategoryData();
      toast.success(zh
        ? `分类 SEO 完成：检查 ${processed} 个分类，更新 ${updated} 个描述`
        : `Category SEO done: ${processed} categories checked, ${updated} descriptions updated`);
    } catch (error: unknown) {
      toast.error(errorText(error, zh ? '分类 SEO 生成失败' : 'Category SEO generation failed'));
    } finally {
      setCategorySeoRunning(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200/80 bg-white shadow-sm">
      <div className="flex flex-col gap-3 px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
            <SparklesIcon className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-slate-900">
                {zh ? '分类维护与 AI 工具栏' : 'Taxonomy & AI Maintenance'}
              </h2>
              {!isAdmin && (
                <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-700 border border-amber-200">
                  {zh ? '需管理员权限' : 'Admin only'}
                </span>
              )}
            </div>
            <p className="truncate text-xs text-slate-500">
              {zh
                ? '合并重复分类、清理空节点、补全分类 SEO 描述，或按需调用后台 AI 归类与体检'
                : 'Merge duplicates, prune empty nodes, generate category SEO copy, or launch background AI jobs'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isAdmin || previewingCleanup || applyingCleanup}
            onClick={() => {
              setCleanupModalOpen(true);
              if (!cleanupPlan) void previewCleanup();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            {previewingCleanup ? (
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin text-slate-500" />
            ) : (
              <TrashIcon className="h-3.5 w-3.5 text-rose-500" />
            )}
            {zh ? '清理重复 / 空分类' : 'Clean Duplicates / Empty'}
          </button>

          <button
            type="button"
            disabled={!isAdmin || categorySeoRunning}
            onClick={() => void runCategorySeo()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            {categorySeoRunning ? (
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin text-teal-600" />
            ) : (
              <SparklesIcon className="h-3.5 w-3.5 text-teal-600" />
            )}
            {categorySeoRunning && categorySeoProgress
              ? (zh ? `SEO 生成中 ${categorySeoProgress.updated}/${categorySeoProgress.processed}` : `SEO ${categorySeoProgress.updated}/${categorySeoProgress.processed}`)
              : (zh ? '补全分类 SEO 文案' : 'Generate Category SEO')}
          </button>

          <button
            type="button"
            disabled={!isAdmin || previewingTitles || applyingTitles}
            onClick={() => void previewTitles()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50"
          >
            {previewingTitles || applyingTitles ? (
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin text-blue-600" />
            ) : (
              <PencilSquareIcon className="h-3.5 w-3.5 text-blue-600" />
            )}
            {applyingTitles && titleProgress
              ? (zh ? `标题规范中 ${titleProgress.updated}/${titleProgress.processed}` : `Renaming ${titleProgress.updated}/${titleProgress.processed}`)
              : (zh ? '统一产品标题' : 'Standardize Titles')}
          </button>

          <div ref={aiMenuRef} className="relative">
            <button
              type="button"
              disabled={!isAdmin}
              onClick={() => setAiMenuOpen((prev) => !prev)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <RocketLaunchIcon className="h-3.5 w-3.5" />
              {zh ? 'AI 智能工具' : 'AI Tools'}
              <ChevronDownIcon className={`h-3.5 w-3.5 transition-transform ${aiMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {aiMenuOpen && (
              <div className="absolute right-0 z-40 mt-1.5 w-72 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl">
                <button
                  type="button"
                  disabled={startingClassifyJob}
                  onClick={() => void startClassificationJob()}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50"
                >
                  <SparklesIcon className="mt-0.5 h-4 w-4 shrink-0 text-violet-600" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">
                      {zh ? 'AI 智能分类全量产品' : 'AI Classify All Products'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {zh ? '规则 + 联网核验，归入「品牌 > 类型」' : 'Rules + web verification into Brand > Type'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={startingRework}
                  onClick={() => void startReworkJob()}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50"
                >
                  <WrenchScrewdriverIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">
                      {zh ? '全量 AI 返工检测与重写' : 'Full AI Rework & Rewrite'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {zh ? '重核分类并重写单薄/不一致描述' : 'Re-verify category & rewrite thin copy'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={auditing}
                  onClick={() => void runAudit()}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50"
                >
                  <DocumentMagnifyingGlassIcon className="mt-0.5 h-4 w-4 shrink-0 text-slate-600" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">
                      {zh ? '仅规则预检（不调用 AI）' : 'Rule-Only Audit (No AI)'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {zh ? '快速扫描分类/描述异常样本并预览' : 'Fast local scan for classification issues'}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  disabled={seoAuditing}
                  onClick={() => void runSeoAudit()}
                  className="flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-slate-50 disabled:opacity-50"
                >
                  <MagnifyingGlassCircleIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                  <div>
                    <div className="text-xs font-medium text-slate-900">
                      {zh ? '一键 SEO 体检与修复' : 'SEO Health Audit & Fix'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {zh ? '排查缺失/陈旧/错品牌 SEO 标题' : 'Find missing, stale, or mismatched SEO'}
                    </div>
                  </div>
                </button>

                <div className="my-1 border-t border-slate-100" />

                <Link
                  href="/admin/ai-seo"
                  onClick={() => setAiMenuOpen(false)}
                  className="flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium text-blue-600 hover:bg-blue-50"
                >
                  <span>{zh ? '查看后台 AI 任务进度' : 'View Background AI Jobs'}</span>
                  <ArrowTopRightOnSquareIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Inline live status strip when running long tasks */}
      {(categorySeoRunning || applyingTitles) && (
        <div className="flex flex-wrap items-center gap-4 border-t border-slate-100 bg-slate-50/70 px-4 py-2 text-xs text-slate-600">
          {categorySeoRunning && categorySeoProgress && (
            <span className="inline-flex items-center gap-1.5 text-teal-700 font-medium">
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
              {zh
                ? `分类 SEO 生成中：已检查 ${categorySeoProgress.processed} 个，已更新 ${categorySeoProgress.updated} 个`
                : `Generating category SEO: ${categorySeoProgress.processed} checked, ${categorySeoProgress.updated} updated`}
            </span>
          )}
          {applyingTitles && titleProgress && (
            <span className="inline-flex items-center gap-1.5 text-blue-700 font-medium">
              <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />
              {zh
                ? `标题规范化中：已检查 ${titleProgress.processed.toLocaleString()} 个，已重命名 ${titleProgress.updated.toLocaleString()} 个`
                : `Standardizing titles: ${titleProgress.processed.toLocaleString()} checked, ${titleProgress.updated.toLocaleString()} renamed`}
            </span>
          )}
        </div>
      )}

      {/* Cleanup Preview / Apply Modal */}
      {cleanupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {zh ? '清理重复与空分类' : 'Clean Up Duplicate & Empty Categories'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {cleanupPlan
                    ? (zh
                        ? `共扫描 ${cleanupPlan.total_categories.toLocaleString()} 个分类 · 待合并 ${cleanupPlan.merges.length} 个 · 待删除 ${cleanupPlan.deletions.length} 个`
                        : `Scanned ${cleanupPlan.total_categories.toLocaleString()} categories · ${cleanupPlan.merges.length} merges · ${cleanupPlan.deletions.length} deletions`)
                    : (zh ? '选择清理规则后点击重新扫描' : 'Choose cleanup options and scan')}
                </p>
              </div>
              <button type="button" onClick={() => setCleanupModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cleanupOptions.merge_duplicates}
                    onChange={(e) => setCleanupOptions((c) => ({ ...c, merge_duplicates: e.target.checked }))}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  {zh ? '合并同级重复分类' : 'Merge duplicate siblings'}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cleanupOptions.delete_empty}
                    onChange={(e) => setCleanupOptions((c) => ({ ...c, delete_empty: e.target.checked }))}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-500"
                  />
                  {zh ? '删除隐藏的空分类' : 'Delete hidden empty categories'}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cleanupOptions.delete_empty_active}
                    disabled={!cleanupOptions.delete_empty}
                    onChange={(e) => setCleanupOptions((c) => ({ ...c, delete_empty_active: e.target.checked }))}
                    className="rounded border-slate-300 text-slate-900 focus:ring-slate-500 disabled:opacity-40"
                  />
                  {zh ? '同时删除前台可见的空分类' : 'Also delete active empty categories'}
                </label>
                <button
                  type="button"
                  disabled={previewingCleanup}
                  onClick={() => void previewCleanup()}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                >
                  {previewingCleanup && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                  {zh ? '重新扫描' : 'Rescan'}
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {cleanupResult && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800">
                  <CheckCircleIcon className="h-4 w-4 shrink-0" />
                  {zh
                    ? `已完成清理：合并 ${cleanupResult.merged_count} 个，删除 ${cleanupResult.deleted_count} 个，移动 ${cleanupResult.moved_products} 个产品。`
                    : `Done: ${cleanupResult.merged_count} merged, ${cleanupResult.deleted_count} deleted, ${cleanupResult.moved_products} products moved.`}
                </div>
              )}

              {previewingCleanup ? (
                <div className="py-10 text-center text-sm text-slate-500">
                  <ArrowPathIcon className="mx-auto mb-2 h-6 w-6 animate-spin text-slate-400" />
                  {zh ? '正在扫描分类树…' : 'Scanning taxonomy…'}
                </div>
              ) : cleanupPlan && cleanupPlan.merges.length === 0 && cleanupPlan.deletions.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-6 text-center text-sm text-emerald-800">
                  {zh ? '没有发现重复分类或符合条件的空分类，分类结构非常干净。' : 'No duplicates or empty categories found.'}
                </div>
              ) : cleanupPlan ? (
                <>
                  {cleanupPlan.merges.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {zh ? `将合并的重复分类 (${cleanupPlan.merges.length})` : `Duplicate Merges (${cleanupPlan.merges.length})`}
                      </h4>
                      <div className="max-h-56 overflow-auto rounded-lg border border-slate-200">
                        <table className="min-w-full divide-y divide-slate-200 text-xs">
                          <thead className="bg-slate-50 text-left text-slate-500">
                            <tr>
                              <th className="px-3 py-2">{zh ? '移除分类' : 'Remove'}</th>
                              <th className="px-3 py-2">{zh ? '合并入' : 'Merge Into'}</th>
                              <th className="px-3 py-2 text-right">{zh ? '迁移产品' : 'Products'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {cleanupPlan.merges.map((m) => (
                              <tr key={`${m.source_id}-${m.target_id}`}>
                                <td className="px-3 py-2 text-rose-700">{m.source_path || m.source_name}</td>
                                <td className="px-3 py-2 font-medium text-emerald-700">{m.target_path || m.target_name}</td>
                                <td className="px-3 py-2 text-right tabular-nums text-slate-600">{m.product_count}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {cleanupPlan.deletions.length > 0 && (
                    <div>
                      <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        {zh ? `将删除的空分类 (${cleanupPlan.deletions.length})` : `Empty Deletions (${cleanupPlan.deletions.length})`}
                      </h4>
                      <div className="max-h-56 overflow-auto rounded-lg border border-slate-200">
                        <table className="min-w-full divide-y divide-slate-200 text-xs">
                          <thead className="bg-slate-50 text-left text-slate-500">
                            <tr>
                              <th className="px-3 py-2">{zh ? '分类路径' : 'Path'}</th>
                              <th className="px-3 py-2">{zh ? '状态' : 'Status'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {cleanupPlan.deletions.slice(0, 200).map((d) => (
                              <tr key={d.id}>
                                <td className="px-3 py-1.5 text-slate-800">{d.path || d.name}</td>
                                <td className="px-3 py-1.5 text-slate-500">{d.is_active ? (zh ? '前台可见' : 'Active') : (zh ? '已隐藏' : 'Hidden')}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {cleanupPlan.deletions.length > 200 && (
                          <div className="bg-slate-50 px-3 py-1.5 text-[11px] text-slate-500">
                            {zh ? `仅展示前 200 项，共 ${cleanupPlan.deletions.length} 项` : `Showing first 200 of ${cleanupPlan.deletions.length}`}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setCleanupModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {zh ? '关闭' : 'Close'}
              </button>
              <button
                type="button"
                disabled={
                  !isAdmin ||
                  applyingCleanup ||
                  !cleanupPlan ||
                  (cleanupPlan.merges.length === 0 && cleanupPlan.deletions.length === 0)
                }
                onClick={() => void applyCleanup()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {applyingCleanup && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                {zh ? '确认执行清理' : 'Apply Cleanup'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Title Standardization Modal */}
      {titleModalOpen && titlePreview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {zh ? '统一产品标题预览（品牌 型号 类型）' : 'Title Standardization Preview (Brand Model Type)'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {zh
                    ? `首批扫描 ${titlePreview.processed} 个产品，可规范 ${titlePreview.proposals.length} 个（URL 保持不变）`
                    : `First ${titlePreview.processed} scanned · ${titlePreview.proposals.length} proposed renames (URLs unchanged)`}
                </p>
              </div>
              <button type="button" onClick={() => setTitleModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {titlePreview.proposals.length === 0 ? (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-6 text-center text-sm text-emerald-800">
                  {zh ? '抽样产品标题均已规范。' : 'Sampled titles are already standardized.'}
                </div>
              ) : (
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">{zh ? '原标题' : 'Current Title'}</th>
                        <th className="px-3 py-2">{zh ? '新标题' : 'Proposed Title'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {titlePreview.proposals.slice(0, 80).map((p: ProductTitleProposal) => (
                        <tr key={p.product_id}>
                          <td className="px-3 py-2 font-mono text-slate-600">{p.sku}</td>
                          <td className="px-3 py-2 text-slate-500">{p.old_name}</td>
                          <td className="px-3 py-2 font-medium text-emerald-700">{p.new_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setTitleModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {zh ? '关闭' : 'Close'}
              </button>
              <button
                type="button"
                disabled={!isAdmin || applyingTitles}
                onClick={() => {
                  setTitleModalOpen(false);
                  void applyTitles();
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {applyingTitles && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                {zh ? '全量应用规范标题' : 'Apply to All Verifiable Products'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Rule Audit Modal */}
      {auditModalOpen && audit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {zh ? '规则预检结果' : 'Classification Rule Audit'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {zh
                    ? `共扫描 ${audit.total_scanned.toLocaleString()} 个产品，发现 ${audit.product_ids.length.toLocaleString()} 个待返工项`
                    : `Scanned ${audit.total_scanned.toLocaleString()} · ${audit.product_ids.length.toLocaleString()} flagged`}
                </p>
              </div>
              <button type="button" onClick={() => setAuditModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {Object.keys(audit.issue_counts || {}).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(audit.issue_counts).map(([k, v]) => (
                    <span key={k} className="rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs text-amber-800">
                      {k}: <strong>{Number(v).toLocaleString()}</strong>
                    </span>
                  ))}
                </div>
              )}

              {audit.samples && audit.samples.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">{zh ? '当前分类' : 'Category'}</th>
                        <th className="px-3 py-2">{zh ? '问题原因' : 'Issues'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {audit.samples.slice(0, 60).map((item: ProductClassificationIssue) => (
                        <tr key={item.product_id}>
                          <td className="px-3 py-2 font-mono text-slate-700">{item.sku}</td>
                          <td className="px-3 py-2 text-slate-600">{item.category_path || '-'}</td>
                          <td className="px-3 py-2 text-amber-700">{(item.reasons || []).join('; ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setAuditModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {zh ? '关闭' : 'Close'}
              </button>
              <button
                type="button"
                disabled={!isAdmin || startingRework || audit.product_ids.length === 0}
                onClick={() => void startReworkJob()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-amber-700 disabled:opacity-50"
              >
                {startingRework && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                {zh ? '启动 AI 返工修复' : 'Start AI Rework'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SEO Audit Modal */}
      {seoAuditModalOpen && seoAudit && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  {zh ? 'SEO 体检报告' : 'SEO Health Audit'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {zh
                    ? `共扫描 ${seoAudit.total_scanned.toLocaleString()} 个在售产品，发现 ${seoAudit.product_ids.length.toLocaleString()} 个需要修复`
                    : `Scanned ${seoAudit.total_scanned.toLocaleString()} active · ${seoAudit.product_ids.length.toLocaleString()} need SEO fixes`}
                </p>
              </div>
              <button type="button" onClick={() => setSeoAuditModalOpen(false)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                <XMarkIcon className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
              {Object.keys(seoAudit.issue_counts || {}).length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {Object.entries(seoAudit.issue_counts).map(([k, v]) => (
                    <span key={k} className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800">
                      {k}: <strong>{Number(v).toLocaleString()}</strong>
                    </span>
                  ))}
                </div>
              )}

              {seoAudit.samples && seoAudit.samples.length > 0 && (
                <div className="overflow-hidden rounded-lg border border-slate-200">
                  <table className="min-w-full divide-y divide-slate-200 text-xs">
                    <thead className="bg-slate-50 text-left text-slate-500">
                      <tr>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">{zh ? '当前名称' : 'Name'}</th>
                        <th className="px-3 py-2">{zh ? '问题' : 'Issues'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {seoAudit.samples.slice(0, 60).map((s: ProductSEOIssueSample) => (
                        <tr key={s.product_id}>
                          <td className="px-3 py-2 font-mono text-slate-700">{s.sku}</td>
                          <td className="px-3 py-2 text-slate-600">{s.name}</td>
                          <td className="px-3 py-2 text-rose-700">{(s.reasons || []).join('; ')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3">
              <button
                type="button"
                onClick={() => setSeoAuditModalOpen(false)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                {zh ? '关闭' : 'Close'}
              </button>
              <button
                type="button"
                disabled={!isAdmin || startingSeoFix || seoAudit.product_ids.length === 0}
                onClick={() => void startSeoAutoFix()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {startingSeoFix && <ArrowPathIcon className="h-3.5 w-3.5 animate-spin" />}
                {zh ? '一键启动 SEO 修复' : 'Start One-Click SEO Fix'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
