import { loadPublicClinicBundle } from '@/lib/public-data';
import { SpecialtiesView } from '@/components/public/SpecialtiesView';

export const dynamic = 'force-dynamic';

export default function SpecialtiesPage() {
  const data = loadPublicClinicBundle();
  return <SpecialtiesView data={data} />;
}
