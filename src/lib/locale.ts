// Reading the phone's locale tag. Tags can carry extensions after the language and region, e.g.
// "en-GB-u-hc-h23" (24-hour clock) or "de-DE-u-ca-gregory-nu-latn", so the last part is not
// always the region, and the whole tag can be long.

/** The tag without extensions or private-use parts: "en-GB-u-hc-h23" → "en-GB". */
export function baseLocale(tag: string): string {
  const parts = tag.split(/[-_]/).filter(Boolean);
  const singleton = parts.findIndex((p, i) => i > 0 && p.length === 1);
  return (singleton === -1 ? parts : parts.slice(0, singleton)).join('-');
}

/** The region in a locale tag, upper-cased ("GB", "419"), or null when it has none: "en-GB-u-fw-mon" → "GB". */
export function localeRegion(tag: string): string | null {
  const [, ...rest] = baseLocale(tag).split('-');
  const region = rest.find((p) => /^([A-Za-z]{2}|\d{3})$/.test(p));
  return region ? region.toUpperCase() : null;
}

// Every country that pays in euros: the euro area (Croatia since 2023, Bulgaria since 2026), and the
// countries that use it without being members.
const EURO_REGIONS = [
  'AT', 'BE', 'BG', 'CY', 'DE', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PT', 'SI', 'SK',
  'AD', 'MC', 'ME', 'SM', 'VA', 'XK',
];

const REGION_CURRENCY: Record<string, string> = {
  US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', IN: 'INR', JP: 'JPY', MX: 'MXN', BR: 'BRL', NG: 'NGN', ZA: 'ZAR', PH: 'PHP',
  ...Object.fromEntries(EURO_REGIONS.map((r) => [r, 'EUR'])),
};

/**
 * The currency onboarding starts on for a locale tag: "de-AT" → EUR, "en-GB" → GBP, USD when unsure.
 * A tag with no region ("de") falls back to its language, as it always has.
 */
export function currencyForLocale(tag: string): string {
  const region = localeRegion(tag) ?? tag.split(/[-_]/)[0]?.toUpperCase();
  return (region && REGION_CURRENCY[region]) || 'USD';
}

/** The phone's locale, short enough for the AI request (it allows 35 characters). */
export function requestLocale(tag: string | undefined): string {
  const base = baseLocale(tag ?? '');
  return base && base.length <= 35 ? base : 'en-US';
}
