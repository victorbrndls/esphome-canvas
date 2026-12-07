interface MdiIconProps {
  path: string;
  size?: number;
  className?: string;
}

export function MdiIcon({ path, size = 18, className = '' }: MdiIconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d={path} />
    </svg>
  );
}
