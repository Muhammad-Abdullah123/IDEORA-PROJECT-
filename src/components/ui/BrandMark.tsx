import React from 'react';

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect x="2" y="2" width="28" height="28" rx="7" fill="#111722" stroke="#293548" strokeWidth="1.5" />
      <path d="M16 7L24 12V20L16 25L8 20V12L16 7Z" stroke="#FF762E" strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M16 12V20" stroke="#F5F7FA" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M12.5 14L16 12L19.5 14" stroke="#438BFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
