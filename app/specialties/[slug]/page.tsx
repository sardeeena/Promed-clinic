import { loadPublicClinicBundle } from '@/lib/public-data';
import { SpecialtiesView } from '@/components/public/SpecialtiesView';

export const dynamic = 'force-dynamic';

export default async function SpecialtyDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const data = await loadPublicClinicBundle();
  return <SpecialtiesView data={data} slug={slug} />;
}
