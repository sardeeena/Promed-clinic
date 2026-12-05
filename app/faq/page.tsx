import { loadPublicClinicBundle } from '@/lib/public-data';
import { FaqView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default function FaqPage() {
  const data = loadPublicClinicBundle();
  return <FaqView data={data} />;
}
