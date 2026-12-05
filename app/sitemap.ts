import type { MetadataRoute } from 'next';
import { getDb } from '@/lib/db/connection';

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || 'https://promedclinics.com';
  const db = getDb();
  const specialties = db
    .prepare('SELECT slug FROM specialties WHERE is_active = 1')
    .all() as Array<{ slug: string }>;
  const articles = db
    .prepare('SELECT slug, updated_at FROM articles WHERE is_published = 1')
    .all() as Array<{ slug: string; updated_at: string }>;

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
    ...specialties.map((sp) => ({
      url: `${baseUrl}/specialties/${sp.slug}`,
      lastModified: new Date(),
      changeFrequency: 'weekly' as const,
      priority: 0.7,
    })),
    ...articles.map((art) => ({
      url: `${baseUrl}/articles?slug=${art.slug}`,
      lastModified: new Date(art.updated_at),
      changeFrequency: 'monthly' as const,
      priority: 0.6,
    })),
  ];
}
