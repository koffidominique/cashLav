import type { TargetAndTransition, Transition, Variants } from 'framer-motion';

export const EASE_OUT_EXPO: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const SPRING_SNAPPY: Transition = {
  type: 'spring',
  stiffness: 420,
  damping: 32,
  mass: 0.8,
};

export const SPRING_MODAL: Transition = {
  type: 'spring',
  stiffness: 360,
  damping: 30,
  mass: 0.9,
};

export const TRANSITION_FAST: Transition = {
  duration: 0.18,
  ease: EASE_OUT_EXPO,
};

export const TRANSITION_VIEW: Transition = {
  duration: 0.26,
  ease: EASE_OUT_EXPO,
};

export const VIEW_VARIANTS: Variants = {
  initial: { opacity: 0, y: 12, scale: 0.992 },
  animate: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.26, ease: EASE_OUT_EXPO },
  },
  exit: {
    opacity: 0,
    y: -8,
    scale: 0.995,
    transition: { duration: 0.16, ease: EASE_OUT_EXPO },
  },
};

export const STAGGER_CONTAINER: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.045,
      delayChildren: 0.02,
    },
  },
};

export const STAGGER_ITEM: Variants = {
  hidden: { opacity: 0, y: 12, scale: 0.98 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.24, ease: EASE_OUT_EXPO },
  },
};

export const CARD_HOVER_LIFT = {
  y: -4,
  scale: 1.012,
  transition: TRANSITION_FAST,
};

export const CARD_TAP = {
  scale: 0.985,
  transition: { duration: 0.1 },
};

export const BUTTON_HOVER = {
  y: -1.5,
  scale: 1.02,
  transition: TRANSITION_FAST,
};

export const BUTTON_TAP = {
  scale: 0.97,
  transition: { duration: 0.1 },
};

export const MODAL_BACKDROP: Variants = {
  initial: { opacity: 0 },
  animate: { opacity: 1, transition: { duration: 0.2 } },
  exit: { opacity: 0, transition: { duration: 0.16 } },
};

export const MODAL_PANEL: Variants = {
  initial: { opacity: 0, y: 20, scale: 0.955 },
  animate: { opacity: 1, y: 0, scale: 1, transition: SPRING_MODAL },
  exit: { opacity: 0, y: 14, scale: 0.97, transition: { duration: 0.16, ease: EASE_OUT_EXPO } },
};

// ============================================================================
// Power-up motion system v2 — icônes vivantes, transitions directionnelles,
// micro-interactions homogènes. Toutes les valeurs ci-dessous sont partagées
// par l'ensemble de l'application pour garantir une animation cohérente.
// ============================================================================

export const EASE_IN_OUT_SINE: [number, number, number, number] = [0.37, 0, 0.63, 1];
export const EASE_BACK_OUT: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

/** Ressort dynamique : pop-ins, badges, icônes. */
export const SPRING_BOUNCE: Transition = {
  type: 'spring',
  stiffness: 520,
  damping: 20,
  mass: 0.9,
};

/** Ressort souple : panneaux, entrées de conteneurs. */
export const SPRING_GENTLE: Transition = {
  type: 'spring',
  stiffness: 190,
  damping: 24,
  mass: 1,
};

/** Ressort ultra-rapide : compteurs, pastilles. */
export const SPRING_BADGE: Transition = {
  type: 'spring',
  stiffness: 640,
  damping: 22,
  mass: 0.7,
};

export const TAP_SOFT = {
  scale: 0.96,
  transition: { duration: 0.12 },
} as const;

/**
 * Transitions de page directionnelles (« exceptionnelles ») :
 * `custom` = 1 (navigation vers la droite) ou -1 (vers la gauche).
 * Glissement latéral amorti + léger zoom pour la profondeur.
 */
export const PAGE_VARIANTS: Variants = {
  initial: (dir: number = 1) => ({
    opacity: 0,
    x: dir * 32,
    scale: 0.982,
  }),
  animate: {
    opacity: 1,
    x: 0,
    scale: 1,
    transition: { duration: 0.34, ease: EASE_OUT_EXPO },
  },
  exit: (dir: number = 1) => ({
    opacity: 0,
    x: dir * -24,
    scale: 0.986,
    transition: { duration: 0.18, ease: EASE_OUT_EXPO },
  }),
};

// ----------------------------------------------------------------------------
// Icônes vivantes — entrée pop + respiration continue + hover énergique
// ----------------------------------------------------------------------------

export type IconIdleMode = 'float' | 'pulse' | 'wiggle' | 'breathe' | 'glow' | 'none';

export const ICON_POP_IN = {
  scale: 0.4,
  rotate: -12,
  opacity: 0,
} as const;

export const ICON_POP_IN_TRANSITION: Transition = {
  type: 'spring',
  stiffness: 480,
  damping: 20,
  ease: EASE_BACK_OUT,
};

export const ICON_HOVER = {
  scale: 1.15,
  rotate: 5,
  transition: SPRING_BOUNCE,
} as const;

export const ICON_TAP = {
  scale: 0.86,
  rotate: -3,
  transition: { duration: 0.1 },
} as const;

/** Boucles d'animation continue, volontairement subtiles (« vivantes »). */
export const ICON_IDLE_MOTION: Record<IconIdleMode, TargetAndTransition> = {
  float: {
    y: [0, -2.6, 0],
    transition: { duration: 3.2, repeat: Infinity, ease: EASE_IN_OUT_SINE },
  },
  pulse: {
    scale: [1, 1.08, 1],
    transition: { duration: 2.2, repeat: Infinity, ease: EASE_IN_OUT_SINE },
  },
  wiggle: {
    rotate: [0, -5, 5, 0],
    transition: { duration: 2.6, repeat: Infinity, ease: EASE_IN_OUT_SINE },
  },
  breathe: {
    scale: [1, 1.05, 1],
    opacity: [1, 0.92, 1],
    transition: { duration: 3.6, repeat: Infinity, ease: EASE_IN_OUT_SINE },
  },
  glow: {
    opacity: [1, 0.78, 1],
    transition: { duration: 2.8, repeat: Infinity, ease: EASE_IN_OUT_SINE },
  },
  none: {},
};

// ----------------------------------------------------------------------------
// Pastilles / badges — pop élastique à l'apparition et au changement de valeur
// ----------------------------------------------------------------------------

export const BADGE_POP: Variants = {
  initial: { scale: 0, opacity: 0, y: 4 },
  animate: { scale: 1, opacity: 1, y: 0, transition: SPRING_BADGE },
  exit: { scale: 0, opacity: 0, transition: { duration: 0.12 } },
};

// ----------------------------------------------------------------------------
// Listes et panneaux — entrées décalées avec ressort
// ----------------------------------------------------------------------------

export const STAGGER_CONTAINER_SPRING: Variants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: {
      staggerChildren: 0.055,
      delayChildren: 0.04,
    },
  },
};

export const STAGGER_ITEM_SPRING: Variants = {
  hidden: { opacity: 0, y: 14, scale: 0.94 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { type: 'spring', stiffness: 380, damping: 26, mass: 0.9 },
  },
};

/** Panneau latéral (Power-Up, drawers) : glissement depuis la droite. */
export const PANEL_SLIDE_RIGHT: Variants = {
  initial: { x: 72, opacity: 0 },
  animate: { x: 0, opacity: 1, transition: SPRING_MODAL },
  exit: { x: 72, opacity: 0, transition: { duration: 0.18, ease: EASE_OUT_EXPO } },
};
