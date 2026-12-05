import { loadPublicClinicBundle } from '@/lib/public-data';
import { FaqView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default async function FaqPage() {
  const data = await loadPublicClinicBundle();
  return <FaqView data={data} />;
}
