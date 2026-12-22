import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ZoomIn, ZoomOut, Maximize2, RotateCcw } from 'lucide-react';
import {
  DEFAULT_FADE_IN_SEC,
  DEFAULT_FADE_OUT_SEC,
  DEFAULT_RINGTONE_DURATION_SEC,
  SongSectionItem,
} from '../types/ringtone';
import {
  extractWaveformWindowPeaks,
  formatTimecode,
  formatTimecodeMs,
} from '../utils/audioEngine';

interface WaveformStudioCanvasProps {
  peaks: number[];
  audioBuffer?: AudioBuffer;
  durationSec: number;
  clipStartSec: number;
  clipEndSec: number;
  playheadSec: number | null;
  isPlaying: boolean;
  sections?: SongSectionItem[];
  theme?: 'dark' | 'light';
  onRangeChange: (startSec: number, endSec: number) => void;
  onSeek?: (sec: number) => void;
}

type DragMode = 'none' | 'start' | 'end' | 'window' | 'pan';

const MIN_ZOOM = 1;
const MAX_ZOOM = 32;
const ZOOM_STEPS = [1, 2, 4, 8, 16, 32] as const;

export const WaveformStudioCanvas: React.FC<WaveformStudioCanvasProps> = ({
  peaks,
  audioBuffer,
  durationSec,
  clipStartSec,
  clipEndSec,
  playheadSec,
  isPlaying,
  sections = [],
  theme = 'dark',
  onRangeChange,
  onSeek,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const panTrackRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [viewStartSec, setViewStartSec] = useState<number>(0);

  const [dragMode, setDragMode] = useState<DragMode>('none');
  const dragOriginRef = useRef<{
    pointerX: number;
    initialStart: number;
    initialEnd: number;
    initialViewStart: number;
  }>({ pointerX: 0, initialStart: 0, initialEnd: 0, initialViewStart: 0 });
  const [hoverSec, setHoverSec] = useState<number | null>(null);

  const viewSpanSec = durationSec > 0 ? durationSec / zoomLevel : 0;
  const clampedViewStart =
    durationSec > 0
      ? Math.max(0, Math.min(durationSec - viewSpanSec, viewStartSec))
      : 0;
  const viewEndSec = clampedViewStart + viewSpanSec;

  useEffect(() => {
    setZoomLevel(1);
    setViewStartSec(0);
  }, [durationSec]);

  const visiblePeaks = useMemo(() => {
    if (durationSec <= 0) return peaks;
    if (zoomLevel <= 1.05 || !audioBuffer) {
      if (zoomLevel <= 1.05) return peaks;
      const startRatio = clampedViewStart / durationSec;
      const endRatio = viewEndSec / durationSec;
      const i0 = Math.max(0, Math.floor(startRatio * peaks.length));
      const i1 = Math.min(peaks.length, Math.max(i0 + 1, Math.ceil(endRatio * peaks.length)));
      return peaks.slice(i0, i1);
    }
    return extractWaveformWindowPeaks(audioBuffer, clampedViewStart, viewEndSec, 360);
  }, [audioBuffer, clampedViewStart, durationSec, peaks, viewEndSec, zoomLevel]);

  const applyZoom = useCallback(
    (nextZoomRaw: number, anchorSec?: number) => {
      if (durationSec <= 0) return;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, nextZoomRaw));
      const nextSpan = durationSec / nextZoom;

      const defaultAnchor =
        playheadSec !== null &&
        playheadSec >= clampedViewStart &&
        playheadSec <= viewEndSec
          ? playheadSec
          : (clipStartSec + clipEndSec) / 2;

      const anchor = Math.max(0, Math.min(durationSec, anchorSec ?? defaultAnchor));
      const anchorRatioInView =
        viewSpanSec > 0
          ? Math.max(0, Math.min(1, (anchor - clampedViewStart) / viewSpanSec))
          : 0.5;

      const targetStart =
        nextZoom === 1
          ? 0
          : anchor - (anchor >= clampedViewStart && anchor <= viewEndSec ? anchorRatioInView : 0.5) * nextSpan;

      const boundedStart = Math.max(0, Math.min(durationSec - nextSpan, targetStart));
      setZoomLevel(nextZoom);
      setViewStartSec(boundedStart);
    },
    [
      clampedViewStart,
      clipEndSec,
      clipStartSec,
      durationSec,
      playheadSec,
      viewEndSec,
      viewSpanSec,
    ]
  );

  const handleZoomIn = () => {
    const nextStep = ZOOM_STEPS.find((step) => step > zoomLevel + 0.05) ?? MAX_ZOOM;
    applyZoom(nextStep);
  };

  const handleZoomOut = () => {
    const prevSteps = [...ZOOM_STEPS].reverse();
    const prevStep = prevSteps.find((step) => step < zoomLevel - 0.05) ?? MIN_ZOOM;
    applyZoom(prevStep);
  };

  const handleFitSelection = () => {
    if (durationSec <= 0) return;
    const clipSpan = Math.max(1, clipEndSec - clipStartSec);
    const paddedSpan = Math.min(durationSec, clipSpan * 1.35);
    const targetZoom = Math.max(
      MIN_ZOOM,
      Math.min(MAX_ZOOM, Number((durationSec / paddedSpan).toFixed(2)))
    );
    const nextSpan = durationSec / targetZoom;
    const clipCenter = (clipStartSec + clipEndSec) / 2;
    const nextStart = Math.max(0, Math.min(durationSec - nextSpan, clipCenter - nextSpan / 2));
    setZoomLevel(targetZoom);
    setViewStartSec(nextStart);
  };

  const handleResetZoom = () => {
    setZoomLevel(1);
    setViewStartSec(0);
  };

  const secFromClientX = useCallback(
    (clientX: number): number => {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || viewSpanSec <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return clampedViewStart + ratio * viewSpanSec;
    },
    [clampedViewStart, viewSpanSec]
  );

  const canvasSizeRef = useRef<{ width: number; height: number; dpr: number }>({
    width: 600,
    height: 192,
    dpr: 1,
  });

  const particlesRef = useRef<
    Array<{
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
      life: number;
      maxLife: number;
      rgb: string;
    }>
  >([]);

  const renderStateRef = useRef({
    visiblePeaks,
    durationSec,
    clipStartSec,
    clipEndSec,
    playheadSec,
    isPlaying,
    sections,
    theme,
    clampedViewStart,
    viewEndSec,
    viewSpanSec,
  });

  renderStateRef.current = {
    visiblePeaks,
    durationSec,
    clipStartSec,
    clipEndSec,
    playheadSec,
    isPlaying,
    sections,
    theme,
    clampedViewStart,
    viewEndSec,
    viewSpanSec,
  };

  const drawCanvasFrame = useCallback((dtSec = 0) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height, dpr } = canvasSizeRef.current;
    const {
      visiblePeaks: curPeaks,
      durationSec: curDur,
      clipStartSec: curStart,
      clipEndSec: curEnd,
      playheadSec: curPlayhead,
      isPlaying: curPlaying,
      sections: curSections,
      theme: curTheme,
      clampedViewStart: curViewStart,
      viewEndSec: curViewEnd,
      viewSpanSec: curViewSpan,
    } = renderStateRef.current;

    const isLight = curTheme === 'light';

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const topRailH = 22;
    const rulerH = 24;
    const waveTop = topRailH;
    const waveHeight = height - topRailH - rulerH;
    const midY = waveTop + waveHeight / 2;

    const span = Math.max(0.001, curViewSpan);
    const timeToX = (t: number) => ((t - curViewStart) / span) * width;

    ctx.strokeStyle = isLight ? 'rgba(17, 20, 18, 0.08)' : 'rgba(255, 253, 246, 0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(width, midY);
    ctx.stroke();

    if (curSections.length > 0 && curDur > 0) {
      curSections.forEach((sec, idx) => {
        if (sec.sectionEndSec < curViewStart || sec.sectionStartSec > curViewEnd) {
          return;
        }
        const x1 = Math.max(0, timeToX(sec.sectionStartSec));
        const x2 = Math.min(width, timeToX(sec.sectionEndSec));
        const w = Math.max(2, x2 - x1);
        ctx.fillStyle = isLight
          ? idx % 2 === 0
            ? 'rgba(17, 20, 18, 0.05)'
            : 'rgba(17, 20, 18, 0.02)'
          : idx % 2 === 0
            ? 'rgba(255, 253, 246, 0.04)'
            : 'rgba(255, 253, 246, 0.015)';
        ctx.fillRect(x1, 0, w, topRailH - 2);

        if (w > 46) {
          ctx.fillStyle = isLight ? 'rgba(29, 107, 119, 0.92)' : 'rgba(158, 211, 220, 0.85)';
          ctx.font = '500 10px "DM Sans", sans-serif';
          ctx.fillText(sec.sectionName, x1 + 6, 14, w - 10);
        }
      });
    }

    const rawSelX1 = timeToX(curStart);
    const rawSelX2 = timeToX(curEnd);
    const clampedSelX1 = Math.max(0, Math.min(width, rawSelX1));
    const clampedSelX2 = Math.max(0, Math.min(width, rawSelX2));
    const visibleSelW = Math.max(0, clampedSelX2 - clampedSelX1);

    if (visibleSelW > 0) {
      ctx.fillStyle = isLight ? 'rgba(6, 154, 0, 0.14)' : 'rgba(8, 203, 0, 0.14)';
      ctx.fillRect(clampedSelX1, waveTop, visibleSelW, waveHeight);
    }

    const count = curPeaks.length;
    const playheadX =
      curPlayhead !== null &&
      curDur > 0 &&
      curPlayhead >= curViewStart &&
      curPlayhead <= curViewEnd
        ? timeToX(curPlayhead)
        : null;

    let playheadAmp = 0.25;
    if (count > 0 && curPlayhead !== null && span > 0) {
      const normIdx = Math.max(
        0,
        Math.min(count - 1, Math.floor(((curPlayhead - curViewStart) / span) * count))
      );
      playheadAmp = curPeaks[normIdx] ?? 0.25;
    }

    if (count > 0) {
      const barPitch = width / count;
      const barW = Math.max(1.5, barPitch * 0.62);

      for (let i = 0; i < count; i++) {
        const amp = curPeaks[i];
        const x = i * barPitch;
        const barCenterSec = curViewStart + ((i + 0.5) / count) * span;
        const insideSelection = barCenterSec >= curStart && barCenterSec <= curEnd;

        const maxBarH = waveHeight * 0.84;
        const h = Math.max(3, amp * maxBarH);
        const y = midY - h / 2;

        // Subtle luminous highlight on waveform bars right around active playhead
        if (curPlaying && playheadX !== null) {
          const distPx = Math.abs(x + barW * 0.5 - playheadX);
          if (distPx < 16) {
            const boost = 1 - distPx / 16;
            ctx.fillStyle = insideSelection
              ? isLight
                ? `rgba(${Math.round(6 + boost * 35)}, ${Math.round(145 + boost * 55)}, 0, 1)`
                : `rgba(${Math.round(8 + boost * 195)}, ${Math.round(203 + boost * 50)}, ${Math.round(boost * 160)}, 1)`
              : isLight
                ? `rgba(11, 107, 158, ${(0.42 + boost * 0.48).toFixed(2)})`
                : `rgba(151, 215, 255, ${(0.35 + boost * 0.55).toFixed(2)})`;
            ctx.fillRect(x, y, barW, h);
            continue;
          }
        }

        ctx.fillStyle = insideSelection
          ? isLight
            ? 'rgb(6, 154, 0)'
            : 'rgb(8, 203, 0)'
          : isLight
            ? 'rgba(29, 107, 119, 0.34)'
            : 'rgba(158, 211, 220, 0.28)';
        ctx.fillRect(x, y, barW, h);
      }
    }

    // Live audio-reactive particle simulation inside the waveform chamber
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const particles = particlesRef.current;

    if (!prefersReducedMotion && curPlaying && playheadX !== null && dtSec > 0) {
      const spawnBudget = Math.min(4, Math.floor(1 + playheadAmp * 3.2 + Math.random() * 0.9));
      const crestHalfH = Math.max(8, playheadAmp * waveHeight * 0.42);
      const basePalette = isLight
        ? ['6, 150, 0', '11, 107, 158', '29, 107, 119']
        : ['8, 203, 0', '151, 215, 255', '158, 211, 220'];
      const peakPalette = isLight
        ? ['184, 93, 0', '168, 74, 36', '6, 150, 0', '11, 107, 158']
        : ['255, 162, 57', '255, 185, 150', '8, 203, 0', '151, 215, 255'];

      for (let s = 0; s < spawnBudget && particles.length < 72; s++) {
        const isPeakBurst = playheadAmp > 0.56 && Math.random() < 0.45;
        const palette = isPeakBurst ? peakPalette : basePalette;
        const dirSign = Math.random() < 0.5 ? -1 : 1;
        const anchorY = midY + dirSign * crestHalfH * (0.35 + Math.random() * 0.65);

        particles.push({
          x: playheadX + (Math.random() - 0.5) * 6,
          y: anchorY,
          vx: -14 - Math.random() * 34 + (Math.random() - 0.35) * 14,
          vy: dirSign * (14 + playheadAmp * 42 * Math.random()) + (Math.random() - 0.5) * 12,
          radius: isPeakBurst ? 1.8 + Math.random() * 2.2 : 1.1 + Math.random() * 1.6,
          life: 0,
          maxLife: 0.42 + Math.random() * 0.58,
          rgb: palette[Math.floor(Math.random() * palette.length)],
        });
      }

      // Gentle ambient rhythmic embers along active clip region during playback
      if (visibleSelW > 20 && Math.random() < 0.35 + playheadAmp * 0.45 && particles.length < 72) {
        const rx = clampedSelX1 + Math.random() * visibleSelW;
        const dirSign = Math.random() < 0.5 ? -1 : 1;
        particles.push({
          x: rx,
          y: midY + dirSign * (6 + Math.random() * waveHeight * 0.24),
          vx: (Math.random() - 0.5) * 16,
          vy: dirSign * (8 + Math.random() * 18),
          radius: 1 + Math.random() * 1.3,
          life: 0,
          maxLife: 0.55 + Math.random() * 0.55,
          rgb: isLight
            ? Math.random() < 0.6
              ? '6, 150, 0'
              : '11, 107, 158'
            : Math.random() < 0.6
              ? '8, 203, 0'
              : '151, 215, 255',
        });
      }
    }

    if (particles.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, waveTop, width, waveHeight);
      ctx.clip();
      ctx.globalCompositeOperation = isLight ? 'source-over' : 'lighter';

      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i];
        p.life += dtSec;
        if (p.life >= p.maxLife || prefersReducedMotion) {
          particles.splice(i, 1);
          continue;
        }

        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        p.vx *= Math.pow(0.92, dtSec * 60);
        p.vy *= Math.pow(0.94, dtSec * 60);

        const progress = p.life / p.maxLife;
        const alpha = Math.sin(Math.min(1, progress * 3.5) * (Math.PI / 2)) * (1 - progress);
        if (alpha <= 0.01) continue;

        // Soft glowing outer halo
        ctx.fillStyle = `rgba(${p.rgb}, ${(alpha * 0.34).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius * 2.5, 0, Math.PI * 2);
        ctx.fill();

        // Crisp spark core + subtle motion tail
        ctx.fillStyle = `rgba(${p.rgb}, ${(alpha * 0.92).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = `rgba(${p.rgb}, ${(alpha * 0.55).toFixed(3)})`;
        ctx.lineWidth = Math.max(0.8, p.radius * 0.75);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
        ctx.stroke();
      }
      ctx.restore();
    }

    const fullSelW = rawSelX2 - rawSelX1;
    if (curDur > 0 && fullSelW > 18 && visibleSelW > 0) {
      const clipDur = Math.max(0.5, curEnd - curStart);
      const fadeInPx =
        (Math.min(DEFAULT_FADE_IN_SEC, clipDur * 0.25) / span) * width;
      const fadeOutPx =
        (Math.min(DEFAULT_FADE_OUT_SEC, clipDur * 0.3) / span) * width;

      ctx.save();
      ctx.beginPath();
      ctx.rect(0, waveTop, width, waveHeight);
      ctx.clip();

      ctx.strokeStyle = isLight ? 'rgba(11, 107, 158, 0.9)' : 'rgba(151, 215, 255, 0.85)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(rawSelX1, waveTop + waveHeight - 4);
      ctx.quadraticCurveTo(
        rawSelX1 + fadeInPx * 0.5,
        waveTop + waveHeight * 0.4,
        rawSelX1 + fadeInPx,
        waveTop + 6
      );
      ctx.lineTo(rawSelX2 - fadeOutPx, waveTop + 6);
      ctx.quadraticCurveTo(
        rawSelX2 - fadeOutPx * 0.5,
        waveTop + waveHeight * 0.4,
        rawSelX2,
        waveTop + waveHeight - 4
      );
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = isLight ? 'rgb(6, 154, 0)' : 'rgb(8, 203, 0)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (rawSelX1 >= -1 && rawSelX1 <= width + 1) {
      ctx.moveTo(rawSelX1, waveTop);
      ctx.lineTo(rawSelX1, waveTop + waveHeight);
    }
    if (rawSelX2 >= -1 && rawSelX2 <= width + 1) {
      ctx.moveTo(rawSelX2, waveTop);
      ctx.lineTo(rawSelX2, waveTop + waveHeight);
    }
    ctx.stroke();

    ctx.fillStyle = isLight ? 'rgba(241, 245, 249, 0.90)' : 'rgba(8, 10, 14, 0.90)';
    ctx.fillRect(0, height - rulerH, width, rulerH);
    ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.10)' : 'rgba(255, 253, 246, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, height - rulerH);
    ctx.lineTo(width, height - rulerH);
    ctx.stroke();

    if (curDur > 0 && curViewSpan > 0) {
      const tickCount = Math.min(10, Math.max(4, Math.floor(width / 100)));
      const stepSec = curViewSpan / tickCount;
      const useMsLabels = curViewSpan <= 25;
      ctx.font = '400 10px "JetBrains Mono", monospace';
      for (let i = 0; i <= tickCount; i++) {
        const sec = curViewStart + i * stepSec;
        const tx = (i / tickCount) * width;
        ctx.fillStyle = isLight ? 'rgba(17, 20, 18, 0.28)' : 'rgba(255, 253, 246, 0.2)';
        ctx.fillRect(tx, height - rulerH, 1, 5);
        if (i < tickCount) {
          ctx.fillStyle = isLight ? 'rgb(11, 107, 158)' : 'rgb(151, 215, 255)';
          const label = useMsLabels ? formatTimecodeMs(sec) : formatTimecode(sec);
          ctx.fillText(label, Math.min(width - 62, tx + 4), height - 7);
        }
      }
    }

    if (playheadX !== null) {
      if (curPlaying) {
        ctx.save();
        ctx.strokeStyle = isLight ? 'rgba(6, 154, 0, 0.32)' : 'rgba(8, 203, 0, 0.45)';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(playheadX, waveTop);
        ctx.lineTo(playheadX, height - rulerH);
        ctx.stroke();
        ctx.restore();
      }

      ctx.strokeStyle = isLight
        ? curPlaying
          ? 'rgb(17, 20, 18)'
          : 'rgba(17, 20, 18, 0.78)'
        : curPlaying
          ? 'rgb(255, 253, 246)'
          : 'rgba(255, 253, 246, 0.78)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(playheadX, waveTop);
      ctx.lineTo(playheadX, height - rulerH);
      ctx.stroke();

      ctx.fillStyle = isLight ? 'rgb(184, 93, 0)' : 'rgb(255, 162, 57)';
      ctx.beginPath();
      ctx.arc(playheadX, waveTop + 4, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }, []);

  // Size canvas cleanly via ResizeObserver without wiping frames on every playhead update
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width));
      const height = 192;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = width * dpr;
      canvas.height = height * dpr;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      canvasSizeRef.current = { width, height, dpr };
      drawCanvasFrame(0);
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [drawCanvasFrame]);

  // Redraw immediately when non-animated waveform props change
  useEffect(() => {
    drawCanvasFrame(0);
  }, [
    drawCanvasFrame,
    visiblePeaks,
    durationSec,
    clipStartSec,
    clipEndSec,
    playheadSec,
    isPlaying,
    sections,
    theme,
    clampedViewStart,
    viewEndSec,
    viewSpanSec,
  ]);

  // Smooth 60fps particle animation loop active only while playing or fading out particles
  useEffect(() => {
    if (!isPlaying && particlesRef.current.length === 0) return;

    let rafId = 0;
    let lastTs = performance.now();

    const step = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      drawCanvasFrame(dt);

      if (renderStateRef.current.isPlaying || particlesRef.current.length > 0) {
        rafId = requestAnimationFrame(step);
      }
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, drawCanvasFrame]);

  useEffect(() => {
    if (dragMode === 'none') return;

    const handleMove = (e: PointerEvent) => {
      if (dragMode === 'pan') {
        const panRect = panTrackRef.current?.getBoundingClientRect();
        if (!panRect || panRect.width <= 0 || durationSec <= 0) return;
        const deltaPx = e.clientX - dragOriginRef.current.pointerX;
        const deltaSec = (deltaPx / panRect.width) * durationSec;
        const nextViewStart = Math.max(
          0,
          Math.min(durationSec - viewSpanSec, dragOriginRef.current.initialViewStart + deltaSec)
        );
        setViewStartSec(nextViewStart);
        return;
      }

      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0 || viewSpanSec <= 0 || durationSec <= 0) return;

      const deltaPx = e.clientX - dragOriginRef.current.pointerX;
      const deltaSec = (deltaPx / rect.width) * viewSpanSec;
      const { initialStart, initialEnd } = dragOriginRef.current;
      const minSpan = Math.min(5, durationSec);
      const maxSpan = Math.min(45, durationSec);

      if (dragMode === 'start') {
        const nextStart = Math.max(
          0,
          Math.min(initialEnd - minSpan, initialStart + deltaSec)
        );
        const clampedStart = Math.max(nextStart, initialEnd - maxSpan);
        onRangeChange(Number(clampedStart.toFixed(3)), Number(initialEnd.toFixed(3)));
      } else if (dragMode === 'end') {
        const nextEnd = Math.min(
          durationSec,
          Math.max(initialStart + minSpan, initialEnd + deltaSec)
        );
        const clampedEnd = Math.min(nextEnd, initialStart + maxSpan);
        onRangeChange(Number(initialStart.toFixed(3)), Number(clampedEnd.toFixed(3)));
      } else if (dragMode === 'window') {
        const span = initialEnd - initialStart;
        const nextStart = Math.max(
          0,
          Math.min(durationSec - span, initialStart + deltaSec)
        );
        onRangeChange(
          Number(nextStart.toFixed(3)),
          Number((nextStart + span).toFixed(3))
        );
      }
    };

    const handleUp = () => setDragMode('none');

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [dragMode, durationSec, onRangeChange, viewSpanSec]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (durationSec <= 0) return;

    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.35 : 1 / 1.35;
      const pointerSec = secFromClientX(e.clientX);
      applyZoom(zoomLevel * factor, pointerSec);
      return;
    }

    if (zoomLevel > 1 && (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey)) {
      e.preventDefault();
      const deltaPx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      const rect = containerRef.current?.getBoundingClientRect();
      const width = rect?.width || 600;
      const deltaSec = (deltaPx / width) * viewSpanSec;
      setViewStartSec((prev) =>
        Math.max(0, Math.min(durationSec - viewSpanSec, prev + deltaSec))
      );
    }
  };

  const startPct =
    viewSpanSec > 0 ? ((clipStartSec - clampedViewStart) / viewSpanSec) * 100 : 0;
  const endPct =
    viewSpanSec > 0 ? ((clipEndSec - clampedViewStart) / viewSpanSec) * 100 : 100;
  const visibleWindowStartPct = Math.max(0, Math.min(100, startPct));
  const visibleWindowEndPct = Math.max(0, Math.min(100, endPct));
  const showStartHandle = startPct >= -2 && startPct <= 102;
  const showEndHandle = endPct >= -2 && endPct <= 102;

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
    onRangeChange(Number(nextStart.toFixed(3)), Number(nextEnd.toFixed(3)));
  };

  const overviewClipLeftPct = durationSec > 0 ? (clipStartSec / durationSec) * 100 : 0;
  const overviewClipWidthPct =
    durationSec > 0 ? ((clipEndSec - clipStartSec) / durationSec) * 100 : 100;
  const overviewViewLeftPct = durationSec > 0 ? (clampedViewStart / durationSec) * 100 : 0;
  const overviewViewWidthPct = durationSec > 0 ? (viewSpanSec / durationSec) * 100 : 100;

  return (
    <div className="space-y-3">
      {/* Millisecond Readout & Touch Zoom Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-2.5 lg:gap-4 text-xs">
        <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-3 font-mono tabular-nums">
          <div className="min-w-0 rounded-xl sm:rounded-none border border-[var(--st-border)] sm:border-0 bg-[var(--st-well)] sm:bg-transparent px-2.5 py-1.5 sm:p-0">
            <span className="text-[10px] text-[var(--st-ink-faint)] block sm:inline sm:mr-1">START</span>
            <strong className="text-[var(--st-green-ink)] truncate block sm:inline">
              {formatTimecodeMs(clipStartSec)}
            </strong>
          </div>
          <div className="min-w-0 rounded-xl sm:rounded-none border border-[var(--st-border)] sm:border-0 bg-[var(--st-well)] sm:bg-transparent px-2.5 py-1.5 sm:p-0">
            <span className="text-[10px] text-[var(--st-ink-faint)] block sm:inline sm:mr-1">END</span>
            <strong className="text-[var(--st-green-ink)] truncate block sm:inline">
              {formatTimecodeMs(clipEndSec)}
            </strong>
          </div>
          <div className="min-w-0 rounded-xl sm:rounded-none border border-[var(--st-border)] sm:border-0 bg-[var(--st-well)] sm:bg-transparent px-2.5 py-1.5 sm:p-0 text-right sm:text-left">
            <span className="text-[10px] text-[var(--st-ink-faint)] block sm:inline sm:mr-1">CLIP</span>
            <strong className="text-[var(--st-sky-ink)] truncate block sm:inline">
              {clipDuration.toFixed(3)}s
            </strong>
          </div>
          {hoverSec !== null && (
            <span className="hidden sm:inline text-[var(--st-aqua-ink)]">
              · {formatTimecodeMs(hoverSec)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between sm:justify-end gap-2">
          <div
            role="group"
            aria-label="Waveform zoom controls"
            className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--st-well)] border border-[var(--st-border)] w-full sm:w-auto justify-between sm:justify-start"
          >
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleZoomOut}
                disabled={zoomLevel <= MIN_ZOOM}
                aria-label="Zoom out waveform"
                title="Zoom out"
                className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] rounded-lg text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)] disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center justify-center cursor-pointer"
              >
                <ZoomOut className="w-4 h-4" />
              </button>

              <span
                className="min-w-[40px] text-center font-mono tabular-nums text-xs font-bold text-[var(--st-sky-ink)] select-none"
                aria-live="polite"
              >
                {zoomLevel >= 10 ? Math.round(zoomLevel) : Number(zoomLevel.toFixed(1))}x
              </span>

              <button
                type="button"
                onClick={handleZoomIn}
                disabled={zoomLevel >= MAX_ZOOM}
                aria-label="Zoom in waveform"
                title="Zoom in"
                className="min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] rounded-lg text-[var(--st-ink-muted)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)] disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center justify-center cursor-pointer"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleFitSelection}
                className="min-h-[44px] sm:min-h-[40px] px-3 rounded-lg text-xs font-semibold text-[var(--st-ink)] hover:text-[var(--st-accent-ink)] hover:bg-[var(--st-hover-bg)] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Maximize2 className="w-3.5 h-3.5 shrink-0" />
                <span>Fit</span>
              </button>

              {zoomLevel > 1.05 && (
                <button
                  type="button"
                  onClick={handleResetZoom}
                  className="min-h-[44px] sm:min-h-[40px] px-3 rounded-lg text-xs font-semibold text-[var(--st-aqua-ink)] hover:text-[var(--st-ink)] hover:bg-[var(--st-hover-bg)] transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                  <span>1x</span>
                </button>
              )}
            </div>
          </div>

          {isModifiedFromDefault && (
            <button
              type="button"
              onClick={snapBackTo30s}
              className="min-h-[44px] sm:min-h-[40px] w-full sm:w-auto px-3.5 py-1.5 rounded-full border border-[var(--st-border)] bg-[var(--st-well)] text-xs font-semibold text-[var(--st-peach-ink)] hover:border-[var(--st-border-strong)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Reset {defaultTarget.toFixed(0)}s
            </button>
          )}
        </div>
      </div>

      {/* Waveform Canvas */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        className="relative w-full h-[184px] sm:h-[192px] rounded-xl border border-[var(--st-border)] bg-[var(--st-inset)] overflow-hidden select-none"
        onPointerMove={(e) => setHoverSec(secFromClientX(e.clientX))}
        onPointerLeave={() => setHoverSec(null)}
        onClick={(e) => {
          if (dragMode !== 'none' || !onSeek) return;
          const clickedSec = secFromClientX(e.clientX);
          onSeek(clickedSec);
        }}
      >
        <canvas ref={canvasRef} className="block w-full h-full cursor-pointer" />

        {visibleWindowEndPct > visibleWindowStartPct && (
          <div
            role="slider"
            aria-label="Move ringtone selection window"
            aria-valuemin={0}
            aria-valuemax={Math.round(durationSec)}
            aria-valuenow={Math.round(clipStartSec)}
            tabIndex={0}
            style={{
              left: `${visibleWindowStartPct}%`,
              width: `${Math.max(1, visibleWindowEndPct - visibleWindowStartPct)}%`,
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              dragOriginRef.current = {
                pointerX: e.clientX,
                initialStart: clipStartSec,
                initialEnd: clipEndSec,
                initialViewStart: clampedViewStart,
              };
              setDragMode('window');
            }}
            className="touch-none absolute top-[20px] sm:top-[22px] h-7 sm:h-6 overflow-hidden cursor-grab active:cursor-grabbing bg-[var(--st-accent-soft)] hover:brightness-110 border-b border-[var(--st-accent)] transition-colors flex items-center justify-center"
          >
            <span className="text-[10px] font-mono font-semibold tabular-nums text-[var(--st-ink)] pointer-events-none truncate px-2">
              {clipDuration.toFixed(2)}s
            </span>
          </div>
        )}

        {showStartHandle && (
          <button
            type="button"
            aria-label="Adjust ringtone start handle"
            style={{ left: `${startPct}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              dragOriginRef.current = {
                pointerX: e.clientX,
                initialStart: clipStartSec,
                initialEnd: clipEndSec,
                initialViewStart: clampedViewStart,
              };
              setDragMode('start');
            }}
            className="touch-none absolute top-[20px] sm:top-[22px] bottom-[22px] sm:bottom-[24px] -translate-x-1/2 w-9 sm:w-7 cursor-ew-resize group flex items-center justify-center focus:outline-none"
          >
            <span className="w-1.5 h-12 rounded-full bg-[var(--st-accent)] group-hover:scale-y-110 transition-transform shadow-sm" />
          </button>
        )}

        {showEndHandle && (
          <button
            type="button"
            aria-label="Adjust ringtone end handle"
            style={{ left: `${endPct}%` }}
            onPointerDown={(e) => {
              e.stopPropagation();
              dragOriginRef.current = {
                pointerX: e.clientX,
                initialStart: clipStartSec,
                initialEnd: clipEndSec,
                initialViewStart: clampedViewStart,
              };
              setDragMode('end');
            }}
            className="touch-none absolute top-[20px] sm:top-[22px] bottom-[22px] sm:bottom-[24px] -translate-x-1/2 w-9 sm:w-7 cursor-ew-resize group flex items-center justify-center focus:outline-none"
          >
            <span className="w-1.5 h-12 rounded-full bg-[var(--st-accent)] group-hover:scale-y-110 transition-transform shadow-sm" />
          </button>
        )}
      </div>

      {zoomLevel > 1.05 && durationSec > 0 && (
        <div className="space-y-1">
          <div
            ref={panTrackRef}
            onClick={(e) => {
              if (dragMode === 'pan') return;
              const rect = panTrackRef.current?.getBoundingClientRect();
              if (!rect || rect.width <= 0) return;
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              const centerSec = ratio * durationSec;
              const nextStart = Math.max(
                0,
                Math.min(durationSec - viewSpanSec, centerSec - viewSpanSec / 2)
              );
              setViewStartSec(nextStart);
            }}
            className="relative h-10 sm:h-8 rounded-lg bg-[var(--st-well)] border border-[var(--st-border)] overflow-hidden cursor-pointer select-none"
            aria-label="Waveform pan overview"
          >
            <div
              style={{
                left: `${overviewClipLeftPct}%`,
                width: `${Math.max(0.8, overviewClipWidthPct)}%`,
              }}
              className="absolute inset-y-1 rounded bg-[var(--st-accent-soft)] border border-[var(--st-accent-border)] pointer-events-none"
            />
            <div
              style={{
                left: `${overviewViewLeftPct}%`,
                width: `${Math.max(3, overviewViewWidthPct)}%`,
              }}
              onPointerDown={(e) => {
                e.stopPropagation();
                dragOriginRef.current = {
                  pointerX: e.clientX,
                  initialStart: clipStartSec,
                  initialEnd: clipEndSec,
                  initialViewStart: clampedViewStart,
                };
                setDragMode('pan');
              }}
              className="touch-none absolute inset-y-0.5 rounded-md border border-[var(--st-sky-ink)]/70 bg-[var(--st-sky-ink)]/20 hover:bg-[var(--st-sky-ink)]/30 cursor-grab active:cursor-grabbing"
            />
          </div>
          <div className="text-[11px] font-mono tabular-nums text-[var(--st-aqua-ink)]">
            {formatTimecodeMs(clampedViewStart)} – {formatTimecodeMs(viewEndSec)}
          </div>
        </div>
      )}
    </div>
  );
};
