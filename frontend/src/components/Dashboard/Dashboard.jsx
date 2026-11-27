import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CalendarDays,
  ChevronDown,
  Crosshair,
  Grid3X3,
  LayoutDashboard,
  Radio,
  RefreshCcw,
  Satellite,
  ShieldAlert,
  Tag,
  TriangleAlert,
  Zap,
} from 'lucide-react';
import { fetchAutoResolutions, fetchDashboard, fetchForecast, fetchTrail } from '../../utils/api';
import Scene from '../Globe/Scene';
import SpaceFeed from '../Feed/SpaceFeed';
import NegotiationFeed from '../Alerts/NegotiationFeed';

function GlassPanel({ className = '', children }) {
  return (
    <div
      className={[
        'relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.05] backdrop-blur-2xl',
        'shadow-[0_18px_65px_rgba(0,0,0,0.62),inset_0_1px_0_rgba(255,255,255,0.22),inset_0_-1px_0_rgba(255,255,255,0.06),0_0_22px_rgba(59,130,246,0.18)]',
        'before:pointer-events-none before:absolute before:inset-0 before:bg-[linear-gradient(160deg,rgba(255,255,255,0.08),transparent_45%,rgba(56,189,248,0.08))]',
        className,
      ].join(' ')}
    >
      {children}
    </div>
  );
}

function StatCard({ icon, value, label, accent }) {
  return (
    <GlassPanel className="h-[126px] p-4">
      <div className={`mb-2 ${accent}`}>{icon}</div>
      <div className={`font-['Orbitron'] text-[44px] font-bold leading-none ${accent}`}>{value}</div>
      <div className="mt-1 text-[11px] font-semibold tracking-[0.14em] text-white/65">{label}</div>
    </GlassPanel>
  );
}

function Navbar({ group, setGroup, trackedCount, lastUpdated, activeTab, setActiveTab, collisionCount }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const groups = [
    { id: 'stations', label: 'Space Stations' },
    { id: 'active', label: 'Active Satellites' },
    { id: 'starlink', label: 'Starlink' },
    { id: 'gps-ops', label: 'GPS Ops' },
    { id: 'weather', label: 'Weather' },
  ];
  const selected = groups.find((g) => g.id === group)?.label ?? 'Space Stations';

  return (
    <GlassPanel className="h-[62px] px-5 relative">
      <div className="flex h-full items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 place-items-center rounded-xl border border-cyan-300/45 bg-gradient-to-br from-[#0d2e8c] via-[#1643b8] to-[#36baf7] font-['Orbitron'] text-sm font-black text-white shadow-[0_0_24px_rgba(56,189,248,0.6)]">
            FX
          </div>
          <div>
            <p className="font-['Orbitron'] text-[23px] font-bold leading-none tracking-[0.1em] text-white">FORGE-X</p>
            <p className="text-[8px] font-bold tracking-[0.34em] text-cyan-100/75">SPACE TRAFFIC MANAGEMENT</p>
          </div>
        </div>

        <div className="flex items-center rounded-2xl border border-white/10 bg-white/[0.04] p-1.5">
          <button
            onClick={() => setActiveTab('dashboard')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-[12px] font-semibold ${
              activeTab === 'dashboard' ? 'border border-cyan-300/35 bg-cyan-400/15 text-white' : 'text-white/65'
            }`}
          >
            <LayoutDashboard size={13} />
            Dashboard
          </button>
          <button
            onClick={() => setActiveTab('feed')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-[12px] font-semibold ${
              activeTab === 'feed' ? 'border border-cyan-300/35 bg-cyan-400/15 text-white' : 'text-white/65'
            }`}
          >
            Intelligence Feed
          </button>
          <button
            onClick={() => setActiveTab('events')}
            className={`flex items-center gap-2 rounded-xl px-4 py-2 text-[12px] font-semibold ${
              activeTab === 'events' ? 'border border-cyan-300/35 bg-cyan-400/15 text-white' : 'text-white/65'
            }`}
          >
            Live Events
            {collisionCount > 0 && (
              <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[9px] font-bold text-white">{collisionCount}</span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={() => setMenuOpen((v) => !v)}
            className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2 text-[12px] font-semibold text-white"
          >
            {selected}
            <ChevronDown size={14} />
          </button>
          <div className="text-right">
            <div className="flex items-center justify-end gap-2 text-[12px] font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-300 shadow-[0_0_10px_rgba(52,211,153,0.95)]" />
              {trackedCount} satellites tracked
            </div>
            <p className="text-[10px] text-white/50">Updated: {lastUpdated}</p>
          </div>
          <button className="grid h-10 w-10 place-items-center rounded-xl border border-white/15 bg-white/[0.04] text-white/85">
            <Bell size={16} />
          </button>
        </div>
      </div>
      {menuOpen && (
        <div className="absolute right-[212px] top-[62px] z-20 w-[170px] rounded-xl border border-white/15 bg-[rgba(5,12,30,0.95)] p-1 backdrop-blur-2xl">
          {groups.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setGroup(item.id);
                setMenuOpen(false);
              }}
              className={`w-full rounded-lg px-3 py-2 text-left text-[12px] font-semibold ${
                item.id === group ? 'bg-cyan-500/20 text-cyan-200' : 'text-white/75 hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </GlassPanel>
  );
}

function EarthView({
  positions,
  collisions,
  selectedSatId,
  onSelectSatellite,
  showGrid,
  showBeams,
  showLabels,
  autoRotate,
  group,
  trail,
}) {
  const rings = useMemo(
    () => [
      { size: 510, tilt: 'rotate-x-[64deg] rotate-z-[14deg]', speed: '24s' },
      { size: 540, tilt: 'rotate-x-[73deg] -rotate-z-[18deg]', speed: '36s' },
      { size: 565, tilt: 'rotate-x-[56deg] rotate-z-[35deg]', speed: '42s' },
      { size: 590, tilt: 'rotate-x-[45deg] -rotate-z-[12deg]', speed: '52s' },
    ],
    []
  );

  const satellites = useMemo(
    () => [
      { x: '18%', y: '27%' },
      { x: '30%', y: '18%' },
      { x: '65%', y: '14%' },
      { x: '82%', y: '27%' },
      { x: '89%', y: '46%' },
      { x: '78%', y: '66%' },
      { x: '61%', y: '79%' },
      { x: '37%', y: '83%' },
      { x: '20%', y: '68%' },
      { x: '12%', y: '47%' },
    ],
    []
  );

  return (
    <div className="absolute inset-0 z-0 overflow-hidden">
      <div className="absolute inset-0 opacity-90">
        <Scene
          positions={positions}
          collisions={collisions}
          selectedSatId={selectedSatId ? Number(selectedSatId) : null}
          onSelectSatellite={onSelectSatellite}
          trail={trail}
          deviationTrail={[]}
          showGrid={showGrid}
          showBeams={showBeams}
          showLabels={showLabels}
          autoRotate={autoRotate}
          group={group}
        />
      </div>
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(14,51,136,0.45),rgba(3,6,21,0.92)_55%,#02040f_100%)]" />
      <div className="absolute left-1/2 top-[53%] h-[430px] w-[430px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300/20 bg-[radial-gradient(circle_at_32%_28%,rgba(168,240,255,0.72),rgba(31,71,166,0.9)_40%,rgba(1,7,30,1)_73%)] shadow-[0_0_80px_rgba(56,189,248,0.75),0_0_130px_rgba(59,130,246,0.45)]">
        <div
          className="absolute inset-0 rounded-full mix-blend-screen opacity-85"
          style={{ backgroundImage: "url('/textures/earth-night.jpg')", backgroundSize: 'cover', backgroundPosition: 'center' }}
        />
        <div className="absolute inset-[4%] rounded-full border border-cyan-200/25 shadow-[inset_0_0_18px_rgba(125,211,252,0.4)]" />
        <div className="absolute -inset-5 rounded-full border border-cyan-300/25 shadow-[0_0_25px_rgba(56,189,248,0.7)]" />
        <div className="absolute -right-7 top-1/3 h-[120px] w-[120px] rounded-full bg-[radial-gradient(circle,rgba(248,250,252,0.95),rgba(99,102,241,0.12)_55%,transparent_78%)] blur-[2px]" />
      </div>

      {rings.map((ring) => (
        <div
          key={ring.size}
          className={`absolute left-1/2 top-[53%] rounded-full border border-cyan-300/22 ${ring.tilt}`}
          style={{
            width: `${ring.size}px`,
            height: `${ring.size}px`,
            animation: `spin ${ring.speed} linear infinite`,
            transformStyle: 'preserve-3d',
            boxShadow: '0 0 22px rgba(34,211,238,0.25)',
          }}
        />
      ))}

      {satellites.map((sat, idx) => (
        <div
          key={`${sat.x}-${sat.y}`}
          className="absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 text-cyan-200"
          style={{ left: sat.x, top: sat.y, animation: `pulse ${1.4 + idx * 0.1}s ease-in-out infinite` }}
        >
          <Satellite size={12} className="drop-shadow-[0_0_8px_rgba(103,232,249,0.95)]" />
        </div>
      ))}
    </div>
  );
}

function AlertCard({ alert }) {
  const minDistance = alert?.min_distance_km ?? 282;
  const relVelocity = alert?.relative_velocity_km_s ?? 0.42;
  const speed1 = alert?.sat1_velocity_km_s ?? 7.63;
  const speed2 = alert?.sat2_velocity_km_s ?? 7.66;
  const satA = alert?.sat1_name ?? 'DUPLEX';
  const satB = alert?.sat2_name ?? 'ISS OBJECT XY';

  return (
    <GlassPanel className="border-red-400/35 bg-red-500/[0.06] p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-[18px] font-bold tracking-wide text-white">{satA} - {satB}</p>
        <div className="flex gap-1">
          <span className="rounded-md border border-emerald-300/40 bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200">PHY 10</span>
          <span className="rounded-md border border-cyan-300/40 bg-cyan-400/15 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200">AI 100%</span>
        </div>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-4">
        <div>
          <p className="text-[10px] tracking-[0.14em] text-white/45">MIN DISTANCE</p>
          <p className="font-['Orbitron'] text-[34px] text-red-300">{minDistance.toFixed(0)} km</p>
        </div>
        <div>
          <p className="text-[10px] tracking-[0.14em] text-white/45">REL. VELOCITY</p>
          <p className="font-['Orbitron'] text-[30px] text-white">{relVelocity.toFixed(2)} km/s</p>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-[10px] tracking-[0.14em] text-white/50">ORBITAL SPEEDS (TARGET 1 / TARGET 2)</p>
        <div className="flex items-center gap-2">
          <div className="h-2.5 flex-1 rounded-full bg-white/10">
            <div className="h-full w-[86%] rounded-full bg-gradient-to-r from-red-500 to-red-300 shadow-[0_0_12px_rgba(248,113,113,0.9)]" />
          </div>
          <span className="text-[11px] font-semibold text-white/80">{speed1.toFixed(2)} km/s</span>
        </div>
        <div className="flex items-center gap-2">
          <div className="h-2.5 flex-1 rounded-full bg-white/10">
            <div className="h-full w-[89%] rounded-full bg-gradient-to-r from-red-500 to-red-300 shadow-[0_0_12px_rgba(248,113,113,0.9)]" />
          </div>
          <span className="text-[11px] font-semibold text-white/80">{speed2.toFixed(2)} km/s</span>
        </div>
      </div>
    </GlassPanel>
  );
}

function SatelliteList({ sats, totalCount, selectedId, setSelectedId, search, setSearch }) {

  return (
    <GlassPanel className="p-4">
      <div className="mb-3 flex items-center gap-2">
        <Satellite size={14} className="text-cyan-300" />
        <p className="text-[18px] font-bold text-cyan-100">SATELLITES ({totalCount})</p>
      </div>
      <input
        type="text"
        placeholder="Search by name or NORAD ID...."
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        className="mb-3 w-full rounded-xl border border-white/15 bg-white/[0.03] px-4 py-2.5 text-[12px] text-white/75 outline-none placeholder:text-white/30"
      />
      <div className="space-y-2">
        {sats.map((sat) => (
          <button
            key={sat.id}
            onClick={() => setSelectedId(sat.id)}
            className={`w-full rounded-xl border bg-white/[0.03] px-3 py-2.5 text-left ${
              selectedId === sat.id ? 'border-cyan-300/45 shadow-[0_0_12px_rgba(34,211,238,0.35)]' : 'border-white/10'
            }`}
          >
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[14px] font-semibold text-white">{sat.name}</p>
              <span className="rounded-md border border-emerald-300/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-300">LOW</span>
            </div>
            <div className="flex justify-between text-[10px] text-white/55">
              <span>ID : {sat.id}</span>
              <span>Alt : {sat.alt}</span>
              <span>{sat.pos}</span>
            </div>
          </button>
        ))}
      </div>
      <button className="mt-4 flex w-full items-center justify-between rounded-xl border border-white/15 bg-white/[0.03] px-4 py-3 text-[12px] font-semibold text-white/85">
        VIEW ALL SATELLITES
        <span>{'>'}</span>
      </button>
    </GlassPanel>
  );
}

function Dashboard() {
  const [group, setGroup] = useState('stations');
  const [positions, setPositions] = useState([]);
  const [collisions, setCollisions] = useState([]);
  const [forecastBars, setForecastBars] = useState([72, 30, 12, 58, 28, 10, 0, 66]);
  const [isLoading, setIsLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState('--:--:--');
  const [search, setSearch] = useState('');
  const [selectedSatId, setSelectedSatId] = useState(null);
  const [resolving, setResolving] = useState(false);
  const [timeOffset, setTimeOffset] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [showGrid, setShowGrid] = useState(true);
  const [showBeams, setShowBeams] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [autoRotate, setAutoRotate] = useState(true);
  const [trail, setTrail] = useState([]);
  const [resolutions, setResolutions] = useState(null);
  const [showResolutionFeed, setShowResolutionFeed] = useState(false);

  const simTime = useMemo(() => new Date(Date.now() + timeOffset * 60_000), [timeOffset]);

  const loadData = useCallback(async () => {
    try {
      const [dashboard, forecast] = await Promise.all([
        fetchDashboard(group, 500, simTime.toISOString()),
        fetchForecast(group).catch(() => null),
      ]);

      const livePositions = dashboard?.positions || [];
      const liveCollisions = dashboard?.collisions || [];
      setPositions(livePositions);
      setCollisions(liveCollisions);

      const bars =
        forecast?.bars ||
        forecast?.forecast ||
        forecast?.risk_series ||
        forecast?.timeline ||
        [];
      if (Array.isArray(bars) && bars.length > 0) {
        const normalized = bars.slice(0, 8).map((item) => {
          const value = typeof item === 'number' ? item : item?.value ?? item?.risk ?? item?.score ?? 0;
          return Math.max(0, Math.min(100, Number(value)));
        });
        if (normalized.length > 0) setForecastBars(normalized);
      }
      setLastUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      console.error('[dashboard] load failed:', err);
    } finally {
      setIsLoading(false);
    }
  }, [group, simTime]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  useEffect(() => {
    const id = setInterval(() => {
      if (!isPlaying) loadData();
    }, 7000);
    return () => clearInterval(id);
  }, [isPlaying, loadData]);

  const filteredSatellites = useMemo(() => {
    const mapped = positions.map((s) => ({
      name: s.name || `SAT-${s.norad_id}`,
      id: String(s.norad_id ?? '---'),
      alt: `${Math.round(s.alt ?? 0)} km`,
      pos: `${(s.lat ?? 0).toFixed(1)} - ${(s.lon ?? 0).toFixed(1)}`,
    }));
    if (!search.trim()) return mapped.slice(0, 3);
    const q = search.toLowerCase();
    return mapped.filter((s) => s.name.toLowerCase().includes(q) || s.id.includes(q)).slice(0, 3);
  }, [positions, search]);

  const highRisk = collisions.filter((c) => (c.risk_level || '').toUpperCase() === 'HIGH').length;
  const mediumRisk = collisions.filter((c) => (c.risk_level || '').toUpperCase() === 'MEDIUM').length;
  const topAlert = collisions[0] || null;
  const peakHours = topAlert?.time_of_closest_approach
    ? Math.max(0, Math.round((new Date(topAlert.time_of_closest_approach).getTime() - Date.now()) / 3600000))
    : 6;

  const runAutoResolve = async () => {
    if (resolving) return;
    setResolving(true);
    try {
      const data = await fetchAutoResolutions(group);
      setResolutions(data?.resolutions || []);
      setShowResolutionFeed(true);
      loadData();
    } catch (err) {
      console.error('[resolver] failed:', err);
    } finally {
      setResolving(false);
    }
  };

  useEffect(() => {
    if (!isPlaying) return undefined;
    const id = setInterval(() => {
      setTimeOffset((v) => Math.min(v + speed * 5, 24 * 60));
    }, 1000);
    return () => clearInterval(id);
  }, [isPlaying, speed]);

  useEffect(() => {
    const selected = positions.find((p) => String(p.norad_id) === String(selectedSatId));
    if (!selected) return;
    const loadTrail = async () => {
      try {
        const res = await fetchTrail(selected.norad_id, group, 90);
        setTrail(res?.trail || []);
      } catch {
        setTrail([]);
      }
    };
    loadTrail();
  }, [selectedSatId, positions, group]);

  const cycleSpeed = () => {
    const speeds = [1, 2, 5, 10];
    const idx = speeds.indexOf(speed);
    setSpeed(speeds[(idx + 1) % speeds.length]);
  };

  return (
    <div className="relative h-screen w-full overflow-hidden bg-[#020712] text-white">
      <style>{`
        @keyframes spin { from { transform: translate(-50%,-50%) rotate(0deg); } to { transform: translate(-50%,-50%) rotate(360deg); } }
        @keyframes pulse { 0%,100% { opacity:.52; transform: translate(-50%,-50%) scale(1); } 50% { opacity:1; transform: translate(-50%,-50%) scale(1.15); } }
      `}</style>

      <EarthView
        positions={positions}
        collisions={collisions}
        selectedSatId={selectedSatId}
        onSelectSatellite={(sat) => setSelectedSatId(String(sat.norad_id))}
        showGrid={showGrid}
        showBeams={showBeams}
        showLabels={showLabels}
        autoRotate={autoRotate}
        group={group}
        trail={trail}
      />

      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_35%,rgba(2,6,20,0.82)_74%,#01030b_100%)]" />

      <div className="relative z-10 p-4">
        <Navbar
          group={group}
          setGroup={setGroup}
          trackedCount={positions.length}
          lastUpdated={lastUpdated}
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          collisionCount={collisions.length}
        />
      </div>

      <div className="absolute left-4 top-[92px] z-20 flex w-[285px] flex-col gap-3">
        <div className="grid grid-cols-2 gap-3">
          <StatCard icon={<Crosshair size={16} />} value={isLoading ? '...' : positions.length} label="TRACKED" accent="text-cyan-300" />
          <StatCard icon={<TriangleAlert size={16} />} value={isLoading ? '...' : highRisk} label="HIGH RISK" accent="text-red-400" />
          <StatCard icon={<Radio size={16} />} value={isLoading ? '...' : mediumRisk} label="MEDIUM" accent="text-amber-300" />
          <StatCard icon={<CalendarDays size={16} />} value={isLoading ? '...' : collisions.length} label="EVENTS" accent="text-violet-300" />
        </div>

        <GlassPanel className="p-4">
          <div className="mb-4 flex items-center justify-between">
            <p className="text-[12px] font-semibold tracking-[0.08em] text-cyan-200">24H PREDICTIVE FORECAST</p>
            <span className="rounded-lg border border-emerald-300/35 bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-300">STABLE</span>
          </div>
          <div className="flex h-[95px] items-end justify-between gap-2">
            {forecastBars.map((h, idx) => (
              <div key={h + idx} className="flex h-full flex-1 items-end">
                <div className="w-full rounded-sm bg-emerald-400/80 shadow-[0_0_12px_rgba(74,222,128,0.72)]" style={{ height: `${h}%` }} />
              </div>
            ))}
          </div>
        </GlassPanel>

        <GlassPanel className="p-4">
          <div className="mb-2 flex items-center justify-between text-[11px] font-semibold text-cyan-200">
            <span className="flex items-center gap-2"><ShieldAlert size={13} />PEAK RISK HOUR</span>
            <span className="text-white/70">T+0H</span>
          </div>
          <div className="flex items-center gap-4">
            <div className="font-['Orbitron'] text-[62px] leading-none text-emerald-300">{peakHours}</div>
            <div>
              <p className="text-[16px] font-bold text-white">
                {topAlert ? `${topAlert.sat1_name} - ${topAlert.sat2_name}` : 'No immediate collision pair'}
              </p>
              <p className="text-[12px] text-white/65">
                {topAlert ? `${(topAlert.min_distance_km ?? 44.43).toFixed(2)} km closest approach` : 'No high-risk approach'}
              </p>
              <p className="text-[11px] text-white/45">{collisions.length} conjunction event in this window</p>
            </div>
          </div>
        </GlassPanel>

        <GlassPanel className="p-3">
          <div className="grid grid-cols-3 divide-x divide-white/10">
            {[
              ['SYSTEM STATUS', 'NOMINAL'],
              ['NETWORK', '100%'],
              ['AI STATUS', 'ONLINE'],
            ].map(([k, v]) => (
              <div key={k} className="px-2 first:pl-0">
                <p className="text-[10px] text-white/40">{k}</p>
                <p className="mt-1 text-[12px] font-semibold text-emerald-300">{v}</p>
              </div>
            ))}
          </div>
        </GlassPanel>
      </div>

      <div className="absolute right-4 top-[92px] z-20 flex w-[355px] flex-col gap-3">
        <button
          onClick={runAutoResolve}
          disabled={resolving}
          className="flex h-[58px] items-center justify-center gap-2 rounded-2xl border border-violet-300/40 bg-violet-500/15 font-['Orbitron'] text-[14px] font-bold tracking-[0.08em] text-violet-200 shadow-[0_0_28px_rgba(167,139,250,0.45)] backdrop-blur-xl disabled:opacity-60"
        >
          <Zap size={16} />
          {resolving ? 'RUNNING AUTONOMOUS RESOLUTION' : 'AUTONOMOUS RESOLUTION START'}
        </button>

        <GlassPanel className="p-4">
          <div className="mb-3 flex items-center gap-2 text-[17px] font-bold text-red-300">
            <TriangleAlert size={14} />
            COLLISION ALERTS ({collisions.length})
          </div>
          <AlertCard alert={topAlert} />
        </GlassPanel>

        <SatelliteList
          sats={filteredSatellites}
          totalCount={positions.length}
          selectedId={selectedSatId}
          setSelectedId={setSelectedSatId}
          search={search}
          setSearch={setSearch}
        />
      </div>

      <div className="absolute bottom-4 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-3">
        <GlassPanel className="px-4 py-2">
          <div className="flex items-center gap-2">
            <span className="mr-1 flex items-center gap-1 text-[11px] font-bold text-cyan-300">
              <span className="h-2 w-2 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.9)]" />
              DIGITAL TWIN
            </span>
            {[
              [<Grid3X3 size={12} key="grid" />, 'Grid'],
              [<Radio size={12} key="beam" />, 'Beams'],
              [<Tag size={12} key="labels" />, 'Labels'],
              [<RefreshCcw size={12} key="rotate" />, 'Rotate'],
            ].map(([icon, label]) => {
              const active =
                (label === 'Grid' && showGrid) ||
                (label === 'Beams' && showBeams) ||
                (label === 'Labels' && showLabels) ||
                (label === 'Rotate' && autoRotate);
              const onClick =
                label === 'Grid'
                  ? () => setShowGrid((v) => !v)
                  : label === 'Beams'
                    ? () => setShowBeams((v) => !v)
                    : label === 'Labels'
                      ? () => setShowLabels((v) => !v)
                      : () => setAutoRotate((v) => !v);
              return (
              <button
                key={label}
                onClick={onClick}
                className={`flex items-center gap-1 rounded-lg border px-3 py-1.5 text-[11px] font-semibold ${
                  active ? 'border-cyan-300/50 bg-cyan-400/20 text-cyan-100' : 'border-white/15 bg-white/[0.05] text-white/90'
                }`}
              >
                {icon}
                {label}
              </button>
            )})}
          </div>
        </GlassPanel>

        <GlassPanel className="w-[520px] px-4 py-2.5">
          <div className="flex items-center gap-4">
            <button
              onClick={() => setIsPlaying((v) => !v)}
              className="rounded-xl border border-white/20 bg-white/[0.08] px-4 py-1.5 text-[12px] font-semibold"
            >
              {isPlaying ? 'PAUSE' : 'PLAY'}
            </button>
            <div className="w-[230px]">
              <div className="relative h-[4px] rounded-full bg-white/20">
                <div className="absolute left-0 top-0 h-full rounded-full bg-cyan-300" style={{ width: `${Math.min((timeOffset / (24 * 60)) * 100, 100)}%` }} />
                <div
                  className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/50 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)]"
                  style={{ left: `${Math.min((timeOffset / (24 * 60)) * 100, 100)}%` }}
                />
                <input
                  type="range"
                  min={0}
                  max={24 * 60}
                  step={5}
                  value={timeOffset}
                  onChange={(e) => setTimeOffset(Number(e.target.value))}
                  className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                />
              </div>
            </div>
            <span className="text-[12px] text-white/85">{simTime.toISOString().replace('T', ' ').slice(0, 19)} UTC</span>
            <button onClick={() => setTimeOffset(0)} className="rounded-lg border border-cyan-300/40 bg-cyan-500/10 px-3 py-1 text-[12px] font-semibold text-cyan-200">NOW</button>
            <button onClick={cycleSpeed} className="rounded-lg border border-white/20 bg-white/[0.05] px-3 py-1 text-[12px] font-semibold text-white/85">{speed}X</button>
          </div>
        </GlassPanel>
      </div>

      {activeTab === 'feed' && (
        <div className="absolute inset-0 z-40 bg-[rgba(2,8,24,0.92)] backdrop-blur-2xl">
          <div className="mx-auto h-full max-w-[1200px] px-6 pt-24">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-['Orbitron'] text-lg font-bold tracking-[0.1em] text-cyan-200">INTELLIGENCE FEED</h2>
              <button onClick={() => setActiveTab('dashboard')} className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/80">CLOSE</button>
            </div>
            <div className="h-[calc(100%-56px)] overflow-y-auto pb-16">
              <SpaceFeed />
            </div>
          </div>
        </div>
      )}

      {activeTab === 'events' && (
        <div className="absolute inset-0 z-40 bg-[rgba(2,8,24,0.92)] backdrop-blur-2xl">
          <div className="mx-auto h-full max-w-[1100px] px-6 pt-24">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-['Orbitron'] text-lg font-bold tracking-[0.1em] text-red-300">LIVE EVENTS</h2>
              <button onClick={() => setActiveTab('dashboard')} className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-white/80">CLOSE</button>
            </div>
            <div className="space-y-3 overflow-y-auto pb-12">
              {(collisions.length ? collisions : [null]).map((event, idx) => (
                <GlassPanel key={idx} className="border-red-400/25 p-4">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="font-['Orbitron'] text-sm text-white">
                        {event ? `${event.sat1_name} ↔ ${event.sat2_name}` : 'No active collision events'}
                      </p>
                      {event && (
                        <p className="mt-2 text-xs text-white/70">
                          Distance: {(event.min_distance_km ?? 0).toFixed(2)} km | Relative Velocity: {(event.relative_velocity_km_s ?? 0).toFixed(3)} km/s
                        </p>
                      )}
                    </div>
                    {event && <span className="rounded-md border border-red-300/35 bg-red-500/15 px-2 py-1 text-[10px] font-bold text-red-200">{(event.risk_level || 'LOW').toUpperCase()}</span>}
                  </div>
                </GlassPanel>
              ))}
            </div>
          </div>
        </div>
      )}

      {showResolutionFeed && resolutions && (
        <NegotiationFeed resolutions={resolutions} onClose={() => setShowResolutionFeed(false)} />
      )}
    </div>
  );
}

export default Dashboard;
