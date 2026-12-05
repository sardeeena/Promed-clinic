'use client';

import React from 'react';
import { PublicHeader, type PublicContactSummary, type PublicSpecialtySummary } from './PublicHeader';
import { PublicFooter } from './PublicFooter';

export function PublicShell({
  contact,
  whatsappNumber,
  specialties,
  children,
}: {
  contact: PublicContactSummary;
  whatsappNumber: string;
  specialties: PublicSpecialtySummary[];
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col bg-white text-[#0F172A]">
      <PublicHeader contact={contact} specialties={specialties} />
      <main className="flex-1">{children}</main>
      <PublicFooter contact={contact} whatsappNumber={whatsappNumber} />
    </div>
  );
}
