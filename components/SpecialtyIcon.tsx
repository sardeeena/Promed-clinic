'use client';

import {
  Apple,
  Baby,
  Ear,
  FlaskConical,
  HeartHandshake,
  HeartPulse,
  Stethoscope,
} from 'lucide-react';
import { resolveSpecialtyIconName } from '@/lib/interactive-ui';

export function SpecialtyIcon({
  iconKey,
  className = 'w-8 h-8 text-[#441A8D]',
}: {
  iconKey: string;
  className?: string;
}) {
  switch (resolveSpecialtyIconName(iconKey)) {
    case 'baby':
      return <Baby className={className} strokeWidth={1.75} />;
    case 'ear':
      return <Ear className={className} strokeWidth={1.75} />;
    case 'stethoscope':
      return <Stethoscope className={className} strokeWidth={1.75} />;
    case 'heart-pulse':
      return <HeartPulse className={className} strokeWidth={1.75} />;
    case 'heart-handshake':
      return <HeartHandshake className={className} strokeWidth={1.75} />;
    case 'apple':
      return <Apple className={className} strokeWidth={1.75} />;
    case 'flask-conical':
      return <FlaskConical className={className} strokeWidth={1.75} />;
  }
}
