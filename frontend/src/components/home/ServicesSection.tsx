import Link from 'next/link';
import type { HomepageContent } from '@/types';
import type { ComponentType, SVGProps } from 'react';
import { 
  CogIcon, 
  WrenchScrewdriverIcon, 
  PhoneIcon, 
  TruckIcon,
  ShieldCheckIcon,
  AcademicCapIcon,
  ClockIcon,
  GlobeAltIcon
} from '@heroicons/react/24/outline';
import { DEFAULT_SERVICES_SECTION_DATA, type ServicesSectionData } from '@/lib/homepage-defaults';

type Props = { content?: HomepageContent | null };

type OutlineIcon = ComponentType<SVGProps<SVGSVGElement>>;

const ICONS: Record<string, OutlineIcon> = {
  cog: CogIcon,
  wrench: WrenchScrewdriverIcon,
  phone: PhoneIcon,
  truck: TruckIcon,
  shield: ShieldCheckIcon,
  cap: AcademicCapIcon,
};

function normalizeServicesData(input: unknown): ServicesSectionData {
  if (!input) return DEFAULT_SERVICES_SECTION_DATA;
  const data = typeof input === 'string'
    ? (() => { try { return JSON.parse(input) as Partial<ServicesSectionData>; } catch { return null; } })()
    : typeof input === 'object'
      ? input as Partial<ServicesSectionData>
      : null;
  const services = Array.isArray(data?.services) && data.services.length > 0 ? data.services : DEFAULT_SERVICES_SECTION_DATA.services;
  const processSteps = Array.isArray(data?.processSteps) && data.processSteps.length > 0 ? data.processSteps : DEFAULT_SERVICES_SECTION_DATA.processSteps;
  return {
    headerTitle: data?.headerTitle || DEFAULT_SERVICES_SECTION_DATA.headerTitle,
    headerDescription: data?.headerDescription || DEFAULT_SERVICES_SECTION_DATA.headerDescription,
    services,
    processTitle: data?.processTitle || DEFAULT_SERVICES_SECTION_DATA.processTitle,
    processDescription: data?.processDescription || DEFAULT_SERVICES_SECTION_DATA.processDescription,
    processSteps,
    ctaTitle: data?.ctaTitle || DEFAULT_SERVICES_SECTION_DATA.ctaTitle,
    ctaDescription: data?.ctaDescription || DEFAULT_SERVICES_SECTION_DATA.ctaDescription,
    ctaPrimary: data?.ctaPrimary || DEFAULT_SERVICES_SECTION_DATA.ctaPrimary,
    ctaSecondary: data?.ctaSecondary || DEFAULT_SERVICES_SECTION_DATA.ctaSecondary,
    ctaBadges: Array.isArray(data?.ctaBadges) ? data.ctaBadges : DEFAULT_SERVICES_SECTION_DATA.ctaBadges,
  };
}

export function ServicesSection({ content }: Props) {
  const base = normalizeServicesData(content?.data);
  const data: ServicesSectionData = {
    ...base,
    headerTitle: content?.title || base.headerTitle,
    headerDescription: content?.description || base.headerDescription,
    ctaPrimary: content?.button_text
      ? { text: content.button_text, href: content.button_url || base.ctaPrimary.href }
      : base.ctaPrimary,
  };
  return (
    <section className="py-20 lg:py-24 bg-white">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="text-center mb-14">
          <p className="section-kicker mb-4">What We Do</p>
          <h2 className="section-title mb-5">
            {data.headerTitle}
          </h2>
          <p className="section-lead max-w-3xl mx-auto">
            {data.headerDescription}
          </p>
        </div>

        {/* Services Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 mb-20">
          {data.services.map((service) => {
            const Icon = ICONS[String(service.icon)] || CogIcon;
            return (
              <div
                key={service.id}
                className="site-card site-card-hover overflow-hidden group"
              >
                <div className="p-8">
                  <div
                    className={`${
                      service.color || 'bg-yellow-500'
                    } p-4 rounded-2xl w-14 h-14 mb-6 flex items-center justify-center shadow-lg shadow-black/10 group-hover:scale-110 group-hover:-rotate-3 transition-transform duration-300`}
                  >
                    <Icon className="h-8 w-8 text-white" />
                  </div>

                  <h3 className="text-xl font-bold text-gray-900 mb-4">
                    {service.title}
                  </h3>

                  <p className="text-gray-600 mb-6 leading-relaxed">
                    {service.description}
                  </p>

                  <ul className="space-y-2 mb-6">
                    {(service.features || []).map((feature, index) => (
                      <li key={index} className="flex items-center text-sm text-gray-600">
                        <div className="w-1.5 h-1.5 bg-yellow-500 rounded-full mr-3 flex-shrink-0 ring-4 ring-yellow-100"></div>
                        {feature}
                      </li>
                    ))}
                  </ul>

                  <Link
                    href={service.href || '/contact'}
                    className="text-yellow-700 hover:text-yellow-800 font-semibold text-sm flex items-center group-hover:translate-x-2 transition-transform duration-300"
                  >
                    Explore {service.title}
                    <svg className="w-4 h-4 ml-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              </div>
            );
          })}
        </div>

        {/* Process Section */}
        <div className="section-alt rounded-3xl border border-gray-200/70 p-8 md:p-12">
          <div className="text-center mb-12">
            <h3 className="text-2xl md:text-3xl font-bold text-gray-900 mb-4">
              {data.processTitle}
            </h3>
            <p className="text-gray-600 max-w-2xl mx-auto">
              {data.processDescription}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
            {data.processSteps.map((step, index) => (
              <div key={index} className="text-center relative">
                {/* Step Number */}
                <div className="relative z-10 bg-gradient-to-b from-yellow-300 to-yellow-500 text-black w-16 h-16 rounded-2xl flex items-center justify-center text-xl font-black mx-auto mb-4 shadow-[0_12px_24px_-12px_rgba(234,179,8,0.9)] ring-4 ring-white">
                  {step.step}
                </div>

                {/* Connector Line */}
                {index < data.processSteps.length - 1 && (
                  <div className="hidden lg:block absolute top-8 left-1/2 w-full h-0.5 bg-yellow-200 transform translate-x-8"></div>
                )}

                <h4 className="text-lg font-semibold text-gray-900 mb-2">
                  {step.title}
                </h4>

                <p className="text-gray-600 text-sm leading-relaxed">
                  {step.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* CTA Section */}
        <div className="text-center mt-16">
          <div className="ink-panel p-8 md:p-12 text-white">
            <div className="max-w-3xl mx-auto">
              <h3 className="text-2xl md:text-3xl font-extrabold tracking-tight mb-4">
                {data.ctaTitle}
              </h3>
              <p className="text-gray-300 mb-8 text-lg">
                {data.ctaDescription}
              </p>

              <div className="flex flex-col sm:flex-row gap-4 justify-center">
                <Link
                  href={data.ctaPrimary?.href || '/contact'}
                  className="btn-brand h-12 px-8"
                >
                  <PhoneIcon className="h-5 w-5" />
                  {data.ctaPrimary?.text || 'Contact Us Today'}
                </Link>

                <Link
                  href={data.ctaSecondary?.href || '/products'}
                  className="btn-ghost-light h-12 px-8"
                >
                  <CogIcon className="h-5 w-5" />
                  {data.ctaSecondary?.text || 'Browse Products'}
                </Link>
              </div>

              {/* Contact Info */}
              <div className="flex flex-col md:flex-row justify-center items-center space-y-4 md:space-y-0 md:space-x-8 mt-8 pt-8 border-t border-white/10">
                {(data.ctaBadges || []).slice(0, 3).map((txt, idx) => {
                  const Icon = idx === 0 ? ClockIcon : idx === 1 ? GlobeAltIcon : ShieldCheckIcon;
                  return (
                    <div key={idx} className="flex items-center text-gray-300">
                      <Icon className="h-5 w-5 mr-2 text-yellow-400" />
                      <span>{txt}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default ServicesSection;
