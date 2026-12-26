interface SchoolLogoProps {
  logoUrl?: string;
  alt: string;
  className?: string;
}

export const DEFAULT_SCHOOL_LOGO = '/src/assets/images/school_crest_1798230129920.jpg';

/** Displays the configured school logo, falling back to the built-in crest. */
export function SchoolLogo({ logoUrl, alt, className = 'w-10 h-10 rounded-lg object-cover bg-slate-900 shrink-0' }: SchoolLogoProps) {
  return (
    <img
      src={logoUrl || DEFAULT_SCHOOL_LOGO}
      alt={alt}
      referrerPolicy="no-referrer"
      className={className}
    />
  );
}
