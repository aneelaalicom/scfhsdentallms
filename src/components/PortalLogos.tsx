import { useState } from 'react';

interface PortalLogosProps {
  size?: 'lg' | 'sm';
  className?: string;
}

const SCFHS_LOGO_SRC = '/logos/Saudi%20Health%20Specialties%20Commission%20Logo.png';
const SEHA_LOGO_SRC = '/logos/SEHA%20Corporate%20Health%20Services%20Logo.png';

export function PortalLogos({ size = 'lg', className = '' }: PortalLogosProps) {
  const [scfhsError, setScfhsError] = useState(false);
  const [sehaError, setSehaError] = useState(false);

  const isLarge = size === 'lg';
  const scfhsClass = isLarge
    ? 'h-[62px] sm:h-[88px] w-auto max-w-[115px] sm:max-w-[155px] object-contain shrink-0 select-none'
    : 'h-8 sm:h-11 w-auto object-contain shrink-0 select-none';
  const sehaClass = isLarge
    ? 'h-[38px] sm:h-[56px] w-auto max-w-[138px] sm:max-w-[220px] object-contain shrink-0 select-none'
    : 'h-5 sm:h-8 w-auto object-contain shrink-0 select-none';
  const dividerClass = isLarge ? 'h-10 sm:h-14' : 'h-6 sm:h-7';

  return (
    <div
      className={`inline-flex items-center justify-center ${
        isLarge ? 'gap-4 sm:gap-6' : 'gap-2.5 sm:gap-3.5'
      } ${className}`}
    >
      {!scfhsError && (
        <img
          src={SCFHS_LOGO_SRC}
          alt="Saudi Commission for Health Specialties logo"
          referrerPolicy="no-referrer"
          onError={() => setScfhsError(true)}
          className={scfhsClass}
          draggable={false}
        />
      )}

      {!scfhsError && !sehaError && (
        <span className={`${dividerClass} w-px bg-[#E5E7EB] shrink-0`} aria-hidden="true" />
      )}

      {!sehaError && (
        <img
          src={SEHA_LOGO_SRC}
          alt="SEHA Abu Dhabi Health Services logo"
          referrerPolicy="no-referrer"
          onError={() => setSehaError(true)}
          className={sehaClass}
          draggable={false}
        />
      )}
    </div>
  );
}
