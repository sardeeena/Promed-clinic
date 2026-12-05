import { loadPublicClinicBundle } from '@/lib/public-data';
import { ContactView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default function ContactPage() {
  const data = loadPublicClinicBundle();
  return <ContactView data={data} />;
}
