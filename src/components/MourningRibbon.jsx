/** Small black mourning ribbon, used to mark deceased people. */
export default function MourningRibbon({ size = 12 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <path
        d="M12 2.5c-2.6 0-4.4 1.9-4.4 4.3 0 1.5.6 2.9 1.6 4.4L4.6 19.6l3 1.9 4.4-7.1 4.4 7.1 3-1.9-4.6-8.4c1-1.5 1.6-2.9 1.6-4.4 0-2.4-1.8-4.3-4.4-4.3Zm0 2.6c1.1 0 1.8.8 1.8 1.8 0 .9-.6 2-1.8 3.6-1.2-1.6-1.8-2.7-1.8-3.6 0-1 .7-1.8 1.8-1.8Z"
        fill="currentColor"
      />
    </svg>
  );
}
