import { useEffect, useRef, useState } from 'react';
import { NAV_ITEMS, type NavTab } from '../navigation/navItems.ts';

/** État purement visuel : thème, largeur et sens des transitions. */
export function useAppDisplay(activeTab: NavTab) {
  const [isMobile, setIsMobile] = useState(typeof window !== 'undefined' && window.innerWidth < 1024);
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('ivoirewash_theme');
    return saved ? saved === 'dark' : true;
  });
  const prevTabRef = useRef(activeTab);
  const [tabDirection, setTabDirection] = useState(1);

  useEffect(() => {
    const order = NAV_ITEMS.map((n) => n.id);
    const prevIndex = order.indexOf(prevTabRef.current);
    const nextIndex = order.indexOf(activeTab);
    if (prevIndex !== nextIndex) setTabDirection(nextIndex > prevIndex ? 1 : -1);
    prevTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('ivoirewash_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('ivoirewash_theme', 'light');
    }
  }, [isDark]);

  useEffect(() => {
    const handleResize = () => setIsMobile(window.innerWidth < 1024);
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  return { isMobile, isDark, setIsDark, tabDirection };
}
