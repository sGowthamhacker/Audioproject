import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  DEFAULT_FADE_IN_SEC,
  DEFAULT_FADE_OUT_SEC,
  DEFAULT_RINGTONE_DURATION_SEC,
  SongSectionItem,
} from '../types/ringtone';
import { formatTimecode } from '../utils/audioEngine';

interface WaveformStudioCanvasProps {
  peaks: number[];
  durationSec: number;
  clipStartSec: number;
  clipEndSec: number;
  playheadSec: number | null;
  isPlaying: boolean;
  sections?: SongSectionItem[];
  onRangeChange: (startSec: number, endSec: number) => void;
  onSeek?: (sec: number) => void;
}

type DragMode = 'none' | 'start' | 'end' | 'window';

export const WaveformStudioCanvas: React.FC<WaveformStudioCanvasProps> = ({
  peaks,
  durationSec,
  clipStartSec,
  clipEndSec,
  playheadSec,
  isPlaying,
  sections = [],
  onRangeChange,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [dragMode, setDragMode] = useState<DragMode>('none');
  const dragOriginRef = useRef<{
    pointerX: number;
    initialStart: number;
    initialEnd: number;
  }>({ pointerX: 0, initialStart: 0, initialEnd: 0 });
  const [hoverSec, setHoverSec] = useState<number | null>(null);

  const secFromClientX = useCallback(
    (clientX: number): number => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || durationSec <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return ratio * durationSec;
    },
    [durationSec]
  );

  // Draw waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(300, Math.floor(rect.width));
      const height = 196;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, width, height);

      const topRailH = 22;
      const rulerH = 24;
      const waveTop = topRailH;
      const waveHeight = height - topRailH - rulerH;
      const midY = waveTop + waveHeight / 2;

      // Subtle background grid lines
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.04)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, midY);
      ctx.lineTo(width, midY);
      ctx.stroke();

      // Section markers along top rail
      if (sections.length > 0 && durationSec > 0) {
        sections.forEach((sec, idx) => {
          const x1 = (sec.sectionStartSec / durationSec) * width;
          const x2 = (sec.sectionEndSec / durationSec) * width;
          const w = Math.max(2, x2 - x1);
          ctx.fillStyle = idx % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.015)';
          ctx.fillRect(x1, 0, w, topRailH - 2);

          if (w > 46) {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
            ctx.font = '500 10px "DM Sans", sans-serif';
            ctx.fillText(sec.sectionName, x1 + 6, 14, w - 10);
          }
        });
      }

      const selX1 = durationSec > 0 ? (clipStartSec / durationSec) * width : 0;
      const selX2 = durationSec > 0 ? (clipEndSec / durationSec) * width : width;
      const selW = Math.max(4, selX2 - selX1);

      // Selected 30s window subtle fill
      ctx.fillStyle = 'rgba(229, 169, 60, 0.09)';
      ctx.fillRect(selX1, waveTop, selW, waveHeight);

      // Draw waveform bars
      const count = peaks.length;
      const barPitch = width / count;
      const barW = Math.max(1.5, barPitch * 0.62);

      for (let i = 0; i < count; i++) {
        const amp = peaks[i];
        const x = i * barPitch;
        const barCenterSec = ((i + 0.5) / count) * durationSec;
        const insideSelection =
          barCenterSec >= clipStartSec && barCenterSec <= clipEndSec;

        const maxBarH = waveHeight * 0.84;
        const h = Math.max(3, amp * maxBarH);
        const y = midY - h / 2;

        ctx.fillStyle = insideSelection ? '#E5A93C' : '#334155';
        ctx.fillRect(x, y, barW, h);
      }

      // Auto fade-in / fade-out envelope curve inside selected region
      if (durationSec > 0 && selW > 18) {
        const clipDur = Math.max(0.5, clipEndSec - clipStartSec);
        const fadeInPx =
          (Math.min(DEFAULT_FADE_IN_SEC, clipDur * 0.25) / durationSec) * width;
        const fadeOutPx =
          (Math.min(DEFAULT_FADE_OUT_SEC, clipDur * 0.3) / durationSec) * width;

        ctx.strokeStyle = 'rgba(252, 211, 77, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(selX1, waveTop + waveHeight - 4);
        ctx.quadraticCurveTo(
          selX1 + fadeInPx * 0.5,
          waveTop + waveHeight * 0.4,
          selX1 + fadeInPx,
          waveTop + 6
        );
        ctx.lineTo(selX2 - fadeOutPx, waveTop + 6);
        ctx.quadraticCurveTo(
          selX2 - fadeOutPx * 0.5,
          waveTop + waveHeight * 0.4,
          selX2,
          waveTop + waveHeight - 4
        );
        ctx.stroke();
      }

      // Selection boundary rails
      ctx.strokeStyle = '#E5A93C';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(selX1, waveTop);
      ctx.lineTo(selX1, waveTop + waveHeight);
      ctx.moveTo(selX2, waveTop);
      ctx.lineTo(selX2, waveTop + waveHeight);
      ctx.stroke();

      // Time ruler ticks
      ctx.fillStyle = '#0F131B';
      ctx.fillRect(0, height - rulerH, width, rulerH);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, height - rulerH);
      ctx.lineTo(width, height - rulerH);
      ctx.stroke();

      if (durationSec > 0) {
        const tickCount = Math.min(10, Math.max(4, Math.floor(width / 110)));
        const stepSec = durationSec / tickCount;
        ctx.fillStyle = '#94A3B8';
        ctx.font = '400 10px "JetBrains Mono", monospace';
        for (let i = 0; i <= tickCount; i++) {
          const sec = i * stepSec;
          const tx = (sec / durationSec) * width;
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(tx, height - rulerH, 1, 5);
          if (i < tickCount) {
            ctx.fillStyle = '#94A3B8';
            ctx.fillText(formatTimecode(sec), Math.min(width - 48, tx + 4), height - 7);
          }
        }
      }

      // Playhead cursor
      if (playheadSec !== null && durationSec > 0) {
        const px = (Math.max(0, Math.min(durationSec, playheadSec)) / durationSec) * width;
        ctx.strokeStyle = isPlaying ? '#FFFFFF' : 'rgba(255, 255, 255, 0.7)';
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        ctx.moveTo(px, waveTop);
        ctx.lineTo(px, height - rulerH);
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(px, waveTop + 4, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(container);
    return () => observer.disconnect();
  }, [peaks, durationSec, clipStartSec, clipEndSec, playheadSec, isPlaying, sections]);

  // Global pointer drag handling
  useEffect(() => {
    if (dragMode === 'none') return;

    const handleMove = (e: PointerEvent) => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || durationSec <= 0) return;

      const deltaPx = e.clientX - dragOriginRef.current.pointerX;
      const deltaSec = (deltaPx / rect.width) * durationSec;
      const { initialStart, initialEnd } = dragOriginRef.current;
      const minSpan = Math.min(5, durationSec);
      const maxSpan = Math.min(45, durationSec);

      if (dragMode === 'start') {
        const nextStart = Math.max(
          0,
          Math.min(initialEnd - minSpan, initialStart + deltaSec)
        );
        const clampedStart = Math.max(nextStart, initialEnd - maxSpan);
        onRangeChange(Number(clampedStart.toFixed(1)), initialEnd);
      } else if (dragMode === 'end') {
        const nextEnd = Math.min(
          durationSec,
          Math.max(initialStart + minSpan, initialEnd + deltaSec)
        );
        const clampedEnd = Math.min(nextEnd, initialStart + maxSpan);
        onRangeChange(initialStart, Number(clampedEnd.toFixed(1)));
      } else if (dragMode === 'window') {
        const span = initialEnd - initialStart;
        const nextStart = Math.max(
          0,
          Math.min(durationSec - span, initialStart + deltaSec)
        );
        onRangeChange(
          Number(nextStart.toFixed(1)),
          Number((nextStart + span).toFixed(1))
        );
      }
    };

    const handleUp = () => setDragMode('none');

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [dragMode, durationSec, onRangeChange]);

  const startPct = durationSec > 0 ? (clipStartSec / durationSec) * 100 : 0;
  const endPct = durationSec > 0 ? (clipEndSec / durationSec) * 100 : 100;
  const clipDuration = Math.max(0, clipEndSec - clipStartSec);
  const defaultTarget = Math.min(DEFAULT_RINGTONE_DURATION_SEC, durationSec);
  const isModifiedFromDefault = Math.abs(clipDuration - defaultTarget) > 0.25;

  const snapBackTo30s = () => {
    const target = Math.min(DEFAULT_RINGTONE_DURATION_SEC, durationSec);
    let nextEnd = clipStartSec + target;
    let nextStart = clipStartSec;
    if (nextEnd > durationSec) {
      nextEnd = durationSec;
      nextStart = Math.max(0, durationSec - target);
    }
    onRangeChange(Number(nextStart.toFixed(1)), Number(nextEnd.toFixed(1)));
  };

  return (
    <div className="space-y-3">
      {/* Numeric Timecode & Auto-Mastering Spec Strip */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex flex-wrap items-center gap-3 font-mono tabular-nums text-slate-300">
          <span>
            Start <strong className="text-[#E5A93C]">{formatTimecode(clipStartSec)}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>
            End <strong className="text-[#E5A93C]">{formatTimecode(clipEndSec)}</strong>
          </span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span>
            Clip <strong className="text-slate-100">{clipDuration.toFixed(1)}s</strong>
          </span>
          {hoverSec !== null && (
            <>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <span className="text-slate-400">Cursor {formatTimecode(hoverSec)}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs text-slate-400">
          <span>Auto Fade In 1.5s · Fade Out 2.0s · Normalized</span>
          {isModifiedFromDefault && (
            <button
              type="button"
              onClick={snapBackTo30s}
              className="px-2.5 py-1 rounded border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset to {defaultTarget.toFixed(0)}s
            </button>
          )}
        </div>
      </div>

      {/* Interactive Waveform Canvas & Draggable Handles */}
      <div
        ref={containerRef}
        className="relative w-full h-[196px] rounded-lg border border-white/10 bg-[#0D1119] overflow-hidden select-none"
        onPointerMove={(e) => setHoverSec(secFromClientX(e.clientX))}
        onPointerLeave={() => setHoverSec(null)}
        onClick={(e) => {
          if (dragMode !== 'none' || !onSeek) return;
          const clickedSec = secFromClientX(e.clientX);
          onSeek(clickedSec);
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full cursor-pointer" />

        {/* Draggable Top Window Mover */}
        <div
          role="slider"
          aria-label="Move 30 second ringtone window"
          aria-valuemin={0}
          aria-valuemax={Math.round(durationSec)}
          aria-valuenow={Math.round(clipStartSec)}
          tabIndex={0}
          style={{
            left: `${startPct}%`,
            width: `${Math.max(1, endPct - startPct)}%`,
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
            dragOriginRef.current = {
              pointerX: e.clientX,
              initialStart: clipStartSec,
              initialEnd: clipEndSec,
            };
            setDragMode('window');
          }}
          className="absolute top-[22px] h-5 cursor-grab active:cursor-grabbing bg-[#E5A93C]/20 hover:bg-[#E5A93C]/35 border-b border-[#E5A93C]/60 transition-colors flex items-center justify-center"
        >
          <span className="text-[10px] font-mono tabular-nums text-amber-200/90 pointer-events-none truncate px-2">
            Drag Window ({clipDuration.toFixed(0)}s)
          </span>
        </div>

        {/* Left Start Handle */}
        <button
          type="button"
          aria-label="Adjust ringtone start handle"
          style={{ left: `calc(${startPct}% - 7px)` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            dragOriginRef.current = {
              pointerX: e.clientX,
              initialStart: clipStartSec,
              initialEnd: clipEndSec,
            };
            setDragMode('start');
          }}
          className="absolute top-[22px] bottom-[24px] w-3.5 cursor-ew-resize group flex items-center justify-center focus:outline-none"
        >
          <span className="w-1.5 h-10 rounded-sm bg-[#E5A93C] group-hover:scale-y-110 transition-transform shadow-sm" />
        </button>

        {/* Right End Handle */}
        <button
          type="button"
          aria-label="Adjust ringtone end handle"
          style={{ left: `calc(${endPct}% - 7px)` }}
          onPointerDown={(e) => {
            e.stopPropagation();
            dragOriginRef.current = {
              pointerX: e.clientX,
              initialStart: clipStartSec,
              initialEnd: clipEndSec,
            };
            setDragMode('end');
          }}
          className="absolute top-[22px] bottom-[24px] w-3.5 cursor-ew-resize group flex items-center justify-center focus:outline-none"
        >
          <span className="w-1.5 h-10 rounded-sm bg-[#E5A93C] group-hover:scale-y-110 transition-transform shadow-sm" />
        </button>
      </div>
    </div>
  );
};
