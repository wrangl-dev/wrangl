import { useEffect, useRef } from 'react';

type FeatureClipProps = {
  /** Base name in public/features: `<name>.mp4` and `<name>.jpg` (first frame). */
  name: string;
  alt: string;
};

/**
 * A short silent screen recording of the real app, looped like a GIF.
 * With reduced motion the clip stays on its poster frame.
 */
export function FeatureClip({ name, alt }: FeatureClipProps) {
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
          aria-label={alt}
        />
      </figure>
    </div>
  );
}
