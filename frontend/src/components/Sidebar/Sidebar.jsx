import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Satellite, Search, X } from 'lucide-react';

export default function Sidebar({ positions, selectedSatId, onSelectSatellite }) {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    if (!positions) return [];
    if (!search) return positions;
    const q = search.toLowerCase();
    return positions.filter(p =>
      p.name.toLowerCase().includes(q) ||
      String(p.norad_id).includes(q)
    );
  }, [positions, search]);

  const riskClass = (r) => {
    const l = (r || 'low').toLowerCase();
    if (l === 'high')   return 'text-red-400 border-red-400/40 bg-red-500/10';
    if (l === 'medium') return 'text-amber-300 border-amber-400/40 bg-amber-500/10';
    return 'text-emerald-300 border-emerald-400/35 bg-emerald-500/8';
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 pt-4 pb-3 border-b border-white/8">
        <Satellite size={13} className="text-cyan-300 shrink-0" />
        <span className="text-[10px] font-bold tracking-[0.18em] text-white/70">
          SATELLITES
        </span>
        <span className="ml-auto rounded-md border border-cyan-300/30 bg-cyan-400/10 px-2 py-0.5 text-[9px] font-bold text-cyan-300">
          {positions?.length || 0}
        </span>
      </div>

      {/* Search bar */}
      <div className="px-3 py-2.5 border-b border-white/8">
        <div className="relative">
          <Search size={11} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/35 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Search name or NORAD ID…"
            className="w-full rounded-xl border border-white/12 bg-white/5 backdrop-blur-sm
              pl-8 pr-8 py-2 text-[11px] text-white/80 placeholder-white/30
              outline-none focus:border-cyan-300/40 focus:bg-white/8 focus:ring-0
              transition-all duration-200"
          />
          {search && (
            <button
              onClick={() => setSearch('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white/70 transition-colors"
            >
              <X size={10} />
            </button>
          )}
        </div>
      </div>

      {/* Satellite list */}
      <div className="flex-1 overflow-y-auto py-2">
        <AnimatePresence mode="popLayout">
          {filtered.map(sat => (
            <motion.div
              key={sat.norad_id}
              layout
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 240, damping: 24 }}
              onClick={() => onSelectSatellite?.(sat)}
              className={`mx-3 mb-2 rounded-xl border cursor-pointer transition-all duration-200 overflow-hidden
                ${selectedSatId === sat.norad_id
                  ? 'border-cyan-300/45 bg-cyan-400/12 shadow-[0_0_16px_rgba(34,211,238,0.15)]'
                  : 'border-white/8 bg-white/4 hover:border-white/18 hover:bg-white/8'
                }`}
            >
              {/* Selected indicator bar */}
              {selectedSatId === sat.norad_id && (
                <div className="h-0.5 w-full bg-gradient-to-r from-cyan-400 to-blue-400" />
              )}

              <div className="p-3">
                {/* Name + risk */}
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <Satellite size={11} className={selectedSatId === sat.norad_id ? 'text-cyan-300 shrink-0' : 'text-white/45 shrink-0'} />
                    <span className="text-[11px] font-bold text-white truncate">{sat.name}</span>
                  </div>
                  <span className={`shrink-0 rounded-md border px-1.5 py-0.5 text-[8px] font-bold tracking-[0.1em] ${riskClass(sat.risk_level)}`}>
                    {sat.risk_level || 'LOW'}
                  </span>
                </div>

                {/* Data grid */}
                <div className="grid grid-cols-2 gap-x-3 gap-y-1">
                  <div>
                    <div className="text-[8px] tracking-[0.12em] text-white/35">NORAD ID</div>
                    <div className="text-[10px] font-mono font-semibold text-white/75">{sat.norad_id}</div>
                  </div>
                  <div>
                    <div className="text-[8px] tracking-[0.12em] text-white/35">ALTITUDE</div>
                    <div className="text-[10px] font-mono font-semibold text-white/75">{sat.alt?.toFixed(0) || '—'} km</div>
                  </div>
                  <div className="col-span-2">
                    <div className="text-[8px] tracking-[0.12em] text-white/35">COORDINATES</div>
                    <div className="text-[10px] font-mono font-semibold text-white/75">
                      {sat.lat?.toFixed(2)}°, {sat.lon?.toFixed(2)}°
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>

        {filtered.length === 0 && (
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            className="flex flex-col items-center gap-2 py-10 opacity-40"
          >
            <Search size={20} className="text-white/40" />
            <div className="text-[10px] font-bold tracking-[0.15em] text-white/50">NO MATCH FOUND</div>
          </motion.div>
        )}
      </div>
    </div>
  );
}
