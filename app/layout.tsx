import type { Metadata } from 'next';
import { Cairo, Plus_Jakarta_Sans, IBM_Plex_Mono } from 'next/font/google';
import './globals.css';
import { AppProviders } from '@/components/AppProviders';

const cairo = Cairo({
  subsets: ['arabic', 'latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-cairo',
  display: 'swap',
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-mono',
  display: 'swap',
});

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
      className={`${cairo.variable} ${jakarta.variable} ${ibmPlexMono.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen bg-white text-[#0F172A] antialiased" suppressHydrationWarning>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
