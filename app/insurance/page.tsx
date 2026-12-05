import { loadPublicClinicBundle } from '@/lib/public-data';
import { InsurancePublicView } from '@/components/public/InsurancePublicView';

export const dynamic = 'force-dynamic';

export default function InsurancePage() {
  const data = loadPublicClinicBundle();
  return <InsurancePublicView data={data} />;
}
