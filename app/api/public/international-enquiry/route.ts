import crypto from 'node:crypto';
import { NextRequest } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { consumeRateLimit, getClientIp, handleApiError, jsonNoStore } from '@/lib/security';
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
  try {
    const ip = getClientIp(req);
    const allowed = await consumeRateLimit({
      key: `intl:${ip}`,
      limit: 10,
      windowSeconds: 60,
    });
    if (!allowed) {
      return jsonNoStore({ error: 'Too many requests' }, { status: 429 });
    }

    const parsed = EnquirySchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) {
      return jsonNoStore(
        { error: 'Invalid enquiry details', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdminClient();
    const d = parsed.data;
    const referenceCode = `INT-${new Date().getFullYear()}-${crypto
      .randomBytes(3)
      .toString('hex')
      .toUpperCase()}`;

    const { data: inserted, error } = await admin
      .from('international_enquiries')
      .insert({
        reference_code: referenceCode,
        patient_name: d.patientName.trim(),
        nationality: d.nationality.trim(),
        phone_whatsapp: d.phoneWhatsapp.trim(),
        email: d.email.trim().toLowerCase(),
        preferred_language: d.preferredLanguage,
        specialty_interest: d.specialtyInterest?.trim() || null,
        has_travel_insurance: d.hasTravelInsurance,
        insurer_name: d.insurerName?.trim() || null,
        policy_number: d.policyNumber?.trim() || null,
        requested_dates: d.requestedDates?.trim() || null,
        message: d.message.trim(),
      })
      .select('id, reference_code, status')
      .single();

    if (error || !inserted) {
      throw new Error(error?.message || 'Unable to submit international enquiry');
    }

    await recordAuditLog({
      userEmail: d.email.trim().toLowerCase(),
      userRole: 'public_international_visitor',
      action: 'INTERNATIONAL_ENQUIRY_CREATED',
      entityType: 'international_enquiry',
      entityId: inserted.id,
      summary: `International enquiry ${referenceCode} received (${d.nationality}).`,
      ipAddress: ip,
    });

    return jsonNoStore({ referenceCode: inserted.reference_code, status: inserted.status }, { status: 201 });
  } catch (err) {
    return handleApiError(err, 'Unable to submit enquiry');
  }
}
