'use client';
/* One slide drawn with the shared renderer (src/lib/render): the creator's photo, untouched, then the look's text.
   Photos load from short-lived signed Storage URLs with CORS (crossOrigin="anonymous"), so the canvas stays readable
   for the legibility check. (Exports draw the original photo again at full size: src/lib/render/export.ts.) The browser applies the photo's EXIF orientation. Videos are
   drawn as a dimmed frame with a label. Shows a soft placeholder until drawn. */
import { useEffect, useRef, useState } from 'react';
import type { LookStyle } from '@/lib/looks/style';
import { drawSlide, fontsReady, sizeCanvas } from '@/lib/render';

const images = new Map<string, Promise<HTMLImageElement | null>>();

/** Loads (once per URL) an image for drawing; null when it cannot be loaded. */
export function loadPhoto(src: string): Promise<HTMLImageElement | null> {
  let p = images.get(src);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => { images.delete(src); resolve(null); };
      img.src = src;
    });
    images.set(src, p);
  }
  return p;
}

export function SlideCanvas({ src, style, heading = '', body = '', width, height, placeholder, className = '' }: {
  src: string | null; style: LookStyle & { offsetY?: number }; heading?: string; body?: string; width: number; height: number;
  /** Draw a dimmed frame with this label instead of text (videos). */
  placeholder?: string; className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const key = JSON.stringify(style);
  useEffect(() => {
    let live = true;
    const s = JSON.parse(key) as LookStyle & { offsetY?: number };
    void Promise.all([fontsReady(s), src ? loadPhoto(src) : Promise.resolve(null)]).then(([, img]) => {
      const cv = ref.current;
      if (!live || !cv) return;
      sizeCanvas(cv, width, height);
      drawSlide(cv, img, { heading, body }, s, placeholder ? { placeholder } : {});
      setDrawn(true);
    });
    return () => { live = false; };
  }, [key, src, heading, body, width, height, placeholder]);
  return <canvas ref={ref} width={width} height={height} className={`look-canvas ${className}`.trim()} data-ready={drawn ? '1' : undefined} aria-hidden="true" />;
}
