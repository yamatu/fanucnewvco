export type EmailModuleType = 'new_arrivals' | 'promotion' | 'replacement' | 'repair_quote';

export type EmailModule = {
  id: string;
  type: EmailModuleType;

  title: string;
  body: string;
  bullets: string[];

  ctaLabel: string;
  ctaUrl: string;

  // Optional fields per module
  badge?: string;
  highlight?: string;
};

export function baseTwoColumnTemplate(opts: {
  subject: string;
  previewText?: string;
  greeting?: string;
  modulesHtml: string;
  rightCardTitle?: string;
  rightLines?: string[];
  primaryUrl?: string;
  primaryLabel?: string;
  secondaryUrl?: string;
  secondaryLabel?: string;
  footerEmail?: string;
  footerPhone?: string;
}): string {
  const {
    subject,
    previewText = '',
    greeting = 'Hello {{full_name}},',
    modulesHtml,
    rightCardTitle = 'Quick Info',
    rightLines = ['Shipping: 24-72h dispatch (most items)', 'Warranty: 3-12 months', 'Service: repair / exchange'],
    primaryUrl = 'https://www.vcocncspare.com/products',
    primaryLabel = 'Browse Products',
    secondaryUrl = 'https://www.vcocncspare.com/contact',
    secondaryLabel = 'Contact Us',
    footerEmail = 'janice@vcocncspare.com',
    footerPhone = '+86 13348028050',
  } = opts;

  const rightList = rightLines
    .filter(Boolean)
    .map((l) => `<div style="margin:6px 0;">${escapeHtml(l)}</div>`)
    .join('');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
    <style>
      body { margin:0; padding:0; background:#f6f7fb; }
      a { color:#111827; }
      @media (max-width: 640px) {
        .container { width:100% !important; }
        .col { display:block !important; width:100% !important; }
        .col + .col { margin-top:14px !important; }
        .pad { padding:16px !important; }
      }
    </style>
  </head>
  <body>
    <!-- Preview text (hidden) -->
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(previewText)}</div>

    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f7fb;">
      <tr>
        <td align="center" style="padding:24px 12px;">
          <table role="presentation" class="container" width="640" cellpadding="0" cellspacing="0" style="max-width:640px;width:100%;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;overflow:hidden;">
            <tr>
              <td class="pad" style="padding:22px 24px;background:linear-gradient(135deg,#f59e0b,#fbbf24);color:#111827;">
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:800;">Vcocnc Spare Parts</div>
                <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;opacity:0.9;margin-top:4px;">FANUC CNC Parts • Repair • Exchange</div>
              </td>
            </tr>

            <tr>
              <td class="pad" style="padding:22px 24px;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                  <tr>
                    <td class="col" width="62%" valign="top" style="padding-right:14px;">
                      <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#111827;">${greeting}</div>
                      <div style="margin-top:12px;">${modulesHtml}</div>

                      <div style="margin-top:16px;">
                        <a href="${escapeAttr(primaryUrl)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-weight:700;font-size:14px;padding:12px 16px;border-radius:10px;">${escapeHtml(primaryLabel)}</a>
                      </div>

                      <div style="margin-top:12px;font-family:Arial,Helvetica,sans-serif;color:#6b7280;font-size:12px;line-height:1.6;">
                        Need help finding a part? Reply to this email with your part number and photos.
                      </div>
                    </td>

                    <td class="col" width="38%" valign="top" style="padding-left:14px;">
                      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff8e1;border:1px solid #fde68a;border-radius:12px;">
                        <tr>
                          <td style="padding:14px 14px 12px 14px;">
                            <div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;font-weight:800;color:#111827;">${escapeHtml(rightCardTitle)}</div>
                            <div style="margin-top:10px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#374151;line-height:1.6;">${rightList}</div>
                            <div style="margin-top:12px;border-top:1px dashed #f59e0b;opacity:0.6;"></div>
                            <div style="margin-top:12px;font-family:Arial,Helvetica,sans-serif;font-size:12px;color:#374151;line-height:1.6;">
                              <div><b>Email:</b> ${escapeHtml(footerEmail)}</div>
                              <div><b>WhatsApp:</b> ${escapeHtml(footerPhone)}</div>
                              <div><b>Website:</b> vcocncspare.com</div>
                            </div>
                            <div style="margin-top:14px;">
                              <a href="${escapeAttr(secondaryUrl)}" style="display:block;text-align:center;background:#f59e0b;color:#111827;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-weight:800;font-size:13px;padding:10px 12px;border-radius:10px;">${escapeHtml(secondaryLabel)}</a>
                            </div>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>

            <tr>
              <td style="padding:16px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;">
                <div style="font-family:Arial,Helvetica,sans-serif;color:#6b7280;font-size:12px;line-height:1.6;">Vcocnc Spare Parts • ${escapeHtml(footerEmail)}</div>
                <div style="margin-top:6px;font-family:Arial,Helvetica,sans-serif;color:#9ca3af;font-size:11px;line-height:1.6;">You received this email because you are a customer of Vcocnc.</div>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderModule(m: EmailModule): string {
  const badge = m.badge ? `<span style="display:inline-block;font-family:Arial,Helvetica,sans-serif;font-size:11px;font-weight:800;background:#fef3c7;border:1px solid #fde68a;color:#92400e;padding:4px 8px;border-radius:999px;margin-left:10px;">${escapeHtml(m.badge)}</span>` : '';
  const bullets = (m.bullets || []).filter((b) => b.trim() !== '');
  const bulletHtml = bullets.length
    ? `<ul style="margin:10px 0 0 18px;padding:0;font-family:Arial,Helvetica,sans-serif;color:#374151;font-size:14px;line-height:1.6;">
        ${bullets.map((b) => `<li style="margin:6px 0;">${escapeHtml(b)}</li>`).join('')}
      </ul>`
    : '';

  const highlight = m.highlight
    ? `<div style="margin-top:10px;background:#f3f4f6;border:1px solid #e5e7eb;border-radius:10px;padding:10px 12px;font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#111827;">
        ${escapeHtml(m.highlight)}
      </div>`
    : '';

  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e5e7eb;border-radius:12px;overflow:hidden;margin:0 0 14px 0;">
    <tr>
      <td style="padding:14px 14px 12px 14px;">
        <div style="font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:800;color:#111827;">${escapeHtml(m.title)}${badge}</div>
        <div style="margin-top:8px;font-family:Arial,Helvetica,sans-serif;color:#374151;font-size:14px;line-height:1.65;white-space:pre-wrap;">${escapeHtml(m.body)}</div>
        ${highlight}
        ${bulletHtml}
        <div style="margin-top:12px;">
          <a href="${escapeAttr(m.ctaUrl)}" style="display:inline-block;background:#f59e0b;color:#111827;text-decoration:none;font-family:Arial,Helvetica,sans-serif;font-weight:800;font-size:13px;padding:10px 12px;border-radius:10px;">${escapeHtml(m.ctaLabel)}</a>
        </div>
      </td>
    </tr>
  </table>`;
}

export function defaultModule(type: EmailModuleType): Omit<EmailModule, 'id'> {
  switch (type) {
    case 'new_arrivals':
      return {
        type,
        title: 'New Arrivals (Ready to Ship)',
        badge: 'NEW',
        body: 'We just added fresh FANUC stock. If you need quick delivery, reply with part numbers and quantities.',
        bullets: ['Servo drives / amplifiers', 'PCB boards', 'I/O modules', 'Motors & encoders'],
        ctaLabel: 'View new stock',
        ctaUrl: 'https://www.vcocncspare.com/products',
      };
    case 'promotion':
      return {
        type,
        title: 'Limited-time Promotion',
        badge: 'SALE',
        body: 'Save on selected items this week. We can also quote bundle pricing for multiple part numbers.',
        bullets: ['Bulk discount available', 'Fast worldwide shipping', 'Warranty included'],
        highlight: 'TIP: Add your coupon code / discount details here.',
        ctaLabel: 'Get a quote',
        ctaUrl: 'https://www.vcocncspare.com/contact',
      };
    case 'replacement':
      return {
        type,
        title: 'Out-of-stock Replacement Suggestions',
        badge: 'ALT',
        body: 'If your part is discontinued or unavailable, we can recommend compatible alternatives or exchange units.',
        bullets: ['Compatibility check by part number', 'Cross-reference options', 'Exchange & repair available'],
        ctaLabel: 'Send part number',
        ctaUrl: 'https://www.vcocncspare.com/contact',
      };
    case 'repair_quote':
      return {
        type,
        title: 'Repair Quote (FANUC)',
        badge: 'REPAIR',
        body: 'We provide repair service for FANUC drives/PCBs. Send photos of the label and fault description to get a quote.',
        bullets: ['Diagnostics + repair', 'Turnaround 3-7 working days', 'Warranty after repair'],
        highlight: 'TIP: Add target model and symptoms here.',
        ctaLabel: 'Request repair quote',
        ctaUrl: 'https://www.vcocncspare.com/contact',
      };
  }
}

export function buildEmailHtml(subject: string, modules: EmailModule[]): { html: string; text: string } {
  const modulesHtml = modules.map(renderModule).join('\n');
  const html = baseTwoColumnTemplate({
    subject,
    previewText: subject,
    modulesHtml,
  });

  const textLines: string[] = [];
  textLines.push('Vcocnc Spare Parts');
  textLines.push('');
  for (const m of modules) {
    textLines.push(m.title);
    textLines.push(m.body);
    for (const b of m.bullets || []) {
      if (b.trim()) textLines.push(`- ${b.trim()}`);
    }
    textLines.push(m.ctaLabel + ': ' + m.ctaUrl);
    textLines.push('');
  }
  textLines.push('Contact: janice@vcocncspare.com');

  return { html, text: textLines.join('\n') };
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(s: string): string {
  return escapeHtml(s).replace(/\s+/g, ' ').trim();
}


export type MarketingPresetId = 'hot_stock' | 'promo_coupon' | 'custom_pitch' | 'tech_newsletter' | 'clean_announcement';

export interface MarketingPreset {
  id: MarketingPresetId;
  nameEn: string;
  nameZh: string;
  descEn: string;
  descZh: string;
  subject: string;
  preheader: string;
  utmCampaign: string;
  headline: string;
  greeting: string;
  intro: string;
  bullets: string[];
  highlightTitle?: string;
  highlightBody?: string;
  ctaLabel: string;
  ctaUrl: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
}

export const MARKETING_PRESETS: MarketingPreset[] = [
  {
    id: 'hot_stock',
    nameEn: 'New & Hot Stock Arrival',
    nameZh: '新品 / 紧缺备件到货通知',
    descEn: 'Highlight tested CNC spare parts ready for 24-48h dispatch.',
    descZh: '推介最新入库、测试完好且 24-48 小时可发的 FANUC / 西门子 / 安川 / 基恩士备件。',
    subject: 'In-Stock Alert: Tested FANUC, Siemens & Yaskawa CNC Spare Parts Ready to Ship',
    preheader: '24-48h global dispatch · 100% bench-tested with warranty · Request instant quote',
    utmCampaign: 'stock-arrival',
    headline: 'Ready-to-Ship CNC & Automation Spare Parts',
    greeting: 'Hello {{full_name}},',
    intro: 'We have just restocked high-demand industrial automation modules—fully bench-tested on original test rigs and ready for immediate worldwide shipment via DHL, FedEx, or UPS.',
    bullets: [
      'FANUC Alpha i / Beta i Servo Amplifiers, Spindle Drives & Mainboards (A06B / A16B / A20B)',
      'Siemens SINUMERIK, SIMATIC S7 & HMI Touch Panels (6ES7 / 6AV2 / A5E)',
      'KEYENCE Laser Sensors & Safety Light Curtains (GL-V / LJ-S / TM-X)',
      'Yaskawa Sigma-II / Sigma-5 Servo Drives & Motors (SGDB / SGDH / SGDV)',
    ],
    highlightTitle: 'Fast B2B Sourcing Guarantee',
    highlightBody: '100% tested before dispatch · 3–12 months warranty · Same-day quotation for urgent machine downtime.',
    ctaLabel: 'Browse In-Stock Parts',
    ctaUrl: 'https://www.vcocncspare.com/products',
    secondaryLabel: 'Send Your Part List',
    secondaryUrl: 'https://www.vcocncspare.com/contact',
  },
  {
    id: 'promo_coupon',
    nameEn: 'Exclusive Discount / Coupon',
    nameZh: '限时折扣 / 专属优惠券推销',
    descEn: 'Drive repeat orders with a clear discount code and limited-time offer.',
    descZh: '面向老客户或询盘线索发送专属优惠券与限时采购折扣，促进复购转化。',
    subject: 'Exclusive Offer for {{full_name}}: Save on Your Next CNC Spare Parts Order',
    preheader: 'Limited-time B2B savings on tested FANUC, Siemens, Yaskawa & Mitsubishi parts',
    utmCampaign: 'seasonal-promo',
    headline: 'Special B2B Procurement Savings',
    greeting: 'Hello {{full_name}},',
    intro: 'As a valued partner of Vcocnc Spare Parts, we are pleased to offer priority pricing on your upcoming maintenance and spare-parts replenishment orders this month.',
    bullets: [
      'Apply preferential pricing on orders of servo drives, CNC boards, power supplies, and HMIs',
      'Volume discounts available for multi-unit spare kits and factory preventive maintenance stock',
      'Priority express dispatch (24–48h) with full bench-test video available upon request',
    ],
    highlightTitle: 'Reply With Your Part Numbers',
    highlightBody: 'Need a tailored quote or volume tier? Reply directly to this email with your part numbers and target quantities—our engineering team responds within 2 hours.',
    ctaLabel: 'Claim Offer & Shop Now',
    ctaUrl: 'https://www.vcocncspare.com/products',
    secondaryLabel: 'Request Volume Quote',
    secondaryUrl: 'https://www.vcocncspare.com/contact',
  },
  {
    id: 'custom_pitch',
    nameEn: 'Direct B2B Quote Follow-Up',
    nameZh: '询盘跟进 / 客户精准开发信',
    descEn: 'Personal, high-deliverability B2B outreach that feels like a real account manager.',
    descZh: '高送达率、类一对一客户经理口吻的 B2B 跟进开发信，适合激活询盘与沉睡买家。',
    subject: 'Quick check-in from Vcocnc Engineering — Any CNC parts needed this week?',
    preheader: 'Fast sourcing for hard-to-find FANUC, Siemens, Yaskawa & KEYENCE spare parts',
    utmCampaign: 'quote-followup',
    headline: 'Your Dedicated CNC Spare Parts Partner',
    greeting: 'Hi {{full_name}},',
    intro: 'Hope production is running smoothly at your facility. I wanted to share a quick update that our warehouse now carries over 180,000 indexed CNC and industrial automation SKUs ready for global dispatch.',
    bullets: [
      'Hard-to-find & discontinued FANUC, Siemens, Yaskawa, Mitsubishi, and KEYENCE parts',
      'Full functional load-testing prior to shipment with warranty coverage',
      'Flexible trade options: outright purchase, repair service, or core exchange',
    ],
    highlightTitle: 'Zero-Wait Quotation',
    highlightBody: 'Simply reply to this email with any part number, photo, or alarm code—we will verify stock, condition, and express shipping cost right away.',
    ctaLabel: 'Request Instant Quote',
    ctaUrl: 'https://www.vcocncspare.com/contact',
    secondaryLabel: 'Search 180k+ Parts',
    secondaryUrl: 'https://www.vcocncspare.com/products',
  },
  {
    id: 'tech_newsletter',
    nameEn: 'Technical Guides & Diagnostics',
    nameZh: '技术指南 / 型号解码资讯',
    descEn: 'Build authority and traffic with CNC suffix decoding & troubleshooting guides.',
    descZh: '分享发那科/西门子/基恩士/安川型号后缀解码与维修排障干货，带动官网高意向访问。',
    subject: 'Engineering Guides: FANUC, Siemens, KEYENCE & Yaskawa Part Number Decoding',
    preheader: 'Avoid costly ordering mistakes with our latest CNC spare part compatibility guides',
    utmCampaign: 'tech-guides',
    headline: 'New Engineering Reference Guides',
    greeting: 'Hello {{full_name}},',
    intro: 'Ordering the wrong suffix or hardware revision can cost days of machine downtime. Our engineering team has published four comprehensive field guides to help your maintenance team verify exact replacements faster:',
    bullets: [
      'FANUC A06B / A16B / A20B #H500–#H580 Suffix Decoding & Compatibility Guide',
      'Siemens A5E, 6ES7 & 6AV2 Part Number Lookup & Revision Matching Guide',
      'KEYENCE GL-V, LJ-S & TM-X Industrial Sensor Selection & Replacement Guide',
      'Yaskawa SGDB, SGDH & SGDV Servo Drive Troubleshooting & Upgrade Guide',
    ],
    highlightTitle: 'Need Compatibility Verification?',
    highlightBody: 'Send us a photo of your nameplate or old PCB label and our engineers will confirm exact drop-in compatibility before you order.',
    ctaLabel: 'Read Technical Guides',
    ctaUrl: 'https://www.vcocncspare.com/news',
    secondaryLabel: 'Ask an Engineer',
    secondaryUrl: 'https://www.vcocncspare.com/contact',
  },
  {
    id: 'clean_announcement',
    nameEn: 'Minimalist Custom Message',
    nameZh: '极简自由推销信（自定义）',
    descEn: 'Clean slate for writing any product announcement, price drop, or notice.',
    descZh: '极简清爽单栏模板，方便你自由编写任意产品推介、清仓特价或公司通知。',
    subject: 'Update from Vcocnc Spare Parts',
    preheader: 'Latest inventory and service updates from Vcocnc',
    utmCampaign: 'custom-update',
    headline: 'Important Update from Vcocnc',
    greeting: 'Hello {{full_name}},',
    intro: 'Write your custom promotional message, product spotlight, or special pricing details here. You can personalize with {{full_name}} and {{company}} anywhere in the text.',
    bullets: [
      'Key product highlight or SKU availability',
      'Special pricing, warranty, or lead-time advantage',
    ],
    highlightTitle: 'Direct Sales Support',
    highlightBody: 'Reply directly to this email anytime for stock checks, photos, and express freight quotes.',
    ctaLabel: 'Visit Vcocnc Store',
    ctaUrl: 'https://www.vcocncspare.com/products',
    secondaryLabel: 'Contact Sales',
    secondaryUrl: 'https://www.vcocncspare.com/contact',
  },
];

function escHtmlStr(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildEnterpriseMarketingEmail(opts: {
  subject: string;
  preheader?: string;
  headline: string;
  greeting?: string;
  intro: string;
  bullets: string[];
  highlightTitle?: string;
  highlightBody?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  secondaryLabel?: string;
  secondaryUrl?: string;
}): { html: string; text: string } {
  const greeting = opts.greeting || 'Hello {{full_name}},';
  const bullets = (opts.bullets || []).map((b) => b.trim()).filter(Boolean);
  const bulletsHtml = bullets.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0;">${bullets
        .map(
          (b) =>
            `<tr><td width="18" valign="top" style="padding:5px 0;font-size:14px;color:#18181b;font-weight:700;">•</td><td style="padding:5px 0;font-size:14px;line-height:1.6;color:#27272a;">${escHtmlStr(b)}</td></tr>`
        )
        .join('')}</table>`
    : '';

  const highlightHtml =
    opts.highlightTitle || opts.highlightBody
      ? `<div style="margin:20px 0;padding:16px 18px;background:#fafafa;border:1px solid #e4e4e7;border-radius:10px;">
          ${opts.highlightTitle ? `<div style="font-size:13px;font-weight:700;color:#09090b;margin-bottom:4px;">${escHtmlStr(opts.highlightTitle)}</div>` : ''}
          ${opts.highlightBody ? `<div style="font-size:13px;line-height:1.6;color:#52525b;">${escHtmlStr(opts.highlightBody)}</div>` : ''}
        </div>`
      : '';

  const ctaHtml =
    opts.ctaLabel && opts.ctaUrl
      ? `<div style="margin:24px 0 8px 0;">
          <a href="${escHtmlStr(opts.ctaUrl)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px;">${escHtmlStr(opts.ctaLabel)}</a>
          ${
            opts.secondaryLabel && opts.secondaryUrl
              ? `&nbsp;&nbsp;<a href="${escHtmlStr(opts.secondaryUrl)}" style="display:inline-block;background:#ffffff;color:#18181b;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border:1px solid #e4e4e7;border-radius:8px;">${escHtmlStr(opts.secondaryLabel)}</a>`
              : ''
          }
        </div>`
      : '';

  const introParagraphs = String(opts.intro || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.7;color:#3f3f46;">${escHtmlStr(p).replace(/\n/g, '<br/>')}</p>`)
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escHtmlStr(opts.subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;-webkit-font-smoothing:antialiased;">
  ${opts.preheader ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escHtmlStr(opts.preheader)}</div>` : ''}
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:28px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
          <tr>
            <td style="padding:20px 28px;background:#18181b;color:#ffffff;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="font-size:16px;font-weight:700;letter-spacing:-0.01em;color:#ffffff;">Vcocnc Spare Parts</td>
                  <td align="right" style="font-size:11px;color:#a1a1aa;letter-spacing:0.06em;text-transform:uppercase;">CNC &amp; Automation</td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <p style="margin:0 0 12px 0;font-size:14px;color:#52525b;">${escHtmlStr(greeting)}</p>
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;letter-spacing:-0.02em;color:#09090b;">${escHtmlStr(opts.headline)}</h1>
              ${introParagraphs}
              ${bulletsHtml}
              ${highlightHtml}
              ${ctaHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background:#fafafa;border-top:1px solid #f4f4f5;font-size:12px;line-height:1.65;color:#71717a;">
              <div style="color:#52525b;font-weight:600;">Vcocnc Spare Parts · Industrial CNC &amp; Automation Supplier</div>
              <div>Website: <a href="https://www.vcocncspare.com" style="color:#52525b;text-decoration:none;">www.vcocncspare.com</a> · Email: janice@vcocncspare.com</div>
              <div style="margin-top:8px;font-size:11px;color:#a1a1aa;">
                You received this email because you registered, placed an order, or submitted a quote inquiry with Vcocnc.
                <a href="{{unsubscribe_url}}" style="color:#52525b;text-decoration:underline;">Unsubscribe</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    'Vcocnc Spare Parts',
    '',
    greeting,
    '',
    opts.headline,
    '',
    opts.intro,
    '',
    ...bullets.map((b) => `- ${b}`),
    '',
    opts.highlightTitle ? `${opts.highlightTitle}: ${opts.highlightBody || ''}` : opts.highlightBody || '',
    '',
    opts.ctaUrl ? `${opts.ctaLabel || 'Learn more'}: ${opts.ctaUrl}` : '',
    opts.secondaryUrl ? `${opts.secondaryLabel || 'Contact'}: ${opts.secondaryUrl}` : '',
    '',
    '---',
    'Vcocnc Spare Parts | https://www.vcocncspare.com',
    'Unsubscribe: {{unsubscribe_url}}',
  ].filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''));

  return { html, text: textLines.join('\n') };
}
