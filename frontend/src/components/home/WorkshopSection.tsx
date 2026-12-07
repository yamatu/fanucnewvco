'use client';

import { useState } from 'react';
import Image from 'next/image';
import type { HomepageContent } from '@/types';
import { 
  CheckCircleIcon, 
  CogIcon, 
  ShieldCheckIcon, 
  TruckIcon,
  WrenchScrewdriverIcon,
  BeakerIcon,
  ArchiveBoxIcon,
  ClipboardDocumentCheckIcon
} from '@heroicons/react/24/outline';
import { DEFAULT_WORKSHOP_SECTION_DATA, type WorkshopSectionData } from '@/lib/homepage-defaults';

type Props = { content?: HomepageContent | null };

const ICONS: Record<string, any> = {
  beaker: BeakerIcon,
  archive: ArchiveBoxIcon,
  wrench: WrenchScrewdriverIcon,
  shield: ShieldCheckIcon,
  cog: CogIcon,
  clipboard: ClipboardDocumentCheckIcon,
  truck: TruckIcon,
  check: CheckCircleIcon,
};

function normalizeWorkshopData(input: any): WorkshopSectionData {
  if (!input) return DEFAULT_WORKSHOP_SECTION_DATA;
  const data = typeof input === 'string' ? (() => { try { return JSON.parse(input); } catch { return null; } })() : input;
  const facilities = Array.isArray(data?.facilities) && data.facilities.length > 0 ? data.facilities : DEFAULT_WORKSHOP_SECTION_DATA.facilities;
  const capabilities = Array.isArray(data?.capabilities) && data.capabilities.length > 0 ? data.capabilities : DEFAULT_WORKSHOP_SECTION_DATA.capabilities;
  return {
    headerTitle: data?.headerTitle || DEFAULT_WORKSHOP_SECTION_DATA.headerTitle,
    headerDescription: data?.headerDescription || DEFAULT_WORKSHOP_SECTION_DATA.headerDescription,
    facilities,
    capabilities,
    statsBlock: data?.statsBlock || DEFAULT_WORKSHOP_SECTION_DATA.statsBlock,
  };
}

export function WorkshopSection({ content }: Props) {
  const [activeTab, setActiveTab] = useState(0);
  const base = normalizeWorkshopData((content as any)?.data);
  const data: WorkshopSectionData = {
    ...base,
    headerTitle: content?.title || base.headerTitle,
    headerDescription: content?.description || base.headerDescription,
  };
  const activeFacility = data.facilities[activeTab] || data.facilities[0];

  return (
    <section className="py-20 lg:py-24 section-alt">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-14">
          <p className="section-kicker mb-4">Our Facility</p>
          <h2 className="section-title mb-5">
            {data.headerTitle}
          </h2>
          <p className="section-lead max-w-3xl mx-auto">
            {data.headerDescription}
          </p>
        </div>

        {/* Facility Tabs */}
        <div className="mb-16">
          {/* Tab Navigation */}
          <div
            className="mx-auto mb-8 flex w-fit max-w-full flex-wrap justify-center gap-1 rounded-3xl sm:rounded-full border border-gray-200 bg-white p-1.5 shadow-sm"
            role="tablist"
            aria-label="Workshop facilities"
          >
            {data.facilities.map((facility: any, index: number) => (
              <button
                key={facility.id}
                onClick={() => setActiveTab(index)}
                type="button"
                role="tab"
                id={`facility-tab-${facility.id}`}
                aria-controls={`facility-panel-${facility.id}`}
                aria-selected={activeTab === index}
                className={`rounded-full px-5 py-2.5 font-semibold text-sm md:text-base transition-all duration-300 ${
                  activeTab === index
                    ? 'bg-gray-900 text-yellow-300 shadow-md'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900'
                }`}
              >
                {facility.title}
              </button>
            ))}
          </div>

          {/* Tab Content */}
          <div className="site-card overflow-hidden">
            {activeFacility && (
              <div
                key={activeFacility.id}
                id={`facility-panel-${activeFacility.id}`}
                role="tabpanel"
                aria-labelledby={`facility-tab-${activeFacility.id}`}
              >
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-0">
                  {/* Image */}
                  <div className="relative min-h-96">
                    <Image
                      src={activeFacility.image}
                      alt={activeFacility.title}
                      width={960}
                      height={720}
                      quality={70}
                      sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 50vw"
                      className="absolute inset-0 h-full w-full object-cover"
                      loading="lazy"
                    />
                  </div>

                  {/* Content */}
                  <div className="p-8 lg:p-12 flex flex-col justify-center">
                    <div className="flex items-center mb-6">
                      <div className="icon-chip p-3 mr-4">
                        {(() => {
                          const Icon = ICONS[String(activeFacility.icon)] || BeakerIcon;
                          return <Icon className="h-7 w-7" />;
                        })()}
                      </div>
                      <h3 className="text-2xl font-bold text-gray-900">
                        {activeFacility.title}
                      </h3>
                    </div>

                    <p className="text-gray-600 text-lg mb-8 leading-relaxed">
                      {activeFacility.description}
                    </p>

                    <div className="space-y-4">
                      {(activeFacility.features || []).map((feature: any, featureIndex: number) => (
                        <div key={featureIndex} className="flex items-center">
                          <CheckCircleIcon className="h-5 w-5 text-yellow-500 mr-3 flex-shrink-0" />
                          <span className="text-gray-700">{feature}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Capabilities Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8 mb-16">
          {data.capabilities.map((capability: any, index: number) => (
            <div
              key={index}
              className="site-card site-card-hover group p-6 text-center"
            >
              <div className="icon-chip w-14 h-14 mx-auto mb-4 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-3">
                {(() => {
                  const Icon = ICONS[String(capability.icon)] || CogIcon;
                  return <Icon className="h-7 w-7" />;
                })()}
              </div>
              <h3 className="text-lg font-semibold text-gray-900 mb-2">
                {capability.title}
              </h3>
              <p className="text-gray-600 text-sm">
                {capability.description}
              </p>
            </div>
          ))}
        </div>

        {/* Statistics */}
        <div className="ink-panel p-8 md:p-12">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 text-center">
            {(data.statsBlock?.items || []).slice(0, 3).map((item: any, idx: number) => (
              <div key={idx}>
                <div className="text-4xl md:text-5xl font-black tracking-tight mb-2 bg-gradient-to-b from-yellow-200 to-yellow-400 bg-clip-text text-transparent">{item.value}</div>
                <div className="text-white text-lg font-semibold">{item.title}</div>
                <div className="text-gray-400 text-sm mt-1">{item.subtitle}</div>
              </div>
            ))}
          </div>

          <div className="text-center mt-12">
            <h3 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-4">
              {data.statsBlock?.ctaTitle || DEFAULT_WORKSHOP_SECTION_DATA.statsBlock.ctaTitle}
            </h3>
            <p className="text-gray-300 mb-8 max-w-2xl mx-auto">
              {data.statsBlock?.ctaDescription || DEFAULT_WORKSHOP_SECTION_DATA.statsBlock.ctaDescription}
            </p>
            <div className="flex flex-col sm:flex-row gap-4 justify-center">
              <a
                href={data.statsBlock?.ctaPrimary?.href || '/contact'}
                className="btn-brand h-12 px-8"
              >
                {data.statsBlock?.ctaPrimary?.text || 'Schedule Tour'}
              </a>
              <a
                href={data.statsBlock?.ctaSecondary?.href || '/about'}
                className="btn-ghost-light h-12 px-8"
              >
                {/^(learn|read|view) more$/i.test(data.statsBlock?.ctaSecondary?.text || '')
                  ? 'About Our Workshop'
                  : data.statsBlock?.ctaSecondary?.text || 'About Our Workshop'}
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default WorkshopSection;
