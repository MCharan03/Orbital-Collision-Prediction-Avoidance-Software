import { useState, useEffect, useRef, useCallback } from 'react';
import { Play, Pause, RotateCw } from 'lucide-react';

/**
 * TimeSlider — compact single-row horizontal time control.
 */
export default function TimeSlider({ onTimeChange, isLoading }) {
  const [offsetMinutes, setOffsetMinutes] = useState(0);
  const [isPlaying, setIsPlaying]         = useState(false);
  const [speed, setSpeed]                 = useState(1);
  const intervalRef = useRef(null);
  const MAX = 24 * 60;

  const currentTime = new Date(Date.now() + offsetMinutes * 60_000);

  const handleSlider = useCallback((e) => {
    const val = parseInt(e.target.value);
    setOffsetMinutes(val);
    onTimeChange?.(new Date(Date.now() + val * 60_000));
  }, [onTimeChange]);

  useEffect(() => {
    if (isPlaying) {
      intervalRef.current = setInterval(() => {
        setOffsetMinutes(prev => {
          const next = prev + speed * 5;
          if (next >= MAX) { setIsPlaying(false); return MAX; }
          onTimeChange?.(new Date(Date.now() + next * 60_000));
          return next;
        });
      }, 1000);
    } else {
      clearInterval(intervalRef.current);
    }
    return () => clearInterval(intervalRef.current);
  }, [isPlaying, speed, onTimeChange, MAX]);

  const handleReset = () => {
    setOffsetMinutes(0);
    setIsPlaying(false);
    onTimeChange?.(new Date());
  };

  const formatOffset = () => {
    if (offsetMinutes === 0) return 'NOW';
    const h = Math.floor(offsetMinutes / 60);
    const m = offsetMinutes % 60;
    return `+${h}h${m > 0 ? ` ${m}m` : ''}`;
  };

  const pct = (offsetMinutes / MAX) * 100;

  const btnClass = `flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[11px] font-semibold transition-all duration-150 disabled:opacity-40`;
  const activeBtn = `border-cyan-300/50 bg-cyan-400/15 text-cyan-200 hover:bg-cyan-400/25`;
  const idleBtn   = `border-white/15 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white`;

  return (
    <div className="flex items-center gap-3 w-full">
      {/* Label */}
      <span className="text-[9px] font-bold tracking-[0.18em] text-white/40 shrink-0">TIME</span>

      {/* Play / Pause */}
      <button
        className={`${btnClass} ${isPlaying ? activeBtn : idleBtn} shrink-0`}
        onClick={() => setIsPlaying(p => !p)}
        disabled={isLoading}
      >
        {isPlaying ? <Pause size={11} className="fill-current" /> : <Play size={11} className="fill-current" />}
        {isPlaying ? 'PAUSE' : 'PLAY'}
      </button>

      {/* Clock readout */}
      <span className="font-mono text-[11px] font-semibold text-white/80 shrink-0 tabular-nums">
        {currentTime.toISOString().replace('T', ' ').slice(0, 19)}{' '}
        <span className="text-cyan-300">{formatOffset()}</span>
      </span>

      {/* Slider track */}
      <div className="relative flex-1 h-[3px] rounded-full bg-white/10 cursor-pointer">
        {/* Filled portion */}
        <div
          className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-cyan-500 to-blue-400 shadow-[0_0_8px_rgba(34,211,238,0.7)]"
          style={{ width: `${pct}%` }}
        />
        {/* Thumb */}
        <div
          className="absolute top-1/2 -translate-y-1/2 h-3 w-3 rounded-full bg-white shadow-[0_0_10px_rgba(255,255,255,0.8)] border-2 border-cyan-300 pointer-events-none"
          style={{ left: `calc(${pct}% - 6px)` }}
        />
        <input
          type="range"
          className="absolute inset-0 w-full opacity-0 cursor-pointer"
          min={0} max={MAX} step={5}
          value={offsetMinutes}
          onChange={handleSlider}
          disabled={isLoading}
        />
      </div>

      {/* Reset to NOW */}
      <button
        className={`${btnClass} ${offsetMinutes === 0 ? idleBtn : activeBtn} shrink-0`}
        onClick={handleReset}
        disabled={isLoading}
      >
        <RotateCw size={11} /> NOW
      </button>

      {/* Speed selector */}
      <select
        value={speed}
        onChange={e => setSpeed(parseInt(e.target.value))}
        className="rounded-lg border border-white/15 bg-white/5 px-2 py-1.5 text-[11px] font-semibold text-white/80 outline-none cursor-pointer hover:bg-white/10 transition-all shrink-0"
        style={{ appearance: 'none' }}
      >
        <option value={1}>1×</option>
        <option value={2}>2×</option>
        <option value={5}>5×</option>
        <option value={10}>10×</option>
      </select>
    </div>
  );
}
