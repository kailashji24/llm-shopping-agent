export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const paths: Record<string, React.ReactNode> = {
    bag: (
      <>
        <path d="M5 7h14l1 14H4L5 7Z" />
        <path d="M8 8V6a4 4 0 0 1 8 0v2" />
      </>
    ),
    spark: (
      <>
        <path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z" />
      </>
    ),
    search: (
      <>
        <circle cx="10.5" cy="10.5" r="6.5" />
        <path d="m16 16 5 5" />
      </>
    ),
    plus: <path d="M12 5v14M5 12h14" />,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    refresh: (
      <>
        <path d="M20 7v5h-5M4 17v-5h5" />
        <path d="M6 7a7 7 0 0 1 12-1l2 6M4 12l2 6a7 7 0 0 0 12-1" />
      </>
    ),
    check: <path d="m5 12 4 4L19 6" />,
    headphones: (
      <>
        <path d="M4 13v-2a8 8 0 0 1 16 0v2" />
        <rect x="3" y="11" width="4" height="9" rx="2" />
        <rect x="17" y="11" width="4" height="9" rx="2" />
      </>
    ),
    laptops: (
      <>
        <rect x="5" y="4" width="14" height="12" rx="1" />
        <path d="M2 20h20l-3-4H5l-3 4Z" />
      </>
    ),
    backpacks: (
      <>
        <rect x="5" y="5" width="14" height="17" rx="4" />
        <rect x="8" y="13" width="8" height="6" rx="1" />
        <path d="M9 5V3h6v2M8 9h8" />
      </>
    ),
    "water bottles": (
      <>
        <rect x="9" y="2" width="6" height="4" rx="1" />
        <path d="M9 6v3l-3 4v7a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-7l-3-4V6M6 15h12" />
      </>
    ),
    keyboards: (
      <>
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <path d="M5 10h1m3 0h1m3 0h1m3 0h1M6 14h12" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name] || paths.bag}
    </svg>
  );
}
