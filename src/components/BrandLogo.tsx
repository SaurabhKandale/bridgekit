interface BrandLogoProps {
  className?: string;
}

export function BrandLogo({ className = 'h-5 w-5' }: BrandLogoProps) {
  return (
    <svg
      className={className}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <g stroke="currentColor" strokeWidth="6.5" strokeLinecap="round">
        <path
          d="M26 26C38 26 42 42 50 50C58 58 62 74 74 74"
          opacity="0.62"
        />
        <path d="M26 74C38 74 42 58 50 50C58 42 62 26 74 26" />
      </g>
      <g fill="currentColor">
        <circle cx="24" cy="24" r="9.5" />
        <circle cx="76" cy="24" r="9.5" />
        <circle cx="24" cy="76" r="9.5" />
        <circle cx="76" cy="76" r="9.5" />
        <path
          fillRule="evenodd"
          clipRule="evenodd"
          d="M45 39H55C58.3137 39 61 41.6863 61 45V55C61 58.3137 58.3137 61 55 61H45C41.6863 61 39 58.3137 39 55V45C39 41.6863 41.6863 39 45 39ZM50 45.5C47.5147 45.5 45.5 47.5147 45.5 50C45.5 52.4853 47.5147 54.5 50 54.5C52.4853 54.5 54.5 52.4853 54.5 50C54.5 47.5147 52.4853 45.5 50 45.5Z"
        />
      </g>
    </svg>
  );
}
