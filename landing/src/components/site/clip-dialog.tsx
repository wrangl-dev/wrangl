import { useEffect, useRef } from 'react';

export type Clip = {
  /** Base name in public/features: `<name>.mp4` and `<name>.jpg` (first frame). */
  name: string;
  alt: string;
};

type ClipDialogProps = {
  clip: Clip | null;
  onClose: () => void;
};

/**
 * One screen recording shown large in the middle of the page, at the size it was recorded,
 * so the text in the app is readable. Esc, the close button or a click outside closes it.
 */
export function ClipDialog({ clip, onClose }: ClipDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (clip && !dialog.open) dialog.showModal();
    if (!clip && dialog.open) dialog.close();
  }, [clip]);

  const reducedMotion =
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    // The dialog closes itself on Esc; the click handler only adds closing from the backdrop.
    <dialog
      ref={ref}
      className="clip-dialog"
      aria-label={clip?.alt}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {clip && (
        <>
          <video
            key={clip.name}
            src={`/features/${clip.name}.mp4`}
            poster={`/features/${clip.name}.jpg`}
            muted
            loop
            playsInline
            controls
            autoPlay={!reducedMotion}
            width={1280}
            height={960}
            aria-label={clip.alt}
          />
          <button type="button" className="clip-close" onClick={onClose}>
            <span aria-hidden="true">×</span>
            <span className="sr-only">Close</span>
          </button>
        </>
      )}
    </dialog>
  );
}
