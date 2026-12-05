import { loadPublicClinicBundle } from '@/lib/public-data';
import { SpecialtiesView } from '@/components/public/SpecialtiesView';

export const dynamic = 'force-dynamic';

export default async function SpecialtiesPage() {
  const data = await loadPublicClinicBundle();
  return <SpecialtiesView data={data} />;
}
