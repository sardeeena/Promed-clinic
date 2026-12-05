import { loadPublicClinicBundle } from '@/lib/public-data';
import { LegalOrPatientInfoView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default function PatientInfoPage() {
  const data = loadPublicClinicBundle();
  return <LegalOrPatientInfoView data={data} kind="patient-info" />;
}
