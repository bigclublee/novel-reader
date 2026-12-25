import { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';

export interface ImageLightboxProps {
  src: string | null;
  caption?: string;
  onClose: () => void;
}

export function ImageLightbox({ src, caption, onClose }: ImageLightboxProps) {
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [src]);

  useEffect(() => {
    if (!src) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [src, onClose]);

  if (!src) {
    return null;
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="圖片檢視"
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-6 backdrop-blur-xs"
    >
      <div
        className="absolute top-4 right-4 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setZoomed((prev) => !prev)}
          aria-label={zoomed ? '縮小圖片' : '放大圖片'}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm text-white transition hover:bg-white/25"
        >
          {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
          <span>{zoomed ? '縮小' : '放大'}</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="關閉圖片檢視"
          className="inline-flex items-center justify-center rounded-lg bg-white/15 p-2 text-white transition hover:bg-white/25"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div
        className="flex max-h-[85vh] max-w-[92vw] items-center justify-center overflow-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={src}
          alt={caption || '插圖預覽'}
          onClick={() => setZoomed((prev) => !prev)}
          className={`rounded-md object-contain shadow-2xl transition-transform duration-200 ${
            zoomed
              ? 'max-h-none max-w-none scale-125 cursor-zoom-out'
              : 'max-h-[80vh] max-w-[88vw] cursor-zoom-in'
          }`}
        />
      </div>

      {caption && (
        <p
          onClick={(e) => e.stopPropagation()}
          className="mt-4 max-w-2xl text-center text-sm text-white/90"
        >
          {caption}
        </p>
      )}
    </div>
  );
}
