import type { Transition, Variants } from 'framer-motion';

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
