import { loadPublicClinicBundle } from '@/lib/public-data';
import { AppointmentsPageView } from '@/components/public/AppointmentsPageView';

export const dynamic = 'force-dynamic';

export default async function AppointmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ specialty?: string; doctor?: string }>;
}) {
  const sp = await searchParams;
  const data = loadPublicClinicBundle();
  return (
    <AppointmentsPageView
      data={data}
      initialSpecialtyId={sp.specialty ? Number(sp.specialty) : undefined}
      initialDoctorId={sp.doctor ? Number(sp.doctor) : undefined}
    />
  );
}
