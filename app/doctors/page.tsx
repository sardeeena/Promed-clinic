import { loadPublicClinicBundle } from '@/lib/public-data';
import { DoctorsView } from '@/components/public/DoctorsView';

export const dynamic = 'force-dynamic';

export default async function DoctorsPage() {
  const data = await loadPublicClinicBundle();
  return <DoctorsView data={data} />;
}
