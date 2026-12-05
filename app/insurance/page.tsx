import { loadPublicClinicBundle } from '@/lib/public-data';
import { InsurancePublicView } from '@/components/public/InsurancePublicView';

export const dynamic = 'force-dynamic';

export default async function InsurancePage() {
  const data = await loadPublicClinicBundle();
  return <InsurancePublicView data={data} />;
}
