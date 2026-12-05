import { NextResponse } from 'next/server';
import { loadPublicClinicBundle } from '@/lib/public-data';
import { handleApiError } from '@/lib/security';

export async function GET() {
  try {
    const bundle = await loadPublicClinicBundle();
    return NextResponse.json(bundle);
  } catch (err) {
    return handleApiError(err, 'Unable to load clinic catalog');
  }
}
