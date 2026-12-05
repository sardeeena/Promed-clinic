import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db/connection';
import { getCairoTodayIso, getDoctorAvailableSlots } from '@/lib/domain/booking';

export async function GET(req: NextRequest) {
  const db = getDb();
  const doctorIdParam = req.nextUrl.searchParams.get('doctorId');
  const dateParam = req.nextUrl.searchParams.get('date') || getCairoTodayIso();

  const doctorId = Number(doctorIdParam);
  if (!Number.isInteger(doctorId) || doctorId <= 0) {
    return NextResponse.json({ error: 'Valid doctorId is required' }, { status: 400 });
  }

  const doc = db
    .prepare('SELECT id, is_active FROM doctors WHERE id = ?')
    .get(doctorId) as { id: number; is_active: number } | undefined;
  if (!doc || !doc.is_active) {
    return NextResponse.json({ error: 'Doctor not found or inactive' }, { status: 404 });
  }

  const slots = getDoctorAvailableSlots(db, doctorId, dateParam);
  return NextResponse.json({ doctorId, date: dateParam, timezone: 'Africa/Cairo', slots });
}
