"use client";

import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'react-hot-toast';
import {
  PaperAirplaneIcon,
  UserGroupIcon,
  ClockIcon,
  NoSymbolIcon,
  ShieldCheckIcon,
  DevicePhoneMobileIcon,
  ComputerDesktopIcon,
  ArrowPathIcon,
  CheckCircleIcon,
  ExclamationCircleIcon,
  SparklesIcon,
  TrashIcon,
  MagnifyingGlassIcon,
} from '@heroicons/react/24/outline';
import { EmailService } from '@/services/email.service';
import { useAdminI18n } from '@/lib/admin-i18n';
import {
  MARKETING_PRESETS,
  buildEnterpriseMarketingEmail,
  type MarketingPresetId,
} from '@/lib/email-templates';

type SubTab = 'compose' | 'campaigns' | 'unsubscribes' | 'deliverability';
type SegmentKey = 'all_contacts' | 'customers' | 'paid_buyers' | 'inquiry_leads' | 'custom';

interface StudioProps {
  canSendMarketing: boolean;
  settings: any;
}

const SEGMENTS: Array<{
  key: SegmentKey;
  labelZh: string;
  labelEn: string;
  descZh: string;
  descEn: string;
}> = [
  {
    key: 'all_contacts',
    labelZh: '全部去重客户',
    labelEn: 'All Contacts',
    descZh: '注册用户 + 订单买家 + 询盘线索自动去重',
    descEn: 'Deduplicated union of customers, buyers & inquiry leads',
  },
  {
    key: 'customers',
    labelZh: '注册会员',
    labelEn: 'Registered Customers',
    descZh: '仅官网注册激活的客户账号',
    descEn: 'Active registered storefront accounts only',
  },
  {
    key: 'paid_buyers',
    labelZh: '已成交买家',
    labelEn: 'Paid Buyers',
    descZh: '历史已支付订单的精准老客户',
    descEn: 'Customers with completed paid orders',
  },
  {
    key: 'inquiry_leads',
    labelZh: '询盘潜客',
    labelEn: 'Inquiry Leads',
    descZh: '通过联系表单提交询盘的潜在买家',
    descEn: 'Leads captured from contact / quote inquiries',
  },
  {
    key: 'custom',
    labelZh: '指定 / 自选客户',
    labelEn: 'Custom / Selected',
    descZh: '勾选指定客户或粘贴目标邮箱列表',
    descEn: 'Hand-pick contacts or paste specific email addresses',
  },
];

export default function EmailMarketingStudio({ canSendMarketing, settings }: StudioProps) {
  const { locale } = useAdminI18n();
  const zh = locale === 'zh';
  const qc = useQueryClient();

  const [subTab, setSubTab] = useState<SubTab>('compose');

  // Audience state
  const [segment, setSegment] = useState<SegmentKey>('all_contacts');
  const [customEmailsText, setCustomEmailsText] = useState('');
  const [pickedEmails, setPickedEmails] = useState<string[]>([]);
  const [contactSearch, setContactSearch] = useState('');

  // Composer state
  const firstPreset = MARKETING_PRESETS[0];
  const [presetId, setPresetId] = useState<MarketingPresetId>(firstPreset.id);
  const [editorMode, setEditorMode] = useState<'visual' | 'html'>('visual');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [campaignName, setCampaignName] = useState(firstPreset.nameEn);
  const [subject, setSubject] = useState(firstPreset.subject);
  const [preheader, setPreheader] = useState(firstPreset.preheader);
  const [utmCampaign, setUtmCampaign] = useState(firstPreset.utmCampaign);
  const [headline, setHeadline] = useState(firstPreset.headline);
  const [greeting, setGreeting] = useState(firstPreset.greeting);
  const [intro, setIntro] = useState(firstPreset.intro);
  const [bulletsText, setBulletsText] = useState(firstPreset.bullets.join('\n'));
  const [highlightTitle, setHighlightTitle] = useState(firstPreset.highlightTitle || '');
  const [highlightBody, setHighlightBody] = useState(firstPreset.highlightBody || '');
  const [ctaLabel, setCtaLabel] = useState(firstPreset.ctaLabel);
  const [ctaUrl, setCtaUrl] = useState(firstPreset.ctaUrl);
  const [secondaryLabel, setSecondaryLabel] = useState(firstPreset.secondaryLabel || '');
  const [secondaryUrl, setSecondaryUrl] = useState(firstPreset.secondaryUrl || '');
  const [customHtml, setCustomHtml] = useState('');
  const [customText, setCustomText] = useState('');
  const [testTo, setTestTo] = useState('');
  const [sendLimit, setSendLimit] = useState(0);

  // Campaign details drawer/expand
  const [selectedCampaignId, setSelectedCampaignId] = useState<number | null>(null);
  const [manualUnsubEmail, setManualUnsubEmail] = useState('');

  // Auto-generate clean HTML & text in visual mode
  const built = useMemo(() => {
    return buildEnterpriseMarketingEmail({
      subject: subject || 'Vcocnc Spare Parts Update',
      preheader,
      headline,
      greeting,
      intro,
      bullets: bulletsText.split('\n').map((l) => l.trim()).filter(Boolean),
      highlightTitle,
      highlightBody,
      ctaLabel,
      ctaUrl,
      secondaryLabel,
      secondaryUrl,
    });
  }, [subject, preheader, headline, greeting, intro, bulletsText, highlightTitle, highlightBody, ctaLabel, ctaUrl, secondaryLabel, secondaryUrl]);

  const effectiveHtml = editorMode === 'visual' ? built.html : customHtml;
  const effectiveText = editorMode === 'visual' ? built.text : customText;

  // Render preview HTML with sample recipient values
  const previewHtml = useMemo(() => {
    return effectiveHtml
      .replaceAll('{{full_name}}', 'Alex Müller')
      .replaceAll('{{name}}', 'Alex Müller')
      .replaceAll('{{company}}', 'Precision CNC GmbH')
      .replaceAll('{{email}}', 'alex@precision-cnc.de')
      .replaceAll('{{site_url}}', 'https://www.vcocncspare.com')
      .replaceAll('{{unsubscribe_url}}', 'https://www.vcocncspare.com/unsubscribe?status=ok');
  }, [effectiveHtml]);

  const applyPreset = (id: MarketingPresetId) => {
    const p = MARKETING_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setPresetId(id);
    setCampaignName(zh ? p.nameZh : p.nameEn);
    setSubject(p.subject);
    setPreheader(p.preheader);
    setUtmCampaign(p.utmCampaign);
    setHeadline(p.headline);
    setGreeting(p.greeting);
    setIntro(p.intro);
    setBulletsText(p.bullets.join('\n'));
    setHighlightTitle(p.highlightTitle || '');
    setHighlightBody(p.highlightBody || '');
    setCtaLabel(p.ctaLabel);
    setCtaUrl(p.ctaUrl);
    setSecondaryLabel(p.secondaryLabel || '');
    setSecondaryUrl(p.secondaryUrl || '');
    setEditorMode('visual');
  };

  const combinedCustomEmails = useMemo(() => {
    const list = [...pickedEmails];
    if (customEmailsText.trim()) list.push(customEmailsText);
    return list;
  }, [pickedEmails, customEmailsText]);

  // Live audience preview query
  const audienceQuery = useQuery({
    queryKey: ['email', 'marketing', 'audience', segment, combinedCustomEmails.join('|')],
    queryFn: () =>
      EmailService.audiencePreview({
        segment,
        custom_emails: segment === 'custom' ? combinedCustomEmails : undefined,
      }),
    staleTime: 15_000,
  });

  // Searchable contacts directory (loaded when custom segment is active)
  const contactsQuery = useQuery({
    queryKey: ['email', 'marketing', 'contacts', contactSearch],
    queryFn: () => EmailService.marketingContacts({ segment: 'all_contacts', search: contactSearch }),
    enabled: segment === 'custom',
    staleTime: 30_000,
  });

  // Campaigns history (auto-polls every 3s while any campaign is active)
  const campaignsQuery = useQuery({
    queryKey: ['email', 'marketing', 'campaigns'],
    queryFn: () => EmailService.listCampaigns(30),
    refetchInterval: (query) => {
      const rows = (query.state.data as any[]) || [];
      const hasActive = rows.some((c) => c.status === 'queued' || c.status === 'sending');
      return hasActive ? 3000 : false;
    },
    staleTime: 10_000,
  });

  const campaignDetailQuery = useQuery({
    queryKey: ['email', 'marketing', 'campaign-detail', selectedCampaignId],
    queryFn: () => EmailService.getCampaign(selectedCampaignId!),
    enabled: selectedCampaignId !== null,
    refetchInterval: (query) => {
      const st = (query.state.data as any)?.campaign?.status;
      return st === 'queued' || st === 'sending' ? 3000 : false;
    },
  });

  const unsubscribesQuery = useQuery({
    queryKey: ['email', 'marketing', 'unsubscribes'],
    queryFn: () => EmailService.listUnsubscribes(),
    enabled: subTab === 'unsubscribes',
    staleTime: 20_000,
  });

  // Send test email mutation
  const testSendMutation = useMutation({
    mutationFn: () =>
      EmailService.createCampaign({
        subject,
        preheader,
        segment,
        utm_campaign: utmCampaign,
        html: effectiveHtml,
        text: effectiveText,
        test_to: testTo.trim(),
      }),
    onSuccess: (res) => {
      toast.success(res.message || (zh ? '测试邮件已发送' : 'Test email sent'));
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '测试发送失败' : 'Test send failed')),
  });

  // Launch campaign mutation
  const launchMutation = useMutation({
    mutationFn: () =>
      EmailService.createCampaign({
        name: campaignName.trim() || subject.trim(),
        subject: subject.trim(),
        preheader: preheader.trim(),
        segment,
        custom_emails: segment === 'custom' ? combinedCustomEmails : undefined,
        utm_campaign: utmCampaign.trim(),
        html: effectiveHtml,
        text: effectiveText,
        limit: sendLimit > 0 ? sendLimit : undefined,
      }),
    onSuccess: (res) => {
      toast.success(res.message || (zh ? '营销活动已进入后台队列发送' : 'Campaign queued for delivery'));
      qc.invalidateQueries({ queryKey: ['email', 'marketing', 'campaigns'] });
      if (res.data?.id) setSelectedCampaignId(res.data.id);
      setSubTab('campaigns');
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '发起群发失败' : 'Failed to launch campaign')),
  });

  const retryMutation = useMutation({
    mutationFn: (id: number) => EmailService.retryCampaignFailed(id),
    onSuccess: (res) => {
      toast.success(zh ? `已重新排队发送 ${res.retrying} 封失败邮件` : `Retrying ${res.retrying} failed emails`);
      qc.invalidateQueries({ queryKey: ['email', 'marketing', 'campaigns'] });
      if (selectedCampaignId) {
        qc.invalidateQueries({ queryKey: ['email', 'marketing', 'campaign-detail', selectedCampaignId] });
      }
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '重试失败' : 'Retry failed')),
  });

  const addUnsubMutation = useMutation({
    mutationFn: () => EmailService.addUnsubscribe({ email: manualUnsubEmail.trim(), reason: 'admin_manual' }),
    onSuccess: () => {
      toast.success(zh ? '已加入退订黑名单' : 'Added to suppression list');
      setManualUnsubEmail('');
      qc.invalidateQueries({ queryKey: ['email', 'marketing', 'unsubscribes'] });
      qc.invalidateQueries({ queryKey: ['email', 'marketing', 'audience'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '添加失败' : 'Failed to add')),
  });

  const removeUnsubMutation = useMutation({
    mutationFn: (id: number) => EmailService.removeUnsubscribe(id),
    onSuccess: () => {
      toast.success(zh ? '已移出退订名单' : 'Removed from suppression list');
      qc.invalidateQueries({ queryKey: ['email', 'marketing', 'unsubscribes'] });
      qc.invalidateQueries({ queryKey: ['email', 'marketing', 'audience'] });
    },
    onError: (e: any) => toast.error(e?.message || (zh ? '移除失败' : 'Failed to remove')),
  });

  const togglePicked = (email: string) => {
    setPickedEmails((prev) => (prev.includes(email) ? prev.filter((x) => x !== email) : [...prev, email]));
  };

  const handleLaunchClick = () => {
    const count = sendLimit > 0 ? Math.min(sendLimit, audienceQuery.data?.sendable || 0) : audienceQuery.data?.sendable || 0;
    if (!subject.trim()) {
      toast.error(zh ? '请填写邮件主题' : 'Please enter a subject line');
      return;
    }
    if (count <= 0) {
      toast.error(zh ? '当前分群暂无可发送收件人' : 'No sendable recipients in the selected audience');
      return;
    }
    const ok = window.confirm(
      zh
        ? `确认向 ${count} 位客户发送营销邮件《${subject.trim()}》？\n\n系统将自动携带 RFC 8058 一键退订头、跳过已退订客户，并以 2 封/秒平稳后台推送。`
        : `Launch campaign "${subject.trim()}" to ${count} recipients?\n\nUnsubscribed contacts are automatically skipped, and delivery is paced safely in the background.`
    );
    if (ok) launchMutation.mutate();
  };

  // Sync visual HTML into custom HTML when switching to HTML mode
  const switchEditorMode = (mode: 'visual' | 'html') => {
    if (mode === 'html' && editorMode === 'visual') {
      setCustomHtml(built.html);
      setCustomText(built.text);
    }
    setEditorMode(mode);
  };

  const sendableCount = audienceQuery.data?.sendable ?? 0;
  const skippedCount = audienceQuery.data?.unsubscribed_skipped ?? 0;

  return (
    <div className="space-y-5">
      {/* Studio Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[10px] border border-zinc-200 bg-white px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'compose', icon: SparklesIcon, zh: '创建营销活动', en: 'Campaign Composer' },
              { id: 'campaigns', icon: ClockIcon, zh: '群发记录与追踪', en: 'Campaign History' },
              { id: 'unsubscribes', icon: NoSymbolIcon, zh: '退订黑名单', en: 'Suppression List' },
              { id: 'deliverability', icon: ShieldCheckIcon, zh: '送达率合规检查', en: 'Deliverability' },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = subTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSubTab(item.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-900 text-white'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {zh ? item.zh : item.en}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-medium ${
              canSendMarketing
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-rose-200 bg-rose-50 text-rose-700'
            }`}
          >
            <span className={`h-1.5 w-1.5 rounded-full ${canSendMarketing ? 'bg-emerald-500' : 'bg-rose-500'}`} />
            {canSendMarketing
              ? zh ? '营销发信已启用' : 'Marketing Active'
              : zh ? '请先在设置中启用营销邮件' : 'Enable Marketing in Settings'}
          </span>
        </div>
      </div>

      {/* ======================== SUBTAB 1: CAMPAIGN COMPOSER ======================== */}
      {subTab === 'compose' && (
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          {/* Left Column: Audience + Composer */}
          <div className="space-y-5 xl:col-span-7">
            {/* 1. Audience Segmentation */}
            <div className="rounded-[10px] border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <UserGroupIcon className="h-4 w-4 text-zinc-500" />
                  <h3 className="text-sm font-semibold text-zinc-950">
                    {zh ? '1. 选择目标客户分群' : '1. Target Audience Segment'}
                  </h3>
                </div>
                <div className="text-xs text-zinc-500 tabular-nums">
                  {audienceQuery.isFetching ? (
                    <span>{zh ? '统计中…' : 'Calculating…'}</span>
                  ) : (
                    <span>
                      {zh ? '可发送 ' : 'Sendable '}
                      <strong className="text-zinc-950">{sendableCount}</strong>
                      {skippedCount > 0 && (
                        <span className="ml-2 text-zinc-400">
                          ({zh ? `自动跳过退订 ${skippedCount}` : `${skippedCount} unsubscribed skipped`})
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {SEGMENTS.map((seg) => {
                  const active = segment === seg.key;
                  return (
                    <button
                      key={seg.key}
                      type="button"
                      onClick={() => setSegment(seg.key)}
                      className={`rounded-lg border p-3 text-left transition ${
                        active
                          ? 'border-zinc-900 bg-zinc-50 ring-1 ring-zinc-900/10'
                          : 'border-zinc-200 bg-white hover:border-zinc-300'
                      }`}
                    >
                      <div className="text-xs font-semibold text-zinc-950">
                        {zh ? seg.labelZh : seg.labelEn}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-zinc-500">
                        {zh ? seg.descZh : seg.descEn}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Source breakdown pills */}
              {audienceQuery.data?.by_source && Object.keys(audienceQuery.data.by_source).length > 0 && (
                <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500">
                  <span>{zh ? '来源分布：' : 'Sources:'}</span>
                  {Object.entries(audienceQuery.data.by_source).map(([src, cnt]) => (
                    <span key={src} className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 font-medium text-zinc-700 tabular-nums">
                      {src}: {cnt}
                    </span>
                  ))}
                </div>
              )}

              {/* Custom Recipient Picker & Paste Box */}
              {segment === 'custom' && (
                <div className="space-y-3 rounded-lg border border-zinc-200 bg-zinc-50/70 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-zinc-800">
                      {zh ? '勾选客户或粘贴邮箱' : 'Pick contacts or paste email addresses'}
                    </span>
                    {pickedEmails.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setPickedEmails([])}
                        className="text-[11px] text-zinc-500 hover:text-zinc-900"
                      >
                        {zh ? `清空已选 (${pickedEmails.length})` : `Clear selected (${pickedEmails.length})`}
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <MagnifyingGlassIcon className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-400" />
                    <input
                      value={contactSearch}
                      onChange={(e) => setContactSearch(e.target.value)}
                      placeholder={zh ? '搜索邮箱、姓名或公司…' : 'Search email, name, or company…'}
                      className="w-full rounded-lg border border-zinc-200 bg-white pl-8 pr-3 py-1.5 text-xs"
                    />
                  </div>

                  <div className="max-h-44 overflow-y-auto divide-y divide-zinc-100 rounded-lg border border-zinc-200 bg-white">
                    {(contactsQuery.data?.contacts || []).map((c) => {
                      const checked = pickedEmails.includes(c.email);
                      return (
                        <label
                          key={c.email}
                          className={`flex items-center justify-between gap-2 px-3 py-2 text-xs cursor-pointer hover:bg-zinc-50 ${
                            c.unsubscribed ? 'opacity-50' : ''
                          }`}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={c.unsubscribed}
                              onChange={() => togglePicked(c.email)}
                              className="h-3.5 w-3.5 rounded border-zinc-300"
                            />
                            <div className="min-w-0">
                              <span className="font-medium text-zinc-900">{c.email}</span>
                              {(c.full_name || c.company) && (
                                <span className="ml-1.5 text-zinc-400">
                                  {[c.full_name, c.company].filter(Boolean).join(' · ')}
                                </span>
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500">
                            {c.unsubscribed ? (zh ? '已退订' : 'unsub') : c.source}
                          </span>
                        </label>
                      );
                    })}
                    {!contactsQuery.isLoading && (contactsQuery.data?.contacts || []).length === 0 && (
                      <div className="px-3 py-4 text-center text-xs text-zinc-400">
                        {zh ? '无匹配联系人' : 'No matching contacts'}
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-zinc-600 mb-1">
                      {zh ? '额外手填/粘贴邮箱（逗号、分号或换行分隔）' : 'Additional emails (comma, semicolon, or newline separated)'}
                    </label>
                    <textarea
                      value={customEmailsText}
                      onChange={(e) => setCustomEmailsText(e.target.value)}
                      rows={2}
                      placeholder="buyer1@factory.com, buyer2@cnc-shop.de"
                      className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. Template Preset & Metadata */}
            <div className="rounded-[10px] border border-zinc-200 bg-white p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-zinc-950">
                  {zh ? '2. 行业模板与邮件内容' : '2. Template & Email Content'}
                </h3>
                <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => switchEditorMode('visual')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      editorMode === 'visual' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    {zh ? '可视化模板' : 'Visual Builder'}
                  </button>
                  <button
                    type="button"
                    onClick={() => switchEditorMode('html')}
                    className={`rounded-md px-2.5 py-1 font-medium transition ${
                      editorMode === 'html' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-500'
                    }`}
                  >
                    {zh ? '自定义 HTML' : 'Custom HTML'}
                  </button>
                </div>
              </div>

              {/* 5 Presets */}
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {MARKETING_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => applyPreset(p.id)}
                    className={`rounded-lg border p-2.5 text-left transition ${
                      presetId === p.id && editorMode === 'visual'
                        ? 'border-zinc-900 bg-zinc-50'
                        : 'border-zinc-200 bg-white hover:border-zinc-300'
                    }`}
                  >
                    <div className="text-xs font-semibold text-zinc-900">{zh ? p.nameZh : p.nameEn}</div>
                    <div className="mt-0.5 line-clamp-2 text-[11px] text-zinc-500">{zh ? p.descZh : p.descEn}</div>
                  </button>
                ))}
              </div>

              {/* Campaign Meta Inputs */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    {zh ? '活动名称（后台记录用）' : 'Campaign Name (internal)'}
                  </label>
                  <input
                    value={campaignName}
                    onChange={(e) => setCampaignName(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                    placeholder={zh ? '如：12月发那科伺服到货促销' : 'e.g. Dec FANUC Servo Stock Promo'}
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-zinc-700">
                    {zh ? 'UTM 活动追踪标识（自动接入访客分析）' : 'UTM Campaign Tag (auto-tracked in Analytics)'}
                  </label>
                  <input
                    value={utmCampaign}
                    onChange={(e) => setUtmCampaign(e.target.value)}
                    className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-xs"
                    placeholder="dec-fanuc-promo"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-medium text-zinc-700">
                    {zh ? '邮件主题 Subject *' : 'Subject Line *'}
                  </label>
                  <div className="flex items-center gap-1 text-[10px]">
                    <span className="text-zinc-400">{zh ? '插入变量：' : 'Insert:'}</span>
                    {['{{full_name}}', '{{company}}'].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setSubject((prev) => (prev ? `${prev} ${v}` : v))}
                        className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-zinc-700 hover:bg-zinc-100"
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-sm"
                  placeholder={zh ? '简洁有力的英文或双语主题' : 'Clear, high-open-rate subject line'}
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-zinc-700">
                  {zh ? '收件箱摘要文本 Preheader（提升打开率）' : 'Preheader Snippet (inbox preview line)'}
                </label>
                <input
                  value={preheader}
                  onChange={(e) => setPreheader(e.target.value)}
                  className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                  placeholder={zh ? '显示在收件箱主题后的第二行预览文案' : 'Short summary shown next to the subject line in Gmail/Outlook'}
                />
              </div>

              {editorMode === 'visual' ? (
                <div className="space-y-3 border-t border-zinc-100 pt-4">
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '称呼' : 'Greeting'}</label>
                      <input
                        value={greeting}
                        onChange={(e) => setGreeting(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '正文主标题' : 'Headline'}</label>
                      <input
                        value={headline}
                        onChange={(e) => setHeadline(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      {zh ? '核心推广文案（空行自动分段）' : 'Main Body Copy (blank line starts a new paragraph)'}
                    </label>
                    <textarea
                      value={intro}
                      onChange={(e) => setIntro(e.target.value)}
                      rows={4}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs leading-relaxed"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      {zh ? '卖点 / 型号清单（每行一条）' : 'Key Highlights / Featured SKUs (one per line)'}
                    </label>
                    <textarea
                      value={bulletsText}
                      onChange={(e) => setBulletsText(e.target.value)}
                      rows={4}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs leading-relaxed"
                    />
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '高亮信息卡标题' : 'Callout Box Title'}</label>
                      <input
                        value={highlightTitle}
                        onChange={(e) => setHighlightTitle(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '高亮信息卡内容' : 'Callout Box Text'}</label>
                      <input
                        value={highlightBody}
                        onChange={(e) => setHighlightBody(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '主按钮文字' : 'Primary CTA Label'}</label>
                      <input
                        value={ctaLabel}
                        onChange={(e) => setCtaLabel(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '主按钮跳转链接' : 'Primary CTA URL'}</label>
                      <input
                        value={ctaUrl}
                        onChange={(e) => setCtaUrl(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '次按钮文字（可选）' : 'Secondary CTA Label (optional)'}</label>
                      <input
                        value={secondaryLabel}
                        onChange={(e) => setSecondaryLabel(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                      />
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-medium text-zinc-700">{zh ? '次按钮链接（可选）' : 'Secondary CTA URL (optional)'}</label>
                      <input
                        value={secondaryUrl}
                        onChange={(e) => setSecondaryUrl(e.target.value)}
                        className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-xs"
                      />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="space-y-3 border-t border-zinc-100 pt-4">
                  <div className="text-[11px] text-zinc-500">
                    {zh ? '支持动态变量：' : 'Variables:'}{' '}
                    <code className="rounded bg-zinc-100 px-1 py-0.5">{'{{full_name}}'}</code>{' '}
                    <code className="rounded bg-zinc-100 px-1 py-0.5">{'{{company}}'}</code>{' '}
                    <code className="rounded bg-zinc-100 px-1 py-0.5">{'{{email}}'}</code>{' '}
                    <code className="rounded bg-zinc-100 px-1 py-0.5">{'{{unsubscribe_url}}'}</code>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">HTML</label>
                    <textarea
                      value={customHtml}
                      onChange={(e) => setCustomHtml(e.target.value)}
                      rows={12}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-zinc-700">
                      {zh ? '纯文本备选（留空自动生成）' : 'Plain Text Fallback (auto-generated if empty)'}
                    </label>
                    <textarea
                      value={customText}
                      onChange={(e) => setCustomText(e.target.value)}
                      rows={4}
                      className="w-full rounded-lg border border-zinc-200 px-3 py-2 font-mono text-xs"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 3. Test & Launch Bar */}
            <div className="rounded-[10px] border border-zinc-200 bg-white p-5 space-y-4">
              <h3 className="text-sm font-semibold text-zinc-950">
                {zh ? '3. 测试预览并正式群发' : '3. Test & Launch Campaign'}
              </h3>

              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={testTo}
                  onChange={(e) => setTestTo(e.target.value)}
                  placeholder={zh ? '先发一封测试邮件到自己的邮箱，如 your@email.com' : 'Send a test copy to your own inbox first'}
                  className="flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-xs"
                />
                <button
                  type="button"
                  disabled={!canSendMarketing || !testTo.trim() || testSendMutation.isPending}
                  onClick={() => testSendMutation.mutate()}
                  className="shrink-0 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                >
                  {testSendMutation.isPending
                    ? zh ? '发送测试中…' : 'Sending test…'
                    : zh ? '发送测试邮件' : 'Send Test Email'}
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 pt-4">
                <div className="flex items-center gap-2 text-xs text-zinc-600">
                  <label>{zh ? '本次发送上限（0=全部）' : 'Cap (0=all):'}</label>
                  <input
                    type="number"
                    min={0}
                    value={sendLimit}
                    onChange={(e) => setSendLimit(Math.max(0, Number(e.target.value) || 0))}
                    className="w-20 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs tabular-nums"
                  />
                </div>
                <button
                  type="button"
                  disabled={!canSendMarketing || launchMutation.isPending || sendableCount <= 0}
                  onClick={handleLaunchClick}
                  className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-2.5 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
                >
                  <PaperAirplaneIcon className="h-3.5 w-3.5" />
                  {launchMutation.isPending
                    ? zh ? '排队中…' : 'Queuing…'
                    : zh
                      ? `正式发送营销邮件（${sendLimit > 0 ? Math.min(sendLimit, sendableCount) : sendableCount} 人）`
                      : `Launch Campaign (${sendLimit > 0 ? Math.min(sendLimit, sendableCount) : sendableCount})`}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Sticky Live Preview */}
          <div className="xl:col-span-5">
            <div className="sticky top-4 rounded-[10px] border border-zinc-200 bg-white p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-950">
                    {zh ? '实时渲染预览' : 'Live Preview'}
                  </h3>
                  <p className="text-[11px] text-zinc-400">
                    {zh ? '模拟收件人：Alex Müller (Precision CNC GmbH)' : 'Simulated: Alex Müller (Precision CNC GmbH)'}
                  </p>
                </div>
                <div className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5">
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('desktop')}
                    className={`rounded-md p-1.5 ${previewDevice === 'desktop' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-400'}`}
                    title="Desktop"
                  >
                    <ComputerDesktopIcon className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewDevice('mobile')}
                    className={`rounded-md p-1.5 ${previewDevice === 'mobile' ? 'bg-white text-zinc-950 shadow-2xs' : 'text-zinc-400'}`}
                    title="Mobile"
                  >
                    <DevicePhoneMobileIcon className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Inbox Header Mock */}
              <div className="rounded-lg border border-zinc-100 bg-zinc-50 px-3 py-2 text-xs">
                <div className="truncate font-semibold text-zinc-900">
                  {subject.replaceAll('{{full_name}}', 'Alex Müller').replaceAll('{{company}}', 'Precision CNC GmbH') || '(No subject)'}
                </div>
                {preheader && <div className="mt-0.5 truncate text-[11px] text-zinc-500">{preheader}</div>}
                <div className="mt-1 text-[10px] text-zinc-400">
                  From: {settings?.from_name || 'Vcocnc'} &lt;{settings?.from_email || 'janice@vibocncspare.com'}&gt;
                </div>
              </div>

              <div className="flex justify-center rounded-lg border border-zinc-200 bg-zinc-100 p-2">
                <iframe
                  title="marketing-live-preview"
                  sandbox=""
                  srcDoc={previewHtml}
                  style={{
                    width: previewDevice === 'mobile' ? 360 : '100%',
                    height: 620,
                    border: 'none',
                    borderRadius: 8,
                    background: '#fff',
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ======================== SUBTAB 2: CAMPAIGN HISTORY & DELIVERY LOGS ======================== */}
      {subTab === 'campaigns' && (
        <div className="space-y-4">
          <div className="rounded-[10px] border border-zinc-200 bg-white overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
              <h3 className="text-sm font-semibold text-zinc-950">
                {zh ? '历史营销活动与实时进度' : 'Campaign History & Delivery Progress'}
              </h3>
              <button
                type="button"
                onClick={() => campaignsQuery.refetch()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-600 hover:bg-zinc-50"
              >
                <ArrowPathIcon className="h-3.5 w-3.5" />
                {zh ? '刷新' : 'Refresh'}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-zinc-100 text-xs">
                <thead>
                  <tr>
                    <th className="px-4 py-2.5 text-left">{zh ? '活动 / 主题' : 'Campaign / Subject'}</th>
                    <th className="px-4 py-2.5 text-left">{zh ? '目标分群' : 'Segment'}</th>
                    <th className="px-4 py-2.5 text-left">{zh ? '状态' : 'Status'}</th>
                    <th className="px-4 py-2.5 text-right">{zh ? '送达 / 失败 / 跳过' : 'Sent / Fail / Skip'}</th>
                    <th className="px-4 py-2.5 text-right">{zh ? '创建时间' : 'Created'}</th>
                    <th className="px-4 py-2.5 text-right">{zh ? '操作' : 'Action'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {(campaignsQuery.data || []).map((c: any) => {
                    const done = (c.sent_count || 0) + (c.failed_count || 0) + (c.skipped_count || 0);
                    const pct = c.total_recipients > 0 ? Math.min(100, Math.round((done / c.total_recipients) * 100)) : 0;
                    const badgeCls =
                      c.status === 'completed'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                        : c.status === 'sending' || c.status === 'queued'
                          ? 'border-amber-200 bg-amber-50 text-amber-700'
                          : c.status === 'partial'
                            ? 'border-orange-200 bg-orange-50 text-orange-700'
                            : 'border-rose-200 bg-rose-50 text-rose-700';
                    return (
                      <tr key={c.id} className={selectedCampaignId === c.id ? 'bg-zinc-50' : ''}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-zinc-900">{c.name}</div>
                          <div className="mt-0.5 max-w-md truncate text-[11px] text-zinc-500">{c.subject}</div>
                          {(c.status === 'sending' || c.status === 'queued') && (
                            <div className="mt-1.5 h-1.5 w-40 overflow-hidden rounded-full bg-zinc-200">
                              <div className="h-full bg-zinc-900 transition-all" style={{ width: `${pct}%` }} />
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-zinc-600">{c.segment}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${badgeCls}`}>
                            {c.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-mono tabular-nums">
                          <span className="text-emerald-700 font-semibold">{c.sent_count}</span>
                          {' / '}
                          <span className={c.failed_count > 0 ? 'text-rose-600 font-semibold' : 'text-zinc-400'}>{c.failed_count}</span>
                          {' / '}
                          <span className="text-zinc-400">{c.skipped_count}</span>
                        </td>
                        <td className="px-4 py-3 text-right text-zinc-500 tabular-nums">
                          {c.created_at ? new Date(c.created_at).toLocaleString() : '-'}
                        </td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => setSelectedCampaignId(selectedCampaignId === c.id ? null : c.id)}
                            className="font-medium text-zinc-700 hover:text-zinc-950 underline"
                          >
                            {selectedCampaignId === c.id ? (zh ? '收起' : 'Hide') : zh ? '明细' : 'Logs'}
                          </button>
                          {c.failed_count > 0 && (
                            <button
                              type="button"
                              disabled={retryMutation.isPending}
                              onClick={() => retryMutation.mutate(c.id)}
                              className="font-medium text-rose-600 hover:text-rose-700 underline"
                            >
                              {zh ? '重发失败' : 'Retry failed'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                  {!campaignsQuery.isLoading && (campaignsQuery.data || []).length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center text-zinc-400">
                        {zh ? '暂无营销活动记录，切换到“创建营销活动”发起你的第一封推广邮件吧。' : 'No campaigns yet. Switch to Campaign Composer to launch your first campaign.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Recipient Delivery Logs Drawer */}
          {selectedCampaignId !== null && campaignDetailQuery.data && (
            <div className="rounded-[10px] border border-zinc-200 bg-white overflow-hidden">
              <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3">
                <h4 className="text-xs font-semibold text-zinc-950">
                  {zh ? `活动 #${selectedCampaignId} 逐人送达日志` : `Campaign #${selectedCampaignId} Delivery Logs`}
                </h4>
                <button
                  type="button"
                  onClick={() => setSelectedCampaignId(null)}
                  className="text-xs text-zinc-500 hover:text-zinc-900"
                >
                  {zh ? '关闭' : 'Close'}
                </button>
              </div>
              <div className="max-h-80 overflow-y-auto">
                <table className="min-w-full divide-y divide-zinc-100 text-xs">
                  <thead>
                    <tr>
                      <th className="px-4 py-2 text-left">{zh ? '收件人' : 'Recipient'}</th>
                      <th className="px-4 py-2 text-left">{zh ? '来源' : 'Source'}</th>
                      <th className="px-4 py-2 text-left">{zh ? '状态' : 'Status'}</th>
                      <th className="px-4 py-2 text-left">{zh ? '服务商回执 / 错误' : 'Message ID / Error'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {(campaignDetailQuery.data.recipients || []).map((r: any) => (
                      <tr key={r.id}>
                        <td className="px-4 py-2">
                          <div className="font-medium text-zinc-900">{r.email}</div>
                          {(r.full_name || r.company) && (
                            <div className="text-[11px] text-zinc-400">{[r.full_name, r.company].filter(Boolean).join(' · ')}</div>
                          )}
                        </td>
                        <td className="px-4 py-2 text-zinc-500">{r.source}</td>
                        <td className="px-4 py-2">
                          <span
                            className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              r.status === 'sent'
                                ? 'bg-emerald-50 text-emerald-700'
                                : r.status === 'failed'
                                  ? 'bg-rose-50 text-rose-700'
                                  : 'bg-zinc-100 text-zinc-600'
                            }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="px-4 py-2 font-mono text-[11px] text-zinc-500">
                          {r.error_message ? <span className="text-rose-600">{r.error_message}</span> : r.provider_message_id || '-'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ======================== SUBTAB 3: SUPPRESSION / UNSUBSCRIBES ======================== */}
      {subTab === 'unsubscribes' && (
        <div className="rounded-[10px] border border-zinc-200 bg-white p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">
              {zh ? '退订与黑名单管理（RFC 8058 合规）' : 'Unsubscribed & Suppression List (RFC 8058)'}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              {zh
                ? '客户点击退订链接或 Gmail/Outlook 一键退订按钮后会自动加入此列表，后续所有营销群发将自动跳过（不影响注册验证码与订单通知）。'
                : 'Contacts who unsubscribe via footer link or Gmail/Yahoo one-click header are automatically excluded from all future promotions.'}
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={manualUnsubEmail}
              onChange={(e) => setManualUnsubEmail(e.target.value)}
              placeholder={zh ? '手动屏蔽邮箱，如 user@domain.com' : 'Manually suppress an email address'}
              className="flex-1 rounded-lg border border-zinc-200 px-3 py-2 text-xs"
            />
            <button
              type="button"
              disabled={!manualUnsubEmail.trim() || addUnsubMutation.isPending}
              onClick={() => addUnsubMutation.mutate()}
              className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-semibold text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {zh ? '加入黑名单' : 'Add to Suppression'}
            </button>
          </div>

          <div className="overflow-x-auto rounded-lg border border-zinc-200">
            <table className="min-w-full divide-y divide-zinc-100 text-xs">
              <thead>
                <tr>
                  <th className="px-4 py-2.5 text-left">{zh ? '邮箱' : 'Email'}</th>
                  <th className="px-4 py-2.5 text-left">{zh ? '退订原因' : 'Reason'}</th>
                  <th className="px-4 py-2.5 text-right">{zh ? '时间' : 'Date'}</th>
                  <th className="px-4 py-2.5 text-right">{zh ? '操作' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {(unsubscribesQuery.data || []).map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2.5 font-medium text-zinc-900">{u.email}</td>
                    <td className="px-4 py-2.5 text-zinc-500">{u.reason}</td>
                    <td className="px-4 py-2.5 text-right text-zinc-500 tabular-nums">
                      {u.created_at ? new Date(u.created_at).toLocaleString() : '-'}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => removeUnsubMutation.mutate(u.id)}
                        className="inline-flex items-center gap-1 text-zinc-500 hover:text-rose-600"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        {zh ? '移除' : 'Remove'}
                      </button>
                    </td>
                  </tr>
                ))}
                {!unsubscribesQuery.isLoading && (unsubscribesQuery.data || []).length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-zinc-400">
                      {zh ? '当前无退订记录' : 'No suppressed emails yet'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ======================== SUBTAB 4: DELIVERABILITY CHECKLIST ======================== */}
      {subTab === 'deliverability' && (
        <div className="rounded-[10px] border border-zinc-200 bg-white p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-zinc-950">
              {zh ? '行业级邮件送达率与合规体检' : 'Deliverability & Bulk Sender Compliance Checklist'}
            </h3>
            <p className="mt-0.5 text-xs text-zinc-500">
              {zh
                ? '遵循 Gmail / Yahoo 2024+ 群发标准，确保营销邮件稳定进入客户主收件箱而非垃圾箱。'
                : 'Aligned with Gmail & Yahoo bulk sender policies to maximize primary inbox placement.'}
            </p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {[
              {
                ok: Boolean(settings?.enabled && settings?.marketing_enabled),
                title: zh ? '邮件服务与营销开关' : 'Email & Marketing Enabled',
                detail: `${settings?.provider || 'resend'} · ${settings?.from_email || '-'}`,
              },
              {
                ok: true,
                title: zh ? 'RFC 8058 一键退订头' : 'RFC 8058 One-Click Unsubscribe',
                detail: zh ? '自动注入 List-Unsubscribe + List-Unsubscribe-Post 与页脚退订链接' : 'Auto-injected HTTPS + mailto headers and compliance footer',
              },
              {
                ok: true,
                title: zh ? '异步限速防封控队列' : 'Throttled Background Queue',
                detail: zh ? '后台 ~2 封/秒平稳发送，避免触发 Resend / SMTP 频率限制与超时' : 'Paced ~2 emails/sec in background goroutine with per-recipient logs',
              },
              {
                ok: true,
                title: zh ? 'HTML + 纯文本双格式 + UTM 归因' : 'Multipart HTML+Text & UTM Tracking',
                detail: zh ? '每封营销邮件同时携带纯文本降级与访客分析 UTM 参数' : 'Includes plain-text alternative and auto UTM tags for Analytics v2',
              },
              {
                ok: Boolean(settings?.from_email && String(settings.from_email).includes('vcocncspare.com')),
                title: zh ? '发件域名品牌一致性' : 'Brand-Aligned Sender Domain',
                detail: settings?.from_email && String(settings.from_email).includes('vcocncspare.com')
                  ? zh ? `当前使用自有域名：${settings.from_email}` : `Using brand domain: ${settings.from_email}`
                  : zh
                    ? `当前发件邮箱为 ${settings?.from_email || '未配置'}；建议在 Resend 验证 vcocncspare.com（SPF/DKIM/DMARC）后改为 sales@vcocncspare.com 进一步提升信任度`
                    : `Currently sending as ${settings?.from_email || 'unset'}; verify vcocncspare.com (SPF/DKIM/DMARC) in Resend for maximum inbox trust`,
              },
              {
                ok: Boolean(settings?.verification_enabled),
                title: zh ? '注册邮箱验证码已开启' : 'Email Verification Registration',
                detail: zh ? '新客户注册自动发送 6 位 OTP 验证码，源头过滤无效假邮箱、保护域名信誉' : '6-digit OTP verification prevents fake signups and bounce spikes',
              },
            ].map((item, idx) => (
              <div key={idx} className="flex items-start gap-3 rounded-lg border border-zinc-200 p-3.5">
                {item.ok ? (
                  <CheckCircleIcon className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
                ) : (
                  <ExclamationCircleIcon className="h-5 w-5 shrink-0 text-amber-500 mt-0.5" />
                )}
                <div>
                  <div className="text-xs font-semibold text-zinc-900">{item.title}</div>
                  <div className="mt-0.5 text-[11px] leading-relaxed text-zinc-500">{item.detail}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
