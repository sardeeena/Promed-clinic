import { loadPublicClinicBundle } from '@/lib/public-data';
import { ArticlesView } from '@/components/public/SecondaryPages';

export const dynamic = 'force-dynamic';

export default async function ArticlesPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const sp = await searchParams;
  const data = await loadPublicClinicBundle();
  return <ArticlesView data={data} selectedSlug={sp.slug} />;
}
