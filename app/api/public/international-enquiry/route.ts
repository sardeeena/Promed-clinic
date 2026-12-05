import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getDb } from '@/lib/db/connection';
import { checkRateLimit } from '@/lib/auth/crypto';
import { recordAuditLog } from '@/lib/audit';

const EnquirySchema = z.object({
  patientName: z.string().min(2).max(140),
  nationality: z.string().min(2).max(80),
  phoneWhatsapp: z.string().min(6).max(40),
  email: z.string().email().max(180),
  preferredLanguage: z.enum(['en', 'ar']).default('en'),
  specialtyInterest: z.string().max(120).optional(),
  hasTravelInsurance: z.boolean().default(false),
  insurerName: z.string().max(120).optional(),
  policyNumber: z.string().max(120).optional(),
  requestedDates: z.string().max(120).optional(),
  message: z.string().min(5).max(1500),
});

export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-forwarded-for') ?? 'local';
  if (!checkRateLimit(`intl:${ip}`, 10, 60_000)) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const parsed = EnquirySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid enquiry details', issues: parsed.error.issues }, { status: 400 });
  }

  const db = getDb();
  const d = parsed.data;
  const seq = (db.prepare('SELECT COUNT(*) as cnt FROM international_enquiries').get() as { cnt: number }).cnt + 1;
  const referenceCode = `INT-${new Date().getFullYear()}-${String(seq).padStart(4, '0')}-${crypto
    .randomBytes(2)
    .toString('hex')
    .toUpperCase()}`;

  const res = db
    .prepare(
      `INSERT INTO international_enquiries (reference_code, patient_name, nationality, phone_whatsapp, email, preferred_language, specialty_interest, has_travel_insurance, insurer_name, policy_number, requested_dates, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      referenceCode,
      d.patientName.trim(),
      d.nationality.trim(),
      d.phoneWhatsapp.trim(),
      d.email.trim().toLowerCase(),
      d.preferredLanguage,
      d.specialtyInterest?.trim() || null,
      d.hasTravelInsurance ? 1 : 0,
      d.insurerName?.trim() || null,
      d.policyNumber?.trim() || null,
      d.requestedDates?.trim() || null,
      d.message.trim()
    );

  recordAuditLog(db, {
    userEmail: d.email.trim().toLowerCase(),
    userRole: 'public_international_visitor',
    action: 'INTERNATIONAL_ENQUIRY_CREATED',
    entityType: 'international_enquiry',
    entityId: Number(res.lastInsertRowid),
    summary: `International enquiry ${referenceCode} received (${d.nationality}).`,
    ipAddress: ip,
  });

  return NextResponse.json({ referenceCode, status: 'new' }, { status: 201 });
}
