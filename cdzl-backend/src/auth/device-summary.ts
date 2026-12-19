/** Display labels only; never use these client-provided hints for authorization. */
export function deviceSummary(userAgent?: string | null) {
  const ua = typeof userAgent === 'string' ? userAgent.slice(0, 512) : '';
  const browser = browserRules.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
  const os = platformRules.find(([pattern]) => pattern.test(ua))?.[1] ?? null;
  return { browser, os };
}

type Rule = readonly [RegExp, string];
const browserRules: readonly Rule[] = [
  [/\b(?:Edg|EdgA|EdgiOS|Edge)\//i, 'Edge'],
  [/\b(?:OPR|Opera)\//i, 'Opera'],
  [/\bSamsungBrowser\//i, 'Samsung Internet'],
  [/\b(?:Firefox|FxiOS)\//i, 'Firefox'],
  [/\b(?:Chrome|CriOS)\//i, 'Chrome'],
  [/\bVersion\/[^ ]+.*\bSafari\//i, 'Safari'],
];
const platformRules: readonly Rule[] = [
  [/\biPad\b|\bMacintosh\b.*\bMobile\//i, 'iPadOS'],
  [/\b(?:iPhone|iPod)\b/i, 'iOS'],
  [/\bAndroid\b/i, 'Android'],
  [/\bWindows\b/i, 'Windows'],
  [/\bCrOS\b/i, 'ChromeOS'],
  [/\b(?:Macintosh|Mac OS X)\b/i, 'macOS'],
  [/\bLinux\b/i, 'Linux'],
];
