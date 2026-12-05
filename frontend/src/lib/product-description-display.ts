import type { Product } from '@/types';
import { formatCurrency, hasProductPrice } from '@/lib/utils';
import { stripDuplicateGeneratedSections } from '@/lib/product-description';

// Single source for the description text the product page shows. The server
// renders it to Markdown HTML (so react-markdown never ships to the browser);
// the client recomputes it only to check that the server copy still matches.
function fallbackDescription(product: Product): string {
  const categoryName = product.category?.name || 'Part';
  const brandName = (product.brand || '').trim();
  const sku = product.sku || '';
  const price = hasProductPrice(product) ? formatCurrency(product.price) : '';
  const stockText = product.stock_quantity && product.stock_quantity > 0 ? 'In stock and ready to ship.' : 'Available for order with fast handling.';
  const templates: Record<string, string> = {
    'Power Supply': `${brandName ? brandName + ' ' : ''}${sku} Power Supply Unit delivers reliable power for CNC systems. Industrial-grade design with short-circuit protection and status indicators. ${stockText} ${price ? `Priced at ${price}.` : ''}`,
    'Servo': `${brandName ? brandName + ' ' : ''}${sku} Servo component provides precise motion control with advanced feedback and fault diagnostics. Ideal for high-precision CNC applications. ${stockText} ${price ? `Current price: ${price}.` : ''}`,
    'Motor': `${brandName ? brandName + ' ' : ''}${sku} Motor ensures high-efficiency performance and stable torque for continuous operation in demanding environments. ${stockText}`,
    'Interface': `${brandName ? brandName + ' ' : ''}${sku} Interface Board ensures robust signal processing and EMI protection, enabling reliable communication in automation systems. ${stockText}`,
    'PCB': `${brandName ? brandName + ' ' : ''}${sku} Control PCB for CNC systems, engineered for reliability and long service life. ${stockText}`,
  };
  const key = Object.keys(templates).find((k) => categoryName.toLowerCase().includes(k.toLowerCase()));
  return key ? templates[key] : `${brandName ? brandName + ' ' : ''}${sku} ${categoryName} for CNC and industrial automation. ${stockText}`;
}

export function buildDisplayedProductDescription(product: Product): string {
  const raw = product.description && product.description.trim().length > 0
    ? product.description
    : fallbackDescription(product);
  // Legacy generated copy repeated facts that already have their own sections.
  // Strip those blocks here so an old product stops showing them twice; the
  // stored description is never modified.
  return stripDuplicateGeneratedSections(raw, {
    hasSpecifications: true,
    hasCompatibility: true,
  });
}

// Short fingerprint (FNV-1a + length) so the client can tell whether the
// server-rendered description still matches the product it is showing.
export function descriptionFingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(36)}-${text.length.toString(36)}`;
}
