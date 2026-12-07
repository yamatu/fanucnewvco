import Link from 'next/link';
import { getImageProps } from 'next/image';
import type { HomepageContent } from '@/types';
import { DEFAULT_HERO_DATA, type HeroSectionData } from '@/lib/homepage-defaults';
import HeroCarouselControls from './HeroCarouselControls';

type Props = { content?: HomepageContent | null };

// Hero banners are uploaded as wide 1440x487 images; the frame keeps that
// ratio so the whole banner is visible instead of being cropped.
const BANNER_WIDTH = 1440;
const BANNER_HEIGHT = 487;

const TRUST_ITEMS = [
  { value: '150K+', label: 'Items in stock' },
  { value: '12-Month', label: 'Warranty coverage' },
  { value: '80–120', label: 'Parcels shipped daily' },
  { value: '2005', label: 'Serving CNC since' },
];

function getDescriptiveCtaText(text: string, href: string, slideTitle: string): string {
  if (!/^(learn|read|view) more$/i.test(text.trim())) return text;
  if (href === '/about') return 'About Vcocnc';
  if (href === '/contact') return 'Contact Vcocnc';
  if (href === '/categories') return 'Browse Product Categories';
  return `Explore ${slideTitle}`;
}

function normalizeHeroData(content?: HomepageContent | null): HeroSectionData {
  const raw = content?.data;
  const parsed = typeof raw === 'string' ? (() => { try { return JSON.parse(raw); } catch { return null; } })() : raw;

  // Start from structured data if provided, otherwise defaults.
  const baseSlides = Array.isArray(parsed?.slides) && parsed.slides.length > 0 ? parsed.slides : DEFAULT_HERO_DATA.slides;
  const autoPlayMs = typeof parsed?.autoPlayMs === 'number' ? parsed.autoPlayMs : DEFAULT_HERO_DATA.autoPlayMs;

  // Backwards-compatible override: if admin only edited simple fields (title/subtitle/etc),
  // reflect those changes in the first slide even when `data` is null.
  const slides = [...baseSlides];
  if (slides.length > 0) {
    const s0 = { ...slides[0] };
    if (content?.title) s0.title = content.title;
    if (content?.subtitle) s0.subtitle = content.subtitle;
    if (content?.description) s0.description = content.description;
    if (content?.image_url) s0.image = content.image_url;
    if (content?.button_text) s0.cta = { ...(s0.cta || {}), primary: { ...(s0.cta?.primary || {}), text: content.button_text, href: content.button_url || s0.cta?.primary?.href || '/products' }, secondary: s0.cta?.secondary || { text: 'Learn More', href: '/about' } };
    slides[0] = s0;
  }

  return { slides, autoPlayMs };
}

export function HeroSection({ content }: Props) {
  const heroData = normalizeHeroData(content);
  const slides = heroData.slides;
  const autoPlayMs = heroData.autoPlayMs || 6000;

  if (!slides[0]) return null;

  return (
    <section
      data-hero
      className="home-hero"
      aria-roledescription="carousel"
      aria-label="Vcocnc highlights"
    >
      <div aria-hidden="true" className="home-hero-orb -left-24 -top-24 h-80 w-80 bg-yellow-400/20" />
      <div aria-hidden="true" className="home-hero-orb right-[-6rem] top-1/3 h-96 w-96 bg-amber-500/10 [animation-delay:-6s]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-12 sm:pt-16 lg:pt-20 lg:pb-16">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-end lg:gap-12">
          {/* Copy: all slides share one grid cell, so the block height never changes. */}
          <div className="lg:col-span-8">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3.5 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-gray-300 backdrop-blur">
              <span className="relative flex h-2 w-2" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-yellow-400 opacity-60 motion-reduce:animate-none" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-yellow-400" />
              </span>
              FANUC &amp; Automation Parts · Since 2005
            </span>

            <div className="hero-stack mt-6">
              {slides.map((slide, index) => {
                const TitleTag = index === 0 ? 'h1' : 'p';
                return (
                  <div
                    key={slide.id ?? index}
                    className="hero-slide"
                    data-hero-index={index}
                    data-active={index === 0 ? '' : undefined}
                    aria-hidden={index === 0 ? undefined : true}
                    aria-roledescription="slide"
                    aria-label={`${index + 1} of ${slides.length}`}
                  >
                    <TitleTag className="hero-rise line-clamp-3 text-[2.25rem] font-black leading-[1.06] tracking-tight text-white sm:text-5xl lg:text-[3.6rem]">
                      {slide.title}
                    </TitleTag>
                    <p className="hero-rise mt-5 line-clamp-2 text-lg font-semibold text-yellow-300 sm:text-xl">
                      {slide.subtitle}
                    </p>
                    <p className="hero-rise mt-4 max-w-2xl line-clamp-3 text-base leading-relaxed text-gray-300 sm:text-lg">
                      {slide.description}
                    </p>
                    <div className="hero-rise mt-8 flex flex-wrap gap-3">
                      <Link
                        href={slide.cta.primary.href}
                        className="btn-brand h-12 px-7 text-base"
                      >
                        {getDescriptiveCtaText(slide.cta.primary.text, slide.cta.primary.href, slide.title)}
                        <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
                          <path fillRule="evenodd" d="M3 10a.75.75 0 0 1 .75-.75h10.64l-3.97-3.97a.75.75 0 1 1 1.06-1.06l5.25 5.25a.75.75 0 0 1 0 1.06l-5.25 5.25a.75.75 0 1 1-1.06-1.06l3.97-3.97H3.75A.75.75 0 0 1 3 10Z" clipRule="evenodd" />
                        </svg>
                      </Link>
                      <Link
                        href={slide.cta.secondary.href}
                        className="btn-ghost-light h-12 px-7 text-base"
                      >
                        {getDescriptiveCtaText(slide.cta.secondary.text, slide.cta.secondary.href, slide.title)}
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Trust panel */}
          <div className="lg:col-span-4">
            <dl className="grid grid-cols-2 gap-3">
              {TRUST_ITEMS.map((item) => (
                <div
                  key={item.label}
                  className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur transition-colors duration-300 hover:border-yellow-400/40 hover:bg-white/[0.07]"
                >
                  <dt className="text-xs font-medium uppercase tracking-wider text-gray-400">{item.label}</dt>
                  <dd className="mt-1.5 text-2xl font-black tracking-tight text-white">{item.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>

        {/* Banner frame: full banner visible at its native ratio. */}
        <div className="relative mt-10 lg:mt-14">
          <div className="hero-frame">
            <div className="relative overflow-hidden rounded-[1.05rem] bg-[#0b0f17]" style={{ aspectRatio: `${BANNER_WIDTH} / ${BANNER_HEIGHT}` }}>
              {slides.map((slide, index) => {
                const { props } = getImageProps({
                  src: slide.image,
                  alt: slide.title,
                  width: BANNER_WIDTH,
                  height: BANNER_HEIGHT,
                  quality: 70,
                  sizes: '(max-width: 1280px) 100vw, 1216px',
                  ...(index === 0 ? { priority: true, fetchPriority: 'high' as const } : {}),
                });
                return (
                  <div
                    key={slide.id ?? index}
                    className="hero-media-slide absolute inset-0"
                    data-hero-media={index}
                    data-active={index === 0 ? '' : undefined}
                  >
                    {/* getImageProps keeps Next.js optimization without hydrating the LCP element. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      {...props}
                      alt={index === 0 ? slide.title : ''}
                      aria-hidden={index === 0 ? undefined : true}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  </div>
                );
              })}
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-[1.05rem] ring-1 ring-inset ring-white/10" />
            </div>
          </div>

          <HeroCarouselControls
            count={slides.length}
            autoPlayMs={autoPlayMs}
            labels={slides.map((slide) => slide.title)}
          />
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
