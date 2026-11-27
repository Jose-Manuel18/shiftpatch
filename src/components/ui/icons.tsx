// The product's small icon set: 16 px, 1.75 stroke, always decorative (a label sits next to it or on its button).
import type { ReactNode } from "react";

function Icon({ children, size = 16, stroke = 1.75 }: { children: ReactNode; size?: number; stroke?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const CheckIcon = () => (
  <Icon stroke={2}>
    <path d="m3 8.5 3.2 3.2L13 4.8" />
  </Icon>
);
export const AlertIcon = () => (
  <Icon>
    <circle cx="8" cy="8" r="6.25" />
    <path d="M8 4.75v3.75M8 11.1v.15" />
  </Icon>
);
export const SearchIcon = () => (
  <Icon>
    <circle cx="7" cy="7" r="4.25" />
    <path d="m10.2 10.2 3.3 3.3" />
  </Icon>
);
export const PrevIcon = () => (
  <Icon>
    <path d="M9.75 3.5 5.25 8l4.5 4.5" />
  </Icon>
);
export const NextIcon = () => (
  <Icon>
    <path d="m6.25 3.5 4.5 4.5-4.5 4.5" />
  </Icon>
);
export const SortIcon = () => (
  <Icon size={12}>
    <path d="M8 12.5v-9M4.5 7 8 3.5 11.5 7" />
  </Icon>
);
export const PlusIcon = () => (
  <Icon>
    <path d="M8 3.25v9.5M3.25 8h9.5" />
  </Icon>
);
export const DownloadIcon = () => (
  <Icon>
    <path d="M8 2.5v8M4.75 7.5 8 10.75l3.25-3.25M3 13.25h10" />
  </Icon>
);
export const BackIcon = () => (
  <Icon>
    <path d="M13 8H3.5M7 4.25 3.25 8 7 11.75" />
  </Icon>
);
export const FilterIcon = () => (
  <Icon>
    <path d="M2.5 4.25h11M4.75 8h6.5M6.75 11.75h2.5" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon>
    <path d="m4 4 8 8M12 4l-8 8" />
  </Icon>
);
