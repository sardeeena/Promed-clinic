export interface PublicBookingDoctor {
  is_active: boolean | null;
  is_verified_profile: boolean | null;
  is_publicly_listed: boolean | null;
}

/**
 * Public appointment endpoints may only expose/book a doctor whose profile is
 * active, explicitly verified by clinic staff, and explicitly public.
 */
export function isPubliclyBookableDoctor(
  doctor: PublicBookingDoctor | null | undefined
): boolean {
  if (!doctor) return false;
  return (
    doctor.is_active === true &&
    doctor.is_verified_profile === true &&
    doctor.is_publicly_listed === true
  );
}
