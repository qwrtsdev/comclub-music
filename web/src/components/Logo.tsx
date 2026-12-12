/** ComClub mark: four shapes on a 4×4 grid. Takes the text colour. */
export function Logo({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 500 500" className={className} fill="currentColor" role="img" aria-label="ComClub">
      <path d="M125 0 250 125H125v125L0 125z" />
      <path d="M375 0 500 125 375 250 250 125z" />
      <path d="M0 250 125 375 250 250v250H0z" />
      <path d="M375 250 500 375H375v125L250 375z" />
    </svg>
  );
}
