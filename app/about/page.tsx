import { loadPublicClinicBundle } from '@/lib/public-data';
import { AboutView } from '@/components/public/AboutView';

export const dynamic = 'force-dynamic';

export default async function AboutPage() {
  const data = await loadPublicClinicBundle();
  return <AboutView data={data} />;
}
