import { useEffect, useRef } from 'react';
import type { Clip } from './clip-dialog';

type FeatureClipProps = Clip & {
  /** Opens the clip large in the middle of the page. */
  onOpen: (clip: Clip) => void;
};

/**
 * A short silent screen recording of the real app, looped like a GIF.
 * With reduced motion the clip stays on its poster frame. Clicking it opens it full size.
 */
export function FeatureClip({ name, alt, onOpen }: FeatureClipProps) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Play only while the clip is on screen, so a long page doesn't decode every video at once.
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) video.play().catch(() => {});
      else video.pause();
    });
    observer.observe(video);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="shot">
      <figure>
        <video
          ref={ref}
          src={`/features/${name}.mp4`}
          poster={`/features/${name}.jpg`}
          muted
          loop
          playsInline
          preload="none"
          width={1280}
          height={960}
          aria-hidden="true"
        />
        <button type="button" className="shot-open" onClick={() => onOpen({ name, alt })}>
          <span className="sr-only">Show larger: {alt}</span>
        </button>
      </figure>
    </div>
  );
}
