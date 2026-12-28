import { useCallback, useEffect, useRef, useState } from 'react';
import { Move, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { Dialog } from '../ui/Dialog';
import { Button } from '../ui/Button';
import { useLanguage } from '../../contexts/LanguageContext';

interface HeaderImageCropDialogProps {
  open: boolean;
  imageSrc: string | null;
  fileName?: string;
  uploading?: boolean;
  onClose: () => void;
  onConfirm: (croppedFile: File) => Promise<void> | void;
}

const OUTPUT_WIDTH = 1200;
const OUTPUT_HEIGHT = 400; // 3:1 header banner ratio

export function HeaderImageCropDialog({
  open,
  imageSrc,
  fileName = 'header.jpg',
  uploading = false,
  onClose,
  onConfirm,
}: HeaderImageCropDialogProps) {
  const { t } = useLanguage();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const dragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
  } | null>(null);

  const [stageSize, setStageSize] = useState({ width: 600, height: 200 });
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    if (!open) return;
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setNaturalSize({ width: 0, height: 0 });
  }, [open, imageSrc]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !open) return;

    const updateSize = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setStageSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();

    const observer = new ResizeObserver(updateSize);
    observer.observe(el);
    return () => observer.disconnect();
  }, [open]);

  const baseScale =
    naturalSize.width > 0 && naturalSize.height > 0
      ? Math.max(stageSize.width / naturalSize.width, stageSize.height / naturalSize.height)
      : 1;
  const effectiveScale = baseScale * zoom;
  const renderedWidth = naturalSize.width * effectiveScale;
  const renderedHeight = naturalSize.height * effectiveScale;

  const clampOffset = useCallback(
    (nextX: number, nextY: number, scaleMult = zoom) => {
      if (naturalSize.width === 0 || naturalSize.height === 0) return { x: 0, y: 0 };
      const eff = baseScale * scaleMult;
      const w = naturalSize.width * eff;
      const h = naturalSize.height * eff;
      const maxX = Math.max(0, (w - stageSize.width) / 2);
      const maxY = Math.max(0, (h - stageSize.height) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [baseScale, naturalSize.height, naturalSize.width, stageSize.height, stageSize.width, zoom]
  );

  const handleZoomChange = (nextZoom: number) => {
    const clampedZoom = Math.max(1, Math.min(3, nextZoom));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (naturalSize.width === 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: offset.x,
      origOffsetY: offset.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    setOffset(clampOffset(drag.origOffsetX + dx, drag.origOffsetY + dy));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const handleApplyCrop = async () => {
    const img = imgRef.current;
    if (!img || naturalSize.width === 0 || stageSize.width === 0) return;

    const canvas = document.createElement('canvas');
    canvas.width = OUTPUT_WIDTH;
    canvas.height = OUTPUT_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const ratio = OUTPUT_WIDTH / stageSize.width;
    const imgLeft = stageSize.width / 2 + offset.x - renderedWidth / 2;
    const imgTop = stageSize.height / 2 + offset.y - renderedHeight / 2;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, OUTPUT_WIDTH, OUTPUT_HEIGHT);
    ctx.drawImage(
      img,
      imgLeft * ratio,
      imgTop * ratio,
      renderedWidth * ratio,
      renderedHeight * ratio
    );

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92)
    );
    if (!blob) return;

    const safeBase = fileName.replace(/\.[^.]+$/, '') || 'header';
    const croppedFile = new File([blob], `${safeBase}_header.jpg`, { type: 'image/jpeg' });
    await onConfirm(croppedFile);
  };

  return (
    <Dialog
      open={open}
      onClose={uploading ? () => {} : onClose}
      title={t.builder.cropDialogTitle}
      description={t.builder.cropDialogDesc}
      maxWidth="xl"
      footer={
        <>
          <Button
            variant="ghost"
            disabled={uploading}
            onClick={() => {
              setZoom(1);
              setOffset({ x: 0, y: 0 });
            }}
            icon={<RotateCcw className="w-4 h-4" />}
          >
            {t.builder.cropReset}
          </Button>
          <div className="flex-1" />
          <Button variant="outline" disabled={uploading} onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            variant="primary"
            loading={uploading}
            disabled={naturalSize.width === 0}
            onClick={handleApplyCrop}
          >
            {t.builder.cropApply}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div
          ref={stageRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="relative w-full aspect-[3/1] overflow-hidden rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-950 select-none touch-none cursor-grab active:cursor-grabbing"
        >
          {imageSrc && (
            <img
              ref={imgRef}
              src={imageSrc}
              alt="Crop preview"
              draggable={false}
              onLoad={(e) => {
                const target = e.currentTarget;
                setNaturalSize({
                  width: target.naturalWidth,
                  height: target.naturalHeight,
                });
              }}
              style={{
                width: naturalSize.width > 0 ? `${renderedWidth}px` : '100%',
                height: naturalSize.height > 0 ? `${renderedHeight}px` : '100%',
                maxWidth: 'none',
                left: '50%',
                top: '50%',
                transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
              }}
              className="absolute pointer-events-none select-none"
            />
          )}

          {/* Alignment Grid Overlay */}
          <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
            {Array.from({ length: 9 }).map((_, i) => (
              <div key={i} className="border border-white/15" />
            ))}
          </div>

          <div className="pointer-events-none absolute bottom-2 right-2 px-2 py-1 rounded bg-slate-950/70 text-[11px] text-white/90 inline-flex items-center gap-1">
            <Move className="w-3 h-3" />
            <span>3:1</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300 shrink-0">
            {t.builder.cropZoomLabel}
          </span>
          <button
            type="button"
            onClick={() => handleZoomChange(zoom - 0.15)}
            disabled={zoom <= 1}
            aria-label="Zoom out"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
          </button>
          <input
            type="range"
            min={1}
            max={3}
            step={0.02}
            value={zoom}
            onChange={(e) => handleZoomChange(Number(e.target.value))}
            className="flex-1 accent-blue-600 cursor-pointer"
          />
          <button
            type="button"
            onClick={() => handleZoomChange(zoom + 0.15)}
            disabled={zoom >= 3}
            aria-label="Zoom in"
            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
          </button>
          <span className="text-xs font-mono tabular-nums text-slate-500 w-11 text-right">
            {zoom.toFixed(1)}x
          </span>
        </div>
      </div>
    </Dialog>
  );
}
