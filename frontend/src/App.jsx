import { Routes, Route, useLocation, Navigate } from 'react-router-dom';

import Landing from './forgex/pages/Landing';
import CommandCenter from './forgex/pages/CommandCenter';
import Prediction from './forgex/pages/Prediction';
import EventDetail from './forgex/pages/EventDetail';
import Maneuver from './forgex/pages/Maneuver';
import ModelPerformance from './forgex/pages/ModelPerformance';

// The original live-TLE operational dashboard is preserved at /legacy.
import LegacyDashboard from './components/Dashboard/Dashboard';

/* CSS entrance keeps the content visible even where the compositor never runs
   a JS frame (background tabs, headless capture, reduced-motion machines). */
function Fade({ children }) {
  return <div className="fx-route">{children}</div>;
}

function App() {
  const location = useLocation();

  return (
    <Routes location={location} key={location.pathname}>
          <Route path="/" element={<Landing />} />
        <Route path="/command" element={<Fade><CommandCenter /></Fade>} />
        <Route path="/predict" element={<Fade><Prediction /></Fade>} />
        <Route path="/events/:eventId" element={<Fade><EventDetail /></Fade>} />
        <Route path="/events" element={<Navigate to="/predict" replace />} />
        <Route path="/maneuver" element={<Fade><Maneuver /></Fade>} />
        <Route path="/model" element={<Fade><ModelPerformance /></Fade>} />
        <Route path="/legacy" element={<Fade><LegacyDashboard /></Fade>} />
        <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default App;
