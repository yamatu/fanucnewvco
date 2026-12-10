import path from 'node:path';
import type { NextConfig } from "next";

const configuredBuildWorkerCount = Number.parseInt(process.env.NEXT_BUILD_WORKER_COUNT || '', 10);
const buildWorkerCount =
  Number.isFinite(configuredBuildWorkerCount) && configuredBuildWorkerCount > 0
    ? configuredBuildWorkerCount
    : undefined;

type PolyfillAsset = {
  name: string;
  info: Record<PropertyKey, unknown>;
};

type PolyfillCompilation = {
  hooks: {
    processAssets: {
      tap(options: { name: string; stage: number }, callback: () => void): void;
    };
  };
  getAssets(): PolyfillAsset[];
};

type PolyfillCompiler = {
  webpack: { Compilation: { PROCESS_ASSETS_STAGE_ADDITIONS: number } };
  hooks: {
    thisCompilation: {
      tap(name: string, callback: (compilation: PolyfillCompilation) => void): void;
    };
  };
};

const excludeLegacyPolyfillFromManifestPlugin = {
  apply(compiler: PolyfillCompiler) {
    compiler.hooks.thisCompilation.tap('ExcludeLegacyPolyfillFromManifest', (compilation) => {
      compilation.hooks.processAssets.tap(
        {
          name: 'ExcludeLegacyPolyfillFromManifest',
          stage: compiler.webpack.Compilation.PROCESS_ASSETS_STAGE_ADDITIONS,
        },
        () => {
          for (const asset of compilation.getAssets()) {
            if (!/^static\/chunks\/polyfills(?:-|\.)/.test(asset.name)) continue;
            for (const marker of Object.getOwnPropertySymbols(asset.info)) {
              delete asset.info[marker];
            }
          }
        },
      );
    });
  },
};

const nextConfig: NextConfig = {
  output: 'standalone',

  // ISR pages and the fetch Data Cache live in a bounded in-memory LRU instead
  // of being written to .next/ on disk forever (see cache-handler.js). Size via
  // NEXT_CACHE_MAX_MB. Next's own memory cache is disabled so entries are not
  // held twice.
  cacheHandler: path.join(__dirname, 'cache-handler.js'),
  cacheMaxMemorySize: 0,
  compress: true,
  generateEtags: true,

  // Do not advertise the framework via the X-Powered-By response header.
  poweredByHeader: false,

  // Resolve metadata before streaming for every user agent, so <title>,
  // description, canonical and robots always land inside <head>.
  htmlLimitedBots: /.*/,

  // Note: experimental.inlineCss was evaluated and rejected: Next 15 embeds the
  // CSS both in <style> and in the RSC payload, so every HTML response grew
  // from ~30 KB to ~72 KB gzip while the stylesheet is cacheable on its own.
  experimental: {
    optimizePackageImports: ['@heroicons/react', 'lucide-react', 'recharts'],
    staleTimes: {
      dynamic: 60,
      static: 300,
    },
    ...(buildWorkerCount ? { cpus: buildWorkerCount } : {}),
  },

  // Silence workspace root inference warning when monorepo-like structure exists
  outputFileTracingRoot: path.join(__dirname, '..'),

  // 确保环境变量正确注入
  env: {
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  },

  webpack(config, { isServer }) {
    if (!isServer) {
      config.plugins?.push(excludeLegacyPolyfillFromManifestPlugin);
    }
    return config;
  },

  // Permanent SEO redirects: unify /blog -> /news and consolidate duplicate guide
  async redirects() {
    return [
      {
        source: '/blog',
        destination: '/news',
        permanent: true,
      },
      {
        source: '/blog/:path*',
        destination: '/news/:path*',
        permanent: true,
      },
      {
        source: '/news/fanuc-servo-motor-overheating-causes',
        destination: '/news/fanuc-servo-motor-overheating-causes-prevention',
        permanent: true,
      },
    ];
  },

  // API 重写配置，开发环境代理到后端
  async rewrites() {
    const apiBase = process.env.NEXT_PUBLIC_API_BASE_URL || 'http://localhost:8080';

    return {
      beforeFiles: [
        {
          source: '/:indexnowKey([A-Za-z0-9_-]{8,128}).txt',
          destination: '/api/indexnow-key?key=:indexnowKey',
        },
      ],
      afterFiles: [
        // Serve /sitemap-products/:page.xml from an internal route without the ".xml" segment.
        // This avoids Next route segment edge cases and keeps the public URL stable.
        {
          source: '/sitemap-products/:page.xml',
          destination: '/sitemap-products/:page',
        },
        // When you run without an external Nginx (directly hitting Next on :3000),
        // proxy /uploads/* to the backend so uploaded images keep working.
        {
          source: '/uploads/:path*',
          destination: `${apiBase}/uploads/:path*`,
        },
        // Gallery thumbnails (/media-thumb/*) are generated and cached by the
        // backend. Proxy them too, otherwise the media library grid 404s.
        {
          source: '/media-thumb/:path*',
          destination: `${apiBase}/media-thumb/:path*`,
        },
        {
          source: '/api/:path*',
          destination: `${apiBase}/api/:path*`,
        },
      ],
    };
  },

  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: true,
  },

  async headers() {
    const securityHeaders = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
    ];
    const privateNoStore = [
      { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
      { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
    ];
    return [
      {
        source: '/(.*)',
        headers: securityHeaders,
      },
      {
        source: '/_next/static/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      {
        source: '/admin/:path*',
        headers: privateNoStore,
      },
      {
        source: '/account/:path*',
        headers: privateNoStore,
      },
      {
        source: '/checkout',
        headers: privateNoStore,
      },
      {
        source: '/cart',
        headers: privateNoStore,
      },
      {
        source: '/login',
        headers: privateNoStore,
      },
      {
        source: '/register',
        headers: privateNoStore,
      },
      {
        source: '/unsubscribe',
        headers: privateNoStore,
      },
      {
        source: '/orders/:path*',
        headers: privateNoStore,
      },
      {
        source: '/page-preview/:path*',
        headers: privateNoStore,
      },
      {
        source: '/:indexnowKey([A-Za-z0-9_-]{8,128}).txt',
        headers: [
          { key: 'Cache-Control', value: 'no-store, no-cache, must-revalidate, proxy-revalidate' },
          { key: 'Pragma', value: 'no-cache' },
          { key: 'Expires', value: '0' },
        ],
      },
      // SEO-friendly caching for static assets
      {
        source: '/images/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=31536000, immutable' },
        ],
      },
      // Allow CDN/ISR caching on product pages while keeping browsers revalidating
      {
        source: '/products/:path*',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, s-maxage=300, stale-while-revalidate=3600' },
        ],
      },
      // No cache for sitemaps to ensure fresh data
      {
        source: '/sitemap.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/sitemap-static.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/sitemap-categories.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/sitemap-products-index.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/sitemap-products/:page.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      {
        source: '/sitemap-news.xml',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400' },
        ],
      },
      // The admin visual-editor preview renders the signed-in admin's drafts:
      // it must never be stored by the browser or a shared cache.
      {
        source: '/homepage-preview',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store, max-age=0' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow, noarchive' },
        ],
      },
      // Short CDN cache for public storefront pages only (never admin/account/checkout/orders)
      {
        source: '/((?!api|_next|products|sitemap|homepage-preview|page-preview|images/|admin|account|cart|checkout|login|register|forgot-password|orders|uploads|media-thumb|unsubscribe).*)',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=300, s-maxage=300, stale-while-revalidate=86400' },
        ],
      },
    ];
  },

  images: {
    formats: ['image/avif', 'image/webp'],
    deviceSizes: [640, 750, 828, 1080, 1200],
    imageSizes: [64, 128, 256, 384],
    minimumCacheTTL: 604800,
    remotePatterns: [
      { protocol: 'https', hostname: 's2.loli.net' },
      { protocol: 'https', hostname: 'i.imgur.com' },
      { protocol: 'https', hostname: 'cdn.example.com' },
      { protocol: 'https', hostname: 'images.unsplash.com' },
      { protocol: 'https', hostname: 'via.placeholder.com' },
      { protocol: 'https', hostname: 'picsum.photos' },
      { protocol: 'http', hostname: 'localhost' },
      { protocol: 'http', hostname: '127.0.0.1' },
      { protocol: 'http', hostname: 'dz.yamatu.xyz' },
      { protocol: 'https', hostname: 'dz.yamatu.xyz' },
    ],
  },
};

export default nextConfig;
