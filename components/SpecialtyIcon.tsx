'use client';

import {
  Apple,
  Baby,
  Ear,
  FlaskConical,
  HeartHandshake,
  Stethoscope,
} from 'lucide-react';

export function SpecialtyIcon({
  iconKey,
  className = 'w-8 h-8 text-[#441A8D]',
}: {
  iconKey: string;
  className?: string;
}) {
  switch (iconKey) {
    case 'baby':
      return <Baby className={className} strokeWidth={1.75} />;
    case 'ear':
      return <Ear className={className} strokeWidth={1.75} />;
    case 'stethoscope':
      return <Stethoscope className={className} strokeWidth={1.75} />;
    case 'heart-handshake':
      return <HeartHandshake className={className} strokeWidth={1.75} />;
    case 'apple':
      return <Apple className={className} strokeWidth={1.75} />;
    case 'flask-conical':
      return <FlaskConical className={className} strokeWidth={1.75} />;
    default:
      return <Stethoscope className={className} strokeWidth={1.75} />;
  }
}
