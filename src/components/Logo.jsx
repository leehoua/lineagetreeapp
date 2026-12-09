export default function Logo({ size = 36 }) {
  return (
    <span className="logo" style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size * 0.56} height={size * 0.56}>
        <path d="M12 3v6M12 9 6 14m6-5 6 5M6 14v4m12-4v4" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
        <circle cx="12" cy="3.5" r="2" fill="currentColor" />
        <circle cx="6" cy="19" r="2" fill="currentColor" />
        <circle cx="18" cy="19" r="2" fill="currentColor" />
      </svg>
    </span>
  );
}
