import { NavLink, useLocation } from 'react-router-dom';
import { Badge } from './primitives';

const LINKS = [
  { to: '/command', label: 'Command Center' },
  { to: '/predict', label: 'Risk Prediction' },
  { to: '/maneuver', label: 'Manoeuvre Sim' },
  { to: '/model', label: 'Model Evaluation' },
];

export default function Shell({ children, model, wide = false }) {
  const location = useLocation();

  return (
    <div className="fx fx-shell">
      <nav className="fx-nav">
        <NavLink to="/" className="fx-brand" aria-label="FORGE-X home">
          <span className="fx-brand-mark" />
          <span className="fx-brand-name">FORGE<span>-X</span></span>
        </NavLink>

        <div className="fx-nav-links">
          {LINKS.map((link) => {
            const active = location.pathname === link.to || location.pathname.startsWith(`${link.to}/`);
            return (
              <NavLink key={link.to} to={link.to} className="fx-nav-link" data-active={active}>
                {link.label}
              </NavLink>
            );
          })}
        </div>

        <div className="fx-nav-right">
          <span className="fx-status">
            <span
              className="fx-dot"
              data-tone={model?.status === 'TRAINED' ? 'green' : 'amber'}
            />
            {model?.status === 'TRAINED' ? 'MODEL ONLINE' : 'MODEL OFFLINE'}
          </span>
          <span className="fx-status" style={{ color: 'var(--text-3)' }}>CUTOFF 48H</span>
          <Badge tone="amber">SYNTHETIC CORPUS</Badge>
        </div>
      </nav>

      <main className="fx-main" data-wide={wide || undefined}>
        {children}
      </main>
    </div>
  );
}
