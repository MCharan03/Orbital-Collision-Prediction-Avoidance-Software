import React, { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { fetchSpaceFeed } from '../../utils/api';
import { ExternalLink, Sparkles, Globe, Clock, RefreshCw } from 'lucide-react';

/* ── Source → accent colour ───────────────────────── */
const SOURCE_COLORS = {
  NASA:          { bg: 'rgba(59,130,246,0.18)', border: 'rgba(59,130,246,0.45)', text: '#60a5fa' },
  ESA:           { bg: 'rgba(168,85,247,0.18)', border: 'rgba(168,85,247,0.45)', text: '#c084fc' },
  SpaceX:        { bg: 'rgba(34,211,238,0.15)', border: 'rgba(34,211,238,0.4)',  text: '#22d3ee' },
  Arstechnica:   { bg: 'rgba(245,158,11,0.15)', border: 'rgba(245,158,11,0.4)', text: '#fbbf24' },
  NASASpaceflight:{ bg:'rgba(16,185,129,0.15)', border:'rgba(16,185,129,0.4)',  text:'#34d399' },
  default:       { bg: 'rgba(255,255,255,0.07)', border:'rgba(255,255,255,0.18)',text:'#e2e8f0' },
};

function sourceStyle(site) {
  return SOURCE_COLORS[site] || SOURCE_COLORS.default;
}

function timeAgo(iso) {
  try {
    const diff = Date.now() - new Date(iso).getTime();
    const h = Math.floor(diff / 3_600_000);
    const d = Math.floor(h / 24);
    if (d > 0) return `${d}d ago`;
    if (h > 0) return `${h}h ago`;
    return 'Just now';
  } catch { return ''; }
}

/* ── Hero card (first article) ────────────────────── */
function HeroCard({ article, index }) {
  const sc = sourceStyle(article.news_site);
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      onClick={() => window.open(article.url, '_blank')}
      className="group relative col-span-full cursor-pointer overflow-hidden rounded-2xl border border-white/10 bg-[rgba(11,18,38,0.6)] backdrop-blur-2xl
        shadow-[0_18px_48px_rgba(0,0,0,0.55),inset_0_1px_0_rgba(255,255,255,0.08)]
        hover:border-white/20 hover:shadow-[0_24px_64px_rgba(0,0,0,0.65),0_0_40px_rgba(56,189,248,0.12)]
        transition-all duration-300"
    >
      {/* Background image */}
      {article.image_url && (
        <div
          className="absolute inset-0 bg-cover bg-center opacity-25 group-hover:opacity-35 transition-opacity duration-500"
          style={{ backgroundImage: `url(${article.image_url})` }}
        />
      )}
      {/* Gradient overlay */}
      <div className="absolute inset-0 bg-gradient-to-r from-[rgba(3,7,19,0.95)] via-[rgba(3,7,19,0.75)] to-transparent" />

      <div className="relative flex flex-col gap-3 p-7 md:max-w-[65%]">
        {/* Source badge */}
        <div className="flex items-center gap-3">
          <span
            className="rounded-lg px-3 py-1 text-[10px] font-bold tracking-[0.15em]"
            style={{ background: sc.bg, border: `1px solid ${sc.border}`, color: sc.text }}
          >
            {article.news_site}
          </span>
          <span className="flex items-center gap-1 text-[10px] text-white/35">
            <Clock size={10} />{timeAgo(article.published_at)}
          </span>
          {article.ai_summary?.toLowerCase().includes('launch') && (
            <span className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[9px] font-bold text-amber-300">🚀 LAUNCH</span>
          )}
        </div>

        {/* Title */}
        <h2 className="font-['Orbitron'] text-[18px] font-bold leading-snug text-white group-hover:text-cyan-100 transition-colors line-clamp-2">
          {article.title}
        </h2>

        {/* Summary */}
        <p className="text-[12px] leading-relaxed text-white/55 line-clamp-2">{article.summary?.slice(0, 180)}…</p>

        {/* AI insight */}
        {article.ai_summary && (
          <div className="flex items-start gap-2 rounded-xl border border-cyan-300/20 bg-cyan-400/8 px-4 py-2.5">
            <Sparkles size={11} className="mt-0.5 shrink-0 text-cyan-300" />
            <span className="text-[11px] font-semibold text-cyan-200/80">{article.ai_summary}</span>
          </div>
        )}

        {/* Footer */}
        <div className="mt-1 flex items-center gap-2 text-[11px] font-semibold text-cyan-300/70 group-hover:text-cyan-300 transition-colors">
          Read Full Article <ExternalLink size={11} />
        </div>
      </div>
    </motion.div>
  );
}

/* ── Regular card ─────────────────────────────────── */
function FeedCard({ article, index }) {
  const sc = sourceStyle(article.news_site);
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05 }}
      onClick={() => window.open(article.url, '_blank')}
      className="group relative flex flex-col cursor-pointer overflow-hidden rounded-2xl border border-white/10
        bg-[rgba(11,18,38,0.55)] backdrop-blur-2xl
        shadow-[0_8px_32px_rgba(0,0,0,0.5),inset_0_1px_0_rgba(255,255,255,0.07)]
        hover:border-white/20 hover:shadow-[0_12px_40px_rgba(0,0,0,0.6),0_0_24px_rgba(56,189,248,0.1)]
        hover:-translate-y-1 transition-all duration-300"
    >
      {/* Top shimmer line */}
      <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent" />

      {/* Thumbnail */}
      {article.image_url ? (
        <div className="relative h-[140px] shrink-0 overflow-hidden">
          <div
            className="absolute inset-0 bg-cover bg-center group-hover:scale-105 transition-transform duration-500"
            style={{ backgroundImage: `url(${article.image_url})` }}
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[rgba(11,18,38,1)] via-[rgba(11,18,38,0.4)] to-transparent" />
          {/* Source badge on image */}
          <div className="absolute bottom-2 left-3">
            <span
              className="rounded-md px-2 py-0.5 text-[9px] font-bold tracking-[0.12em]"
              style={{ background: sc.bg, border: `1px solid ${sc.border}`, color: sc.text }}
            >
              {article.news_site}
            </span>
          </div>
        </div>
      ) : (
        /* No-image placeholder */
        <div className="relative h-[80px] shrink-0 overflow-hidden bg-gradient-to-br from-blue-900/30 to-purple-900/20 flex items-center justify-center">
          <Globe size={28} className="text-white/10" />
          <div className="absolute bottom-2 left-3">
            <span
              className="rounded-md px-2 py-0.5 text-[9px] font-bold tracking-[0.12em]"
              style={{ background: sc.bg, border: `1px solid ${sc.border}`, color: sc.text }}
            >
              {article.news_site}
            </span>
          </div>
        </div>
      )}

      {/* Content */}
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-['Orbitron'] text-[12px] font-bold leading-snug text-white group-hover:text-cyan-100 transition-colors line-clamp-2">
          {article.title}
        </h3>

        <p className="text-[11px] leading-relaxed text-white/45 line-clamp-2 flex-1">
          {article.summary?.slice(0, 100)}…
        </p>

        {/* AI insight */}
        {article.ai_summary && (
          <div className="flex items-center gap-1.5 rounded-lg border border-cyan-300/15 bg-cyan-400/6 px-3 py-1.5">
            <Sparkles size={9} className="shrink-0 text-cyan-300" />
            <span className="text-[10px] text-cyan-200/70 line-clamp-1">{article.ai_summary}</span>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between mt-auto pt-1">
          <span className="flex items-center gap-1 text-[9px] text-white/30">
            <Clock size={9} />{timeAgo(article.published_at)}
          </span>
          <span className="flex items-center gap-1 text-[10px] font-semibold text-cyan-300/50 group-hover:text-cyan-300 transition-colors">
            Read <ExternalLink size={9} />
          </span>
        </div>
      </div>
    </motion.div>
  );
}

/* ── Main component ───────────────────────────────── */
export default function SpaceFeed() {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = async () => {
    try {
      const data = await fetchSpaceFeed();
      if (data.status === 'success') setArticles(data.articles || []);
      else setError(data.message || 'Failed to fetch news');
    } catch { setError('Connection error'); }
    finally { setLoading(false); setRefreshing(false); }
  };

  useEffect(() => { load(); }, []);

  if (loading) return (
    <div className="flex flex-col items-center justify-center gap-4 py-32 opacity-60">
      <div className="h-12 w-12 rounded-full border border-cyan-300/30 border-t-cyan-300 animate-spin" />
      <div className="font-['Orbitron'] text-xs tracking-[0.2em] text-cyan-300">FETCHING TELEMETRY…</div>
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center justify-center gap-3 py-32 opacity-50">
      <div className="text-2xl">📡</div>
      <div className="font-['Orbitron'] text-sm text-red-400">SIGNAL LOST</div>
      <div className="text-xs text-white/40">{error}</div>
    </div>
  );

  const [hero, ...rest] = articles;

  return (
    <div className="pb-12">
      {/* Header bar */}
      <div className="mb-6 flex items-center justify-between">
        <div>
          <div className="text-[10px] font-semibold tracking-[0.2em] text-white/40">{articles.length} ARTICLES LOADED</div>
        </div>
        <button
          onClick={() => { setRefreshing(true); load(); }}
          disabled={refreshing}
          className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-[11px] font-semibold text-white/70 hover:bg-white/10 hover:text-white transition-all"
        >
          <RefreshCw size={11} className={refreshing ? 'animate-spin' : ''} />
          Refresh
        </button>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Hero spans full width */}
        {hero && <HeroCard article={hero} index={0} />}
        {/* Rest as cards */}
        {rest.map((article, i) => (
          <FeedCard key={article.id || i} article={article} index={i + 1} />
        ))}
      </div>
    </div>
  );
}
