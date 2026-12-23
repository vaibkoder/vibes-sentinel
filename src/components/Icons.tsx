import type { SVGProps } from "react";

const base = (size = 18): SVGProps<SVGSVGElement> => ({
  width: size,
  height: size,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round",
  strokeLinejoin: "round",
});

type P = { size?: number };

export const ArrowRight = ({ size }: P) => (
  <svg {...base(size ?? 16)}>
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
export const ChevronLeft = ({ size }: P) => (
  <svg {...base(size ?? 20)}>
    <path d="M15 5l-7 7 7 7" />
  </svg>
);
export const ChevronRight = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <path d="M9 5l7 7-7 7" />
  </svg>
);
export const Shield = ({ size }: P) => (
  <svg {...base(size ?? 20)}>
    <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z" />
    <path d="M9 12l2 2 4-4" />
  </svg>
);
export const Lock = ({ size }: P) => (
  <svg {...base(size ?? 22)}>
    <rect x="5" y="10.5" width="14" height="10" rx="3" />
    <path d="M8.5 10.5V8a3.5 3.5 0 017 0v2.5" />
  </svg>
);
export const UserCheck = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <circle cx="10" cy="8" r="3.5" />
    <path d="M3.5 20c.8-3.4 3.4-5.5 6.5-5.5 1.2 0 2.3.3 3.2.8M15.5 18l2 2 3.5-4" />
  </svg>
);
export const Envelope = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <rect x="3.5" y="5.5" width="17" height="13" rx="3" />
    <path d="M4 7l8 6 8-6" />
  </svg>
);
export const Send = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <path d="M20.5 3.5L10 14M20.5 3.5l-6.5 17-4-6.5-6.5-4 17-6.5z" />
  </svg>
);
export const List = ({ size }: P) => (
  <svg {...base(size ?? 16)}>
    <path d="M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01" />
  </svg>
);
export const Clock = ({ size }: P) => (
  <svg {...base(size ?? 16)}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);
export const Grip = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <path d="M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01" strokeWidth={2.6} />
  </svg>
);
export const Copy = ({ size }: P) => (
  <svg {...base(size ?? 14)}>
    <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
    <path d="M15.5 8.5V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7.5a2 2 0 002 2h2.5" />
  </svg>
);
export const External = ({ size }: P) => (
  <svg {...base(size ?? 14)}>
    <path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 01-2 2H6a2 2 0 01-2-2V8a2 2 0 012-2h4" />
  </svg>
);
export const Sparkle = ({ size }: P) => (
  <svg {...base(size ?? 16)}>
    <path d="M12 3.5l1.8 5.2 5.2 1.8-5.2 1.8L12 17.5l-1.8-5.2L5 10.5l5.2-1.8L12 3.5zM18.5 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8z" />
  </svg>
);
export const Chart = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <path d="M5 20V11M12 20V5M19 20v-6" />
  </svg>
);
export const Book = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <path d="M4 5.5A1.5 1.5 0 015.5 4H11v16H5.5A1.5 1.5 0 014 18.5v-13zM20 5.5A1.5 1.5 0 0018.5 4H13v16h5.5a1.5 1.5 0 001.5-1.5v-13z" />
  </svg>
);
export const Inbox = ({ size }: P) => (
  <svg {...base(size ?? 18)}>
    <path d="M4 13.5l2.4-7.2A2 2 0 018.3 5h7.4a2 2 0 011.9 1.3l2.4 7.2V18a2 2 0 01-2 2H6a2 2 0 01-2-2v-4.5z" />
    <path d="M4 13.5h4.5l1.5 2.5h4l1.5-2.5H20" />
  </svg>
);
