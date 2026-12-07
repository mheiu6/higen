// Minimal stroke-based SVG icon set (lucide-style), colored via currentColor.
import type { ReactNode } from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

function Svg({ size = 16, className, children, viewBox = '0 0 24 24' }: IconProps & { children: ReactNode; viewBox?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox={viewBox}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export const IconChevronLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M15 18l-6-6 6-6" />
  </Svg>
);

export const IconChevronRight = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 6l6 6-6 6" />
  </Svg>
);

export const IconChevronsLeft = (p: IconProps) => (
  <Svg {...p}>
    <path d="M17 18l-6-6 6-6" />
    <path d="M11 18l-6-6 6-6" />
  </Svg>
);

export const IconReload = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 12a9 9 0 1 1-2.64-6.36" />
    <path d="M21 3v6h-6" />
  </Svg>
);

export const IconSun = (p: IconProps) => (
  <Svg {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4l1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Svg>
);

export const IconMoon = (p: IconProps) => (
  <Svg {...p}>
    <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
  </Svg>
);

export const IconUnlink = (p: IconProps) => (
  <Svg {...p}>
    <path d="M17 7l4-4" />
    <path d="M7 17l-4 4" />
    <path d="M9 11l-2 2a3.4 3.4 0 0 0 4.8 4.8l2-2" />
    <path d="M15 13l2-2a3.4 3.4 0 0 0-4.8-4.8l-2 2" />
  </Svg>
);

export const IconArrowsVertical = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 3v18" />
    <path d="M8 7l4-4 4 4" />
    <path d="M8 17l4 4 4-4" />
  </Svg>
);

export const IconCursorClick = (p: IconProps) => (
  <Svg {...p}>
    <path d="M9 9l10 4.5-4.5 1.5L13 19.5z" />
    <path d="M4.5 4.5l1.2 1.2M12 3v1.7M3 12h1.7M5.7 5.7L4.5 4.5" />
  </Svg>
);

export const IconFrame = (p: IconProps) => (
  <Svg {...p}>
    <rect x="6" y="3" width="12" height="18" rx="3" />
    <path d="M6 8h-2M20 8h-2M6 16h-2M20 16h-2" />
  </Svg>
);

export const IconKeyboard = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2" y="6" width="20" height="12" rx="2" />
    <path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M6 14h12" />
  </Svg>
);

export const IconRotate = (p: IconProps) => (
  <Svg {...p}>
    <path d="M16 3h5v5" />
    <path d="M8 21H3v-5" />
    <path d="M21 8a9 9 0 0 0-15-4L3 6" />
    <path d="M3 16a9 9 0 0 0 15 4l3-2" />
  </Svg>
);

export const IconEyeOff = (p: IconProps) => (
  <Svg {...p}>
    <path d="M17.9 17.9A10.4 10.4 0 0 1 12 20C5 20 1 12 1 12a19 19 0 0 1 5.1-6.1" />
    <path d="M9.9 4.2A10 10 0 0 1 12 4c7 0 11 8 11 8a19 19 0 0 1-2.2 3.2" />
    <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
    <path d="M2 2l20 20" />
  </Svg>
);

export const IconPlus = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 5v14M5 12h14" />
  </Svg>
);

export const IconTrash = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14" />
  </Svg>
);

export const IconDevices = (p: IconProps) => (
  <Svg {...p}>
    <rect x="2" y="5" width="13" height="11" rx="1.5" />
    <rect x="17" y="9" width="5" height="11" rx="1.5" />
    <path d="M6 20h5" />
  </Svg>
);

export const IconSave = (p: IconProps) => (
  <Svg {...p}>
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <path d="M17 21v-8H7v8M7 3v5h8" />
  </Svg>
);

export const IconRuler = (p: IconProps) => (
  <Svg {...p}>
    <path d="M3 15.5 15.5 3l5.5 5.5L8.5 21z" />
    <path d="M7 17l2-2M10 20l2-2M4 14l2-2M14 4l2 2M17 7l2 2M20 10l-2 2" />
  </Svg>
);

export const IconMedia = (p: IconProps) => (
  <Svg {...p}>
    <path d="M2 8h20M2 16h20M7 4v12M17 8v12" />
  </Svg>
);

export const IconEdit = (p: IconProps) => (
  <Svg {...p}>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" />
  </Svg>
);
