import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { ensureBaselineCatalogSeeded } from '@/lib/supabase/bootstrap-catalog';
import { createSupabaseAnonClient } from '@/lib/supabase/server';
import { hasSupabasePublicConfig, hasSupabaseServerConfig } from '@/lib/supabase/config';
import { getCairoTodayIso, getDoctorAvailableSlots } from '@/lib/domain/booking';
import { findBaselineDoctor, getPreviewDoctorAvailableSlots } from '@/lib/preview-booking-store';
import { handleApiError } from '@/lib/security';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: NextRequest) {
  try {
    const doctorId = req.nextUrl.searchParams.get('doctorId')?.trim() || '';
    const dateParam = req.nextUrl.searchParams.get('date')?.trim() || getCairoTodayIso();

    if (!UUID_REGEX.test(doctorId)) {
      return NextResponse.json({ error: 'Valid doctorId UUID is required' }, { status: 400 });
    }

    if (!hasSupabasePublicConfig()) {
      const baselineDoc = findBaselineDoctor(doctorId);
      if (!baselineDoc) {
        return NextResponse.json({ error: 'Doctor not found or inactive' }, { status: 404 });
      }
      const slots = getPreviewDoctorAvailableSlots(doctorId, dateParam);
      return NextResponse.json({
        doctorId,
        date: dateParam,
        timezone: 'Africa/Cairo',
        previewMode: true,
        slots,
      });
    }

    const supabase = createSupabaseAnonClient();
    let { data: doc } = await supabase
      .from('doctors')
      .select('id, is_active')
      .eq('id', doctorId)
      .maybeSingle();

    if ((!doc || !doc.is_active) && hasSupabaseServerConfig() && findBaselineDoctor(doctorId)) {
      const seeded = await ensureBaselineCatalogSeeded({ forceCheck: true });
      if (seeded) {
        ({ data: doc } = await supabase
          .from('doctors')
          .select('id, is_active')
          .eq('id', doctorId)
          .maybeSingle());
      }
    }

    if (!doc || !doc.is_active) {
      return NextResponse.json({ error: 'Doctor not found or inactive' }, { status: 404 });
    }

    const slotClient = hasSupabaseServerConfig() ? getSupabaseAdminClient() : supabase;
    const slots = await getDoctorAvailableSlots(slotClient, doctorId, dateParam);
    return NextResponse.json({ doctorId, date: dateParam, timezone: 'Africa/Cairo', slots });
  } catch (err) {
    return handleApiError(err, 'Unable to check availability');
  }
}
