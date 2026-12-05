/**
 * Centralized Promed Clinics Design Tokens
 * Sampled directly from the official Promed Clinics logo (/assets/aistudio/FB_IMG_1796487168309_4efac743.jpg)
 * and the approved homepage visual reference (/assets/aistudio/file_00000000af708210a68e78057c52e7d8_d7a01ac5.png).
 */
export const PROMED_TOKENS = {
  brand: {
    purplePrimary: '#441A8D', // Top contact bar & nav active tone
    purpleDeep: '#481994', // Hover / deep accent purple
    purpleCta: '#650B96', // Prominent CTA buttons
    purpleSoft: '#6D28D9', // Interactive outline & icon accent
    medicalBlue: '#206EB6', // Sampled directly from Promed logo P+M+leaf
    medicalBlueLight: '#EBF4FC', // Subtle blue info wash
    goldAccent: '#D97706', // Limited gold/amber accent inspired by banner
    goldSoft: '#FEF3C7',
    whatsappGreen: '#16A34A',
  },
  surface: {
    white: '#FFFFFF',
    lavender: '#F4F1FA',
    lavenderBorder: '#DCD1EE',
    lavenderMuted: '#ECE6F6',
    slate50: '#F8FAFC',
    slate100: '#F1F5F9',
  },
  text: {
    navy: '#0F172A',
    slate: '#334155',
    muted: '#64748B',
    onPurple: '#FFFFFF',
  },
  status: {
    success: '#15803D',
    successBg: '#DCFCE7',
    warning: '#B45309',
    warningBg: '#FEF3C7',
    danger: '#B91C1C',
    dangerBg: '#FEE2E2',
    info: '#1D4ED8',
    infoBg: '#DBEAFE',
  },
} as const;

export const PROMED_ASSETS = {
  logoOriginal: '/assets/aistudio/FB_IMG_1796487168309_4efac743.jpg',
  logoTight: '/assets/images/promed_logo_tight.png',
  heroVisual: '/assets/images/promed_hero_visual.jpg',
  buildingExterior: '/assets/images/promed_building_exterior.jpg',
  hurghadaCoastBanner: '/assets/images/hurghada_redsea_banner.jpg',
} as const;
