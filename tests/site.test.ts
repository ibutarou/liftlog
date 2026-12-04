import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import robots from '@/app/robots';
import sitemap from '@/app/sitemap';
import {
  DEFAULT_PRODUCTION_SITE_URL,
  getGoogleSiteVerification,
  getSiteUrl,
  normalizeSiteUrl,
  SITE_DESCRIPTION,
  SITE_NAME,
  SITE_TITLE,
} from '@/lib/site';

describe('site SEO helpers and metadata routes', () => {
  const savedEnv: Record<string, string | undefined> = {};
  const envKeys = [
    'NEXT_PUBLIC_SITE_URL',
    'VERCEL_PROJECT_PRODUCTION_URL',
    'NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION',
  ] as const;

  beforeEach(() => {
    for (const key of envKeys) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
  });

  afterEach(() => {
    for (const key of envKeys) {
      const value = savedEnv[key];
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
  });

  it('defines SEO title starting with app name and description within 100-140 chars', () => {
    expect(SITE_TITLE.startsWith(SITE_NAME)).toBe(true);
    expect(SITE_DESCRIPTION.length).toBeGreaterThanOrEqual(100);
    expect(SITE_DESCRIPTION.length).toBeLessThanOrEqual(140);
  });

  it('normalizes site URLs and rejects invalid or unsupported schemes', () => {
    expect(normalizeSiteUrl(undefined)).toBeNull();
    expect(normalizeSiteUrl('   ')).toBeNull();
    expect(normalizeSiteUrl('ftp://example.com')).toBeNull();
    expect(normalizeSiteUrl('https://[::1')).toBeNull();
    expect(normalizeSiteUrl('example.com/')).toBe('https://example.com');
    expect(normalizeSiteUrl('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(normalizeSiteUrl('https://example.com/app///')).toBe('https://example.com/app');
  });

  it('resolves getSiteUrl from NEXT_PUBLIC_SITE_URL, VERCEL_PROJECT_PRODUCTION_URL, or fallback', () => {
    expect(getSiteUrl()).toBe(DEFAULT_PRODUCTION_SITE_URL);

    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'machomemo.vercel.app/';
    expect(getSiteUrl()).toBe('https://machomemo.vercel.app');

    process.env.NEXT_PUBLIC_SITE_URL = 'http://localhost:3000/';
    expect(getSiteUrl()).toBe('http://localhost:3000');

    process.env.NEXT_PUBLIC_SITE_URL = 'https://custom.example.com/sub/';
    expect(getSiteUrl()).toBe('https://custom.example.com/sub');

    process.env.NEXT_PUBLIC_SITE_URL = '   ';
    process.env.VERCEL_PROJECT_PRODUCTION_URL = 'ftp://invalid.example.com';
    expect(getSiteUrl()).toBe(DEFAULT_PRODUCTION_SITE_URL);
  });

  it('returns trimmed Google site verification token or undefined when unset/blank', () => {
    expect(getGoogleSiteVerification()).toBeUndefined();

    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION = '   ';
    expect(getGoogleSiteVerification()).toBeUndefined();

    process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION = '  abc123token  ';
    expect(getGoogleSiteVerification()).toBe('abc123token');
  });

  it('generates robots.txt metadata pointing to the resolved sitemap', () => {
    expect(robots()).toEqual({
      rules: {
        userAgent: '*',
        allow: '/',
      },
      sitemap: `${DEFAULT_PRODUCTION_SITE_URL}/sitemap.xml`,
    });

    process.env.NEXT_PUBLIC_SITE_URL = 'https://machomemo.example.com/';
    expect(robots()).toEqual({
      rules: {
        userAgent: '*',
        allow: '/',
      },
      sitemap: 'https://machomemo.example.com/sitemap.xml',
    });
  });

  it('generates sitemap.xml entries for the top page using the resolved site URL', () => {
    const defaultEntries = sitemap();
    expect(defaultEntries).toHaveLength(1);
    expect(defaultEntries[0]).toMatchObject({
      url: DEFAULT_PRODUCTION_SITE_URL,
      changeFrequency: 'weekly',
      priority: 1,
    });
    expect(defaultEntries[0]?.lastModified).toBeInstanceOf(Date);

    process.env.NEXT_PUBLIC_SITE_URL = 'https://machomemo.example.com/';
    const customEntries = sitemap();
    expect(customEntries).toHaveLength(1);
    expect(customEntries[0]?.url).toBe('https://machomemo.example.com');
  });
});
