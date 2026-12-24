import { getCountryFlagInfo } from '../data/countryFlags';

interface CountryFlagProps {
  country: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<CountryFlagProps['size']>, string> = {
  xs: 'w-[11px] h-[7.5px]',
  sm: 'w-[13px] h-[9px]',
  md: 'w-[18px] h-[12px]',
};

export function CountryFlag({ country, size = 'sm', className = '' }: CountryFlagProps) {
  const info = getCountryFlagInfo(country);
  const [c1, c2, c3] = info.colors;

  return (
    <svg
      viewBox="0 0 24 16"
      aria-label={`${country} flag`}
      className={`inline-block shrink-0 rounded-[1px] ring-1 ring-white/30 ${SIZE_CLASSES[size]} ${className}`}
    >
      {info.pattern === 'h3' && (
        <>
          <rect width="24" height="5.4" fill={c1} />
          <rect y="5.3" width="24" height="5.4" fill={c2} />
          <rect y="10.6" width="24" height="5.4" fill={c3} />
          {country === 'Argentina' && <circle cx="12" cy="8" r="1.8" fill="#f6b40e" />}
        </>
      )}
      {info.pattern === 'v3' && (
        <>
          <rect width="8" height="16" fill={c1} />
          <rect x="8" width="8" height="16" fill={c2} />
          <rect x="16" width="8" height="16" fill={c3} />
        </>
      )}
      {info.pattern === 'h2' && (
        <>
          <rect width="24" height="8" fill={c1} />
          <rect y="8" width="24" height="8" fill={c2} />
        </>
      )}
      {info.pattern === 'cross-nordic' && (
        <>
          <rect width="24" height="16" fill={c1} />
          {country === 'Norway' ? (
            <>
              <rect x="6.5" width="5" height="16" fill={c3} />
              <rect y="5.5" width="24" height="5" fill={c3} />
              <rect x="7.8" width="2.4" height="16" fill={c2} />
              <rect y="6.8" width="24" height="2.4" fill={c2} />
            </>
          ) : (
            <>
              <rect x="7" width="3.5" height="16" fill={c2} />
              <rect y="6.2" width="24" height="3.6" fill={c2} />
            </>
          )}
        </>
      )}
      {info.pattern === 'union' && (
        <>
          <rect width="24" height="16" fill={c1} />
          {country === 'UK' ? (
            <>
              <path d="M0,0 L24,16 M24,0 L0,16" stroke={c2} strokeWidth="3.4" />
              <path d="M0,0 L24,16 M24,0 L0,16" stroke={c3} strokeWidth="1.5" />
              <rect x="9.5" width="5" height="16" fill={c2} />
              <rect y="5.5" width="24" height="5" fill={c2} />
              <rect x="10.6" width="2.8" height="16" fill={c3} />
              <rect y="6.6" width="24" height="2.8" fill={c3} />
            </>
          ) : (
            <>
              <rect width="12" height="8" fill="#012169" />
              <path d="M0,0 L12,8 M12,0 L0,8" stroke="#ffffff" strokeWidth="1.8" />
              <path d="M0,0 L12,8 M12,0 L0,8" stroke={c3} strokeWidth="0.8" />
              <rect x="4.8" width="2.4" height="8" fill="#ffffff" />
              <rect y="2.8" width="12" height="2.4" fill="#ffffff" />
              <rect x="5.3" width="1.4" height="8" fill={c3} />
              <rect y="3.3" width="12" height="1.4" fill={c3} />
              <circle cx="18.5" cy="5" r="1" fill={country === 'Australia' ? '#ffffff' : c3} />
              <circle cx="20.5" cy="9" r="1" fill={country === 'Australia' ? '#ffffff' : c3} />
              <circle cx="17" cy="11.5" r="1.1" fill={country === 'Australia' ? '#ffffff' : c3} />
              <circle cx="6" cy="12.2" r="1.3" fill={country === 'Australia' ? '#ffffff' : 'none'} />
            </>
          )}
        </>
      )}
      {info.pattern === 'usa' && (
        <>
          <rect width="24" height="16" fill={c2} />
          <rect y="0" width="24" height="2.3" fill={c3} />
          <rect y="4.6" width="24" height="2.3" fill={c3} />
          <rect y="9.2" width="24" height="2.3" fill={c3} />
          <rect y="13.7" width="24" height="2.3" fill={c3} />
          <rect width="11" height="9.2" fill={c1} />
          <circle cx="3" cy="2.6" r="0.7" fill="#fff" />
          <circle cx="5.5" cy="2.6" r="0.7" fill="#fff" />
          <circle cx="8" cy="2.6" r="0.7" fill="#fff" />
          <circle cx="4.2" cy="5" r="0.7" fill="#fff" />
          <circle cx="6.8" cy="5" r="0.7" fill="#fff" />
          <circle cx="3" cy="7.2" r="0.7" fill="#fff" />
          <circle cx="5.5" cy="7.2" r="0.7" fill="#fff" />
          <circle cx="8" cy="7.2" r="0.7" fill="#fff" />
        </>
      )}
      {info.pattern === 'chile' && (
        <>
          <rect width="24" height="8" fill={c2} />
          <rect width="8" height="8" fill={c1} />
          <rect y="8" width="24" height="8" fill={c3} />
          <circle cx="4" cy="4" r="1.6" fill="#ffffff" />
        </>
      )}
      {info.pattern === 'czechia' && (
        <>
          <rect width="24" height="8" fill={c2} />
          <rect y="8" width="24" height="8" fill={c3} />
          <polygon points="0,0 12,8 0,16" fill={c1} />
        </>
      )}
      {info.pattern === 'china' && (
        <>
          <rect width="24" height="16" fill={c1} />
          <circle cx="5" cy="5" r="2.2" fill={c2} />
          <circle cx="9.2" cy="3" r="0.8" fill={c2} />
          <circle cx="10.2" cy="5.5" r="0.8" fill={c2} />
          <circle cx="9.2" cy="8" r="0.8" fill={c2} />
        </>
      )}
      {info.pattern === 'japan' && (
        <>
          <rect width="24" height="16" fill={c1} />
          <circle cx="12" cy="8" r="4.5" fill={c2} />
        </>
      )}
      {info.pattern === 'south-korea' && (
        <>
          <rect width="24" height="16" fill={c1} />
          <circle cx="12" cy="8" r="4" fill={c2} />
          <path d="M8,8 A4,4 0 0,0 16,8 Z" fill={c3} />
          <rect x="3" y="2.5" width="3.5" height="1.2" fill="#111" transform="rotate(-32 4.7 3.1)" />
          <rect x="17.5" y="12.3" width="3.5" height="1.2" fill="#111" transform="rotate(-32 19.2 12.9)" />
        </>
      )}
      {info.pattern === 'brazil' && (
        <>
          <rect width="24" height="16" fill={c1} />
          <polygon points="12,2 22,8 12,14 2,8" fill={c2} />
          <circle cx="12" cy="8" r="3.4" fill={c3} />
        </>
      )}
      {info.pattern === 'uruguay' && (
        <>
          <rect width="24" height="16" fill={c2} />
          <rect y="2.8" width="24" height="2" fill={c1} />
          <rect y="6.8" width="24" height="2" fill={c1} />
          <rect y="10.8" width="24" height="2" fill={c1} />
          <rect width="9" height="8.6" fill={c2} />
          <circle cx="4.5" cy="4.3" r="2.2" fill={c3} />
        </>
      )}
      {info.pattern === 'south-africa' && (
        <>
          <rect width="24" height="8" fill={c2} />
          <rect y="8" width="24" height="8" fill={c3} />
          <path d="M0,0 L11,8 L24,8 L24,9.8 L11,9.8 L0,16" fill="none" stroke={c1} strokeWidth="3.6" />
          <polygon points="0,3 6.8,8 0,13" fill="#111827" />
        </>
      )}
      {info.pattern === 'fr-it' && (
        <>
          <rect width="4" height="16" fill="#0055a4" />
          <rect x="4" width="4" height="16" fill="#ffffff" />
          <rect x="8" width="4" height="16" fill="#ef4135" />
          <rect x="12" width="4" height="16" fill="#009246" />
          <rect x="16" width="4" height="16" fill="#ffffff" />
          <rect x="20" width="4" height="16" fill="#ce2b37" />
        </>
      )}
      {info.pattern === 'ale' && (
        <>
          <rect width="24" height="16" fill={c2} />
          <polygon points="12,2.2 19,13.5 5,13.5" fill={c1} />
          <polygon points="12,5.6 15.6,12 8.4,12" fill={c3} />
        </>
      )}
    </svg>
  );
}
