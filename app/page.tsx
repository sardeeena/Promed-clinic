import { loadPublicClinicBundle } from '@/lib/public-data';
import { HomePageClient } from '@/components/HomePageClient';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const data = await loadPublicClinicBundle();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'MedicalClinic',
    name: 'Promed Clinics — عيادات بروميد التخصصية',
    address: {
      '@type': 'PostalAddress',
      streetAddress: data.contact.addressEn,
      addressLocality: 'Hurghada',
      addressRegion: 'Red Sea',
      addressCountry: 'EG',
    },
    telephone: data.contact.phonePrimary,
    email: data.contact.email,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <HomePageClient data={data} />
    </>
  );
}
