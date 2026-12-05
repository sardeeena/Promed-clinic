import { loadPublicClinicBundle } from '@/lib/public-data';
import { ContactView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default async function ContactPage() {
  const data = await loadPublicClinicBundle();
  return <ContactView data={data} />;
}
