import { loadPublicClinicBundle } from '@/lib/public-data';
import { AboutView } from '@/components/public/AboutView';

export const dynamic = 'force-dynamic';

export default function AboutPage() {
  const data = loadPublicClinicBundle();
  return <AboutView data={data} />;
}
