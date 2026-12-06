import type { NextRequest } from 'next/server';
import { getSupabaseAdminClient } from '@/lib/supabase/admin';
import { authenticateRequest, hasPermission } from '@/lib/auth/rbac';
import { getCairoTodayIso, getDayOfWeekFromIsoDate, normalizeHHMM } from '@/lib/domain/booking';
import { computeOutstandingBalance } from '@/lib/domain/finance';
import { handleApiError, jsonNoStore } from '@/lib/security';

function toCairoIsoDate(ts: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(ts));
}

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth) return jsonNoStore({ error: 'Unauthorized' }, { status: 401 });
    if (!hasPermission(auth.user, 'dashboard:view')) {
      return jsonNoStore({ error: 'Forbidden' }, { status: 403 });
    }

    const admin = getSupabaseAdminClient();
    const today = getCairoTodayIso();
    const dow = getDayOfWeekFromIsoDate(today);
    const isDoctorScoped = auth.user.role_code === 'doctor' && Boolean(auth.user.doctor_id);

    let todayApptsQuery = admin
      .from('appointments')
      .select(
        `id, reference_code, appointment_date, start_time, end_time, status, patient_id, doctor_id,
         patients!inner(id, patient_number, full_name, phone),
         doctors!inner(display_name_en, display_name_ar),
         specialties!inner(name_en, name_ar),
         waiting_list_entries(queue_number, priority, status)`
      )
      .eq('appointment_date', today)
      .order('start_time', { ascending: true });

    let upcomingQuery = admin
      .from('appointments')
      .select('id', { count: 'exact', head: true })
      .gt('appointment_date', today)
      .in('status', ['requested', 'confirmed']);

    if (isDoctorScoped && auth.user.doctor_id) {
      todayApptsQuery = todayApptsQuery.eq('doctor_id', auth.user.doctor_id);
      upcomingQuery = upcomingQuery.eq('doctor_id', auth.user.doctor_id);
    }

    const [
      { data: todayApptRows },
      { count: upcomingCount },
      { count: totalPatients },
      { data: recentPatients },
      { data: schedulesToday },
      { data: specRows },
      { data: leavesToday },
      { count: pendingConfirmSettingsCount },
    ] = await Promise.all([
      todayApptsQuery,
      upcomingQuery,
      admin.from('patients').select('id', { count: 'exact', head: true }).is('archived_at', null),
      admin
        .from('patients')
        .select('id, created_at')
        .is('archived_at', null)
        .gte('created_at', new Date(Date.now() - 48 * 3600 * 1000).toISOString()),
      admin
        .from('doctor_schedules')
        .select(
          `doctor_id, start_time, end_time,
           doctors!inner(id, specialty_id, display_name_en, display_name_ar, is_active)`
        )
        .eq('day_of_week', dow)
        .eq('is_active', true),
      admin.from('specialties').select('id, name_en, name_ar'),
      admin
        .from('doctor_leaves')
        .select('doctor_id')
        .lte('start_date', today)
        .gte('end_date', today),
      admin
        .from('system_settings')
        .select('key', { count: 'exact', head: true })
        .eq('verification_status', 'pending_confirmation'),
    ]);

    const specMap = new Map((specRows ?? []).map((s) => [s.id, { name_en: s.name_en, name_ar: s.name_ar }]));
    const leaveDocIds = new Set((leavesToday ?? []).map((l) => l.doctor_id));
    const availableDoctorsToday = (schedulesToday ?? [])
      .filter((row) => {
        const d = row.doctors as unknown as { is_active: boolean };
        return Boolean(d?.is_active);
      })
      .map((row) => {
        const d = row.doctors as unknown as {
          id: string;
          specialty_id: string;
          display_name_en: string;
          display_name_ar: string;
        };
        const sp = specMap.get(d.specialty_id) ?? { name_en: '', name_ar: '' };
        return {
          id: d.id,
          display_name_en: d.display_name_en,
          display_name_ar: d.display_name_ar,
          specialty_en: sp.name_en,
          specialty_ar: sp.name_ar,
          start_time: normalizeHHMM(String(row.start_time)),
          end_time: normalizeHHMM(String(row.end_time)),
          on_leave: leaveDocIds.has(d.id),
        };
      });

    const todayAppointments = (todayApptRows ?? []).map((a) => {
      const p = a.patients as unknown as { id: string; patient_number: string; full_name: string; phone: string };
      const d = a.doctors as unknown as { display_name_en: string; display_name_ar: string };
      const s = a.specialties as unknown as { name_en: string; name_ar: string };
      const wArr = Array.isArray(a.waiting_list_entries)
        ? a.waiting_list_entries
        : a.waiting_list_entries
        ? [a.waiting_list_entries]
        : [];
      const w = wArr[0] as { queue_number?: number; priority?: string; status?: string } | undefined;

      return {
        id: a.id,
        reference_code: a.reference_code,
        appointment_date: a.appointment_date,
        start_time: normalizeHHMM(String(a.start_time)),
        end_time: normalizeHHMM(String(a.end_time)),
        status: a.status,
        patient_id: p.id,
        patient_number: p.patient_number,
        patient_name: p.full_name,
        patient_phone: p.phone,
        doctor_en: d.display_name_en,
        doctor_ar: d.display_name_ar,
        specialty_en: s.name_en,
        specialty_ar: s.name_ar,
        queue_number: w?.queue_number ?? null,
        queue_priority: w?.priority ?? null,
        queue_status: w?.status ?? null,
      };
    });

    const newPatientsToday = (recentPatients ?? []).filter((p) => toCairoIsoDate(p.created_at) === today).length;
    const waitingCount = todayAppointments.filter((a) => a.status === 'checked_in' || a.status === 'waiting').length;
    const completedToday = todayAppointments.filter((a) => a.status === 'completed').length;
    const cancelledToday = todayAppointments.filter((a) => a.status === 'cancelled').length;

    let dailyRevenuePiastres = 0;
    let outstandingBalancePiastres = 0;
    if (hasPermission(auth.user, 'billing:read')) {
      const [{ data: recentPayments }, { data: openInvoices }] = await Promise.all([
        admin
          .from('payments')
          .select('amount_piastres, paid_at')
          .eq('currency', 'EGP')
          .gte('paid_at', new Date(Date.now() - 48 * 3600 * 1000).toISOString()),
        admin
          .from('invoices')
          .select('total_piastres, paid_piastres, refunded_piastres')
          .in('status', ['issued', 'partially_paid'])
          .eq('currency', 'EGP'),
      ]);

      dailyRevenuePiastres = (recentPayments ?? [])
        .filter((p) => toCairoIsoDate(p.paid_at) === today)
        .reduce((sum, p) => sum + Number(p.amount_piastres ?? 0), 0);

      outstandingBalancePiastres = (openInvoices ?? []).reduce(
        (sum, inv) =>
          sum +
          computeOutstandingBalance(
            Number(inv.total_piastres ?? 0),
            Number(inv.paid_piastres ?? 0),
            Number(inv.refunded_piastres ?? 0)
          ),
        0
      );
    }

    let pendingClaimsCount = 0;
    let newInternationalEnquiries = 0;
    if (hasPermission(auth.user, 'insurance:read') || hasPermission(auth.user, 'international:manage')) {
      const [{ count: claimsCnt }, { count: intlCnt }] = await Promise.all([
        admin
          .from('insurance_claims')
          .select('id', { count: 'exact', head: true })
          .in('status', ['draft', 'ready_for_submission', 'submitted', 'under_review', 'partially_approved']),
        admin
          .from('international_enquiries')
          .select('id', { count: 'exact', head: true })
          .in('status', ['new', 'collecting_docs', 'eligibility_pending']),
      ]);
      pendingClaimsCount = claimsCnt ?? 0;
      newInternationalEnquiries = intlCnt ?? 0;
    }

    let unreviewedLabsCount = 0;
    if (hasPermission(auth.user, 'emr:read')) {
      let labQ = admin
        .from('laboratory_orders')
        .select('id', { count: 'exact', head: true })
        .eq('status', 'result_entered');
      if (isDoctorScoped && auth.user.doctor_id) {
        labQ = labQ.eq('doctor_id', auth.user.doctor_id);
      }
      const { count } = await labQ;
      unreviewedLabsCount = count ?? 0;
    }

    return jsonNoStore({
      today,
      kpis: {
        todayAppointments: todayAppointments.length,
        upcomingAppointments: upcomingCount ?? 0,
        waitingPatients: waitingCount,
        completedConsultations: completedToday,
        cancelledAppointments: cancelledToday,
        newPatientsToday,
        totalPatients: totalPatients ?? 0,
        dailyRevenuePiastres,
        outstandingBalancePiastres,
        pendingClaimsCount,
        newInternationalEnquiries,
      },
      alerts: {
        pendingConfirmSettingsCount: pendingConfirmSettingsCount ?? 0,
        unreviewedLabsCount,
        newInternationalEnquiries,
      },
      availableDoctorsToday,
      todayAppointments,
    });
  } catch (err) {
    return handleApiError(err, 'Unable to load dashboard metrics');
  }
}
