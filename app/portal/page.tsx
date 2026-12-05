'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/components/AppProviders';
import { PortalShell, type PortalSection } from '@/components/portal/PortalShell';
import { DashboardModule } from '@/components/portal/DashboardModule';
import { ReceptionModule } from '@/components/portal/ReceptionModule';
import { PatientsModule } from '@/components/portal/PatientsModule';
import { EmrModule } from '@/components/portal/EmrModule';
import { DoctorsModule } from '@/components/portal/DoctorsModule';
import { FinanceModule } from '@/components/portal/FinanceModule';
import { InsuranceModule } from '@/components/portal/InsuranceModule';
import { AdminModule, NotificationsModule } from '@/components/portal/NotificationsAndAdminModule';

export default function PortalPage() {
  const router = useRouter();
  const { user, authLoading } = useAuth();

  const defaultSection = useMemo<PortalSection>(() => {
    if (!user) return 'dashboard';
    if (user.role_code === 'receptionist') return 'reception';
    if (user.role_code === 'doctor') return 'emr';
    if (user.role_code === 'accountant') return 'finance';
    if (user.role_code === 'insurance_coordinator') return 'insurance';
    return 'dashboard';
  }, [user]);

  const [selectedSection, setSelectedSection] = useState<PortalSection | null>(null);
  const section = selectedSection ?? defaultSection;
  const setSection = (s: PortalSection) => setSelectedSection(s);

  useEffect(() => {
    if (!authLoading && (!user || user.role_code === 'patient')) {
      router.replace('/portal/login');
    }
  }, [authLoading, user, router]);

  if (authLoading || !user || user.role_code === 'patient') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F4F1FA] text-xs font-bold text-[#441A8D]">
        {authLoading ? 'Verifying session...' : 'Redirecting to staff sign-in...'}
      </div>
    );
  }

  return (
    <PortalShell activeSection={section} onSelectSection={setSection}>
      {section === 'dashboard' && <DashboardModule onNavigate={(s) => setSection(s as PortalSection)} />}
      {section === 'reception' && <ReceptionModule />}
      {section === 'patients' && <PatientsModule />}
      {section === 'emr' && <EmrModule />}
      {section === 'doctors' && <DoctorsModule />}
      {section === 'finance' && <FinanceModule />}
      {section === 'insurance' && <InsuranceModule />}
      {section === 'notifications' && <NotificationsModule />}
      {section === 'admin' && <AdminModule />}
    </PortalShell>
  );
}
