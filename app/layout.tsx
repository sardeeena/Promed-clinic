import type { Metadata } from 'next';
import '@fontsource-variable/cairo';
import '@fontsource-variable/plus-jakarta-sans';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './globals.css';
import { AppProviders } from '@/components/AppProviders';
import { Analytics } from '@vercel/analytics/next';

export const metadata: Metadata = {
  title: {
    default: 'عيادات بروميد التخصصية | Promed Clinics — Hurghada, Egypt',
    template: '%s | Promed Clinics — عيادات بروميد التخصصية',
  },
  description:
    'Promed Clinics (عيادات بروميد التخصصية) in Hurghada, Red Sea, Egypt — Multi-specialty outpatient medical care, laboratory services, online booking, and international patient support.',
  openGraph: {
    title: 'Promed Clinics — عيادات بروميد التخصصية | Hurghada',
    description:
      'Care from the Heart .. For Better Health. Bilingual multi-specialty medical clinics and international patient coordination in Hurghada, Red Sea, Egypt.',
    type: 'website',
    locale: 'ar_EG',
    alternateLocale: 'en_US',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Promed Clinics — عيادات بروميد التخصصية',
    description: 'Bilingual outpatient medical care and international patient coordination in Hurghada, Egypt.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="ar"
      dir="rtl"
      className="promed-fonts"
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-white text-[#0F172A] antialiased" suppressHydrationWarning>
        <AppProviders>{children}</AppProviders>
        <Analytics />
      </body>
    </html>
  );
}
