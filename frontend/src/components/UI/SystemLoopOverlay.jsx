import { motion, AnimatePresence } from 'framer-motion';

const STEPS = [
  { id: 'SCAN', label: 'SCAN', icon: '◎' },
  { id: 'DETECT', label: 'DETECT', icon: '⚠' },
  { id: 'INTELLIGENCE', label: 'AI SCORE', icon: '✦' },
  { id: 'NEGOTIATE', label: 'NEGOTIATE', icon: '⇌' },
  { id: 'RESOLVE', label: 'RESOLVED', icon: '✓' },
];

/**
 * SystemLoopOverlay — Visual pipeline showing the 5-step autonomous control loop.
 * Appears during auto-resolve and lights up each step sequentially.
 */
export default function SystemLoopOverlay({ currentStep, visible, resolvedCount }) {
  const stepIndex = STEPS.findIndex(s => s.id === currentStep);
  const isComplete = currentStep === 'RESOLVE';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="system-loop-overlay"
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 200, damping: 25 }}
        >
          <div className="loop-pipeline">
            {STEPS.map((step, i) => {
              const isActive = i === stepIndex;
              const isDone = i < stepIndex || isComplete;
              const state = isComplete ? 'complete' : isDone ? 'done' : isActive ? 'active' : 'pending';

              return (
                <div key={step.id} className="loop-step-wrapper">
                  {i > 0 && (
                    <div className={`loop-connector ${isDone || isActive ? 'lit' : ''} ${isComplete ? 'complete' : ''}`} />
                  )}
                  <motion.div
                    className={`loop-step ${state}`}
                    animate={isActive ? {
                      boxShadow: [
                        '0 0 0px rgba(6,182,212,0)',
                        '0 0 20px rgba(6,182,212,0.8)',
                        '0 0 0px rgba(6,182,212,0)',
                      ],
                    } : {}}
                    transition={isActive ? { duration: 1.2, repeat: Infinity } : {}}
                  >
                    <span className="loop-step-icon">{isComplete ? '✓' : step.icon}</span>
                  </motion.div>
                  <span className={`loop-step-label ${state}`}>{step.label}</span>
                </div>
              );
            })}
          </div>

          {isComplete && (
            <motion.div
              className="loop-complete-badge"
              initial={{ scale: 0, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ type: 'spring', stiffness: 300, damping: 20, delay: 0.3 }}
            >
              ✓ {resolvedCount ? `${resolvedCount} THREAT${resolvedCount > 1 ? 'S' : ''} RESOLVED` : 'ALL THREATS RESOLVED'}
            </motion.div>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
