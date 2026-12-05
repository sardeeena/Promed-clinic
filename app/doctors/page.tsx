import { loadPublicClinicBundle } from '@/lib/public-data';
import { DoctorsView } from '@/components/public/DoctorsView';

export const dynamic = 'force-dynamic';

export default function DoctorsPage() {
  const data = loadPublicClinicBundle();
  return <DoctorsView data={data} />;
}
