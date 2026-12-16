import React from 'react';
import { motion } from 'framer-motion';

const SHIMMER = {
  initial: { backgroundPosition: '200% 0%' } as const,
  animate: { backgroundPosition: '-200% 0%' } as const,
  transition: { duration: 1.5, repeat: Infinity, ease: 'linear' } as const,
};

interface SkeletonRectProps {
  width?: string | number;
  height?: string | number;
  radius?: string;
}

export function SkeletonRect({ width = '100%', height = '16px', radius = '0.5rem' }: SkeletonRectProps) {
  const w = typeof width === 'number' ? `${width}px` : width;
  const h = typeof height === 'number' ? `${height}px` : height;
  return (
    <motion.div
      animate={SHIMMER.animate}
      transition={SHIMMER.transition}
      className="bg-slate-200 dark:bg-white/[0.06] animate-pulse erp-shimmer"
      style={{ width: w, height: h, borderRadius: radius }}
    />
  );
}

interface SkeletonCircleProps {
  size?: string | number;
}

export function SkeletonCircle({ size = '32px' }: SkeletonCircleProps) {
  const s = typeof size === 'number' ? `${size}px` : size;
  return (
    <motion.div
      animate={SHIMMER.animate}
      transition={SHIMMER.transition}
      className="rounded-full bg-slate-200 dark:bg-white/[0.06] animate-pulse erp-shimmer"
      style={{ width: s, height: s }}
    />
  );
}

interface SkeletonTextLineProps {
  width?: string | number;
  height?: string | number;
}

export function SkeletonTextLine({ width = '60%', height = '14px' }: SkeletonTextLineProps) {
  return <SkeletonRect width={width} height={height} radius="0.25rem" />;
}

interface SkeletonCardProps {
  height?: string | number;
}

export function SkeletonCard({ height = '120px' }: SkeletonCardProps) {
  const h = typeof height === 'number' ? `${height}px` : height;
  return (
    <motion.div
      animate={SHIMMER.animate}
      transition={SHIMMER.transition}
      className="w-full rounded-xl border bg-slate-50 dark:bg-[#0B0F17] border-slate-200/60 dark:border-white/[0.06] animate-pulse erp-shimmer"
      style={{ height: h }}
    />
  );
}
