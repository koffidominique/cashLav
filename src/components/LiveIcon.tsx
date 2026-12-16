import React from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ICON_HOVER,
  ICON_IDLE_MOTION,
  ICON_POP_IN,
  ICON_POP_IN_TRANSITION,
  ICON_TAP,
  type IconIdleMode,
} from '../lib/motion.ts';

export interface LiveIconProps {
  /** Composant icône (lucide-react, etc.). */
  icon: React.ComponentType<{ className?: string }>;
  /** Classes passées à l'icône (taille, couleur…). */
  className?: string;
  /** Boucle d'animation continue. `'none'` = icône statique après l'entrée. */
  idle?: IconIdleMode;
  /** Décalage d'apparition (secondes) pour les entrées décalées. */
  delay?: number;
  /** Active les micro-interactions hover / tap. */
  hoverable?: boolean;
}

/**
 * LiveIcon — « icône vivante » homogène :
 * entrée pop élastique, respiration continue (selon le mode),
 * survol énergique et pression tactile, le tout respectant
 * `prefers-reduced-motion` (via MotionConfig + useReducedMotion).
 */
export const LiveIcon: React.FC<LiveIconProps> = ({
  icon: Icon,
  className,
  idle = 'float',
  delay = 0,
  hoverable = true,
}) => {
  const reduced = useReducedMotion();
  const idleMotion = reduced || idle === 'none' ? undefined : ICON_IDLE_MOTION[idle];

  return (
    <motion.span
      className="inline-flex items-center justify-center"
      initial={reduced ? false : ICON_POP_IN}
      animate={{ scale: 1, rotate: 0, opacity: 1 }}
      transition={{ ...ICON_POP_IN_TRANSITION, delay }}
      whileHover={hoverable && !reduced ? ICON_HOVER : undefined}
      whileTap={hoverable && !reduced ? ICON_TAP : undefined}
    >
      <motion.span
        className="inline-flex items-center justify-center"
        animate={idleMotion}
      >
        <Icon className={className} />
      </motion.span>
    </motion.span>
  );
};
