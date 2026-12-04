export const DEFAULT_PRODUCTION_SITE_URL = 'https://macho-memo.vercel.app';

export const SITE_NAME = 'マチョめも';
export const SITE_TITLE = 'マチョめも | 筋トレ記録・成長グラフ・部位バランス管理';
export const SITE_DESCRIPTION =
  'マチョめもは、日々の筋トレのセット記録からインターバルタイマー、推定1RM・総ボリュームの成長グラフ、部位バランス分析までシンプルに管理できる筋トレ記録Webアプリです。前回の記録引き継ぎやプレート換算にも対応し、トレーニングを快適にサポートします。';

export function normalizeSiteUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) {
    return null;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed);
  const candidate = hasScheme ? trimmed : `https://${trimmed}`;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    const normalizedPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${normalizedPath}`;
  } catch {
    return null;
  }
}

export function getSiteUrl(): string {
  return (
    normalizeSiteUrl(process.env.NEXT_PUBLIC_SITE_URL) ??
    normalizeSiteUrl(process.env.VERCEL_PROJECT_PRODUCTION_URL) ??
    DEFAULT_PRODUCTION_SITE_URL
  );
}

export function getGoogleSiteVerification(): string | undefined {
  return process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION?.trim() || undefined;
}
