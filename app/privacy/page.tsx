import { loadPublicClinicBundle } from '@/lib/public-data';
import { LegalOrPatientInfoView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default async function PrivacyPage() {
  const data = await loadPublicClinicBundle();
  return <LegalOrPatientInfoView data={data} kind="privacy" />;
}
