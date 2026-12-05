import type { MetadataRoute } from 'next';
import { loadPublicClinicBundle } from '@/lib/public-data';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || 'https://promedclinics.com';
  const bundle = await loadPublicClinicBundle();

  const staticRoutes = [
    '',
    '/about',
    '/doctors',
    '/specialties',
    '/appointments',
    '/insurance',
    '/articles',
    '/faq',
    '/contact',
    '/patient-info',
    '/privacy',
    '/terms',
  ];

  return [
    ...staticRoutes.map((route) => ({
      url: `${baseUrl}${route}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: route === '' ? 1.0 : 0.8,
    })),
    ...bundle.specialties.map((sp) => ({
      url: `${baseUrl}/specialties/${sp.slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...bundle.articles.map((art) => ({
      url: `${baseUrl}/articles?slug=${art.slug}`,
      lastModified: new Date(art.published_at || Date.now()),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
