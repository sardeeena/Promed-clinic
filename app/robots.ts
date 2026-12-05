import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.APP_URL?.replace(/\/$/, '') || 'https://promedclinics.com';
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: ['/portal', '/portal/*', '/patient-portal', '/api/portal/*', '/api/attachments/*'],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
