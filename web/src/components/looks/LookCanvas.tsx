'use client';
/* A look drawn on a sample photo with the shared renderer (src/lib/render). The fonts are loaded first, so Romanian
   letters never fall back to another font. Shows a soft placeholder until drawn. */
import { useEffect, useRef, useState } from 'react';
import type { LookStyle } from '@/lib/looks/style';
import { drawSlide, fontsReady, sceneImage, sizeCanvas, type RenderNote, type Scene } from '@/lib/render';

export function LookCanvas({ style, scene = 'pool', heading, body = '', width = 216, height = 270, className = '', onNotes }: {
  style: LookStyle; scene?: Scene; heading: string; body?: string; width?: number; height?: number; className?: string;
  onNotes?: (notes: RenderNote[]) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [drawn, setDrawn] = useState(false);
  const notesRef = useRef(onNotes);
  useEffect(() => { notesRef.current = onNotes; }, [onNotes]);
  const key = JSON.stringify(style);
  useEffect(() => {
    let live = true;
    const s = JSON.parse(key) as LookStyle;
    void fontsReady(s).then(() => {
      const cv = ref.current;
      if (!live || !cv) return;
      sizeCanvas(cv, width, height);
      const r = drawSlide(cv, sceneImage(scene), { heading, body }, s);
      setDrawn(true);
      notesRef.current?.(r.notes);
    });
    return () => { live = false; };
  }, [key, scene, heading, body, width, height]);
  return <canvas ref={ref} width={width} height={height} className={`look-canvas ${className}`.trim()} data-ready={drawn ? '1' : undefined} aria-hidden="true" />;
}
