import { loadPublicClinicBundle } from '@/lib/public-data';
import { DoctorsView } from '@/components/public/DoctorsView';

export const dynamic = 'force-dynamic';

export default async function DoctorDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const data = loadPublicClinicBundle();
  return <DoctorsView data={data} selectedDoctorId={Number(id)} />;
}
