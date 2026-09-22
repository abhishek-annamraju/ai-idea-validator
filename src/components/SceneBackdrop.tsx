/**
 * A full-bleed photo behind a page, fixed while the content scrolls. The
 * overlay softens it so the content on top stays readable.
 */
export function SceneBackdrop({
  src,
  overlay = "bg-gradient-to-b from-warmbg/10 via-warmbg/25 to-warmbg/60",
}: {
  src: string;
  overlay?: string;
}) {
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className="h-full w-full object-cover" />
      <div className={`absolute inset-0 ${overlay}`} />
    </div>
  );
}
