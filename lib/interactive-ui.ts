export type SpecialtyIconName =
  | 'baby'
  | 'ear'
  | 'stethoscope'
  | 'heart-pulse'
  | 'heart-handshake'
  | 'apple'
  | 'flask-conical';

export const INTERACTIVE_CARD_CLASS =
  'rounded-2xl border border-[#DCD1EE] bg-white shadow-[0_2px_10px_rgba(68,26,141,0.06)] transition-all duration-200 cursor-pointer hover:border-[#441A8D] hover:shadow-[0_12px_28px_rgba(68,26,141,0.14)] motion-safe:hover:-translate-y-1 active:scale-[0.985] active:border-[#441A8D] motion-safe:active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] motion-reduce:transform-none motion-reduce:transition-none';

export const INTERACTIVE_ITEM_CLASS =
  'rounded-xl border border-[#DCD1EE] bg-white shadow-[0_1px_4px_rgba(68,26,141,0.05)] transition-all duration-150 cursor-pointer hover:border-[#441A8D] hover:bg-[#FAF8FD] hover:shadow-[0_6px_16px_rgba(68,26,141,0.1)] active:scale-[0.99] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#441A8D] motion-reduce:transform-none motion-reduce:transition-none';

export const STATIC_INFO_CARD_CLASS =
  'rounded-2xl border border-[#ECE6F6] bg-[#FAF8FD]';

export function resolveSpecialtyIconName(iconKey: string): SpecialtyIconName {
  switch (iconKey) {
    case 'baby':
    case 'baby-care':
      return 'baby';
    case 'ear':
      return 'ear';
    case 'stethoscope':
      return 'stethoscope';
    case 'heart-pulse':
      return 'heart-pulse';
    case 'heart-handshake':
      return 'heart-handshake';
    case 'apple':
      return 'apple';
    case 'flask':
    case 'flask-conical':
      return 'flask-conical';
    default:
      return 'stethoscope';
  }
}
