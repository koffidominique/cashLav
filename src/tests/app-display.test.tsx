import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAppDisplay } from '../components/app/hooks/useAppDisplay.ts';
import type { NavTab } from '../components/app/navigation/navItems.ts';

const initialWidth = window.innerWidth;
afterEach(() => {
  cleanup();
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: initialWidth });
  localStorage.removeItem('ivoirewash_theme');
  document.documentElement.classList.remove('dark');
  vi.restoreAllMocks();
});

describe('état visuel de l’application', () => {
  it('restaure et persiste le thème', () => {
    localStorage.setItem('ivoirewash_theme', 'light');
    const { result } = renderHook(() => useAppDisplay('dashboard'));
    expect(result.current.isDark).toBe(false);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    act(() => result.current.setIsDark(true));
    expect(localStorage.getItem('ivoirewash_theme')).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });

  it('suit la largeur mobile et retire son écouteur au démontage', () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 });
    const remove = vi.spyOn(window, 'removeEventListener');
    const { result, unmount } = renderHook(() => useAppDisplay('cash'));
    expect(result.current.isMobile).toBe(true);
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 });
    act(() => window.dispatchEvent(new Event('resize')));
    expect(result.current.isMobile).toBe(false);
    unmount();
    expect(remove).toHaveBeenCalledWith('resize', expect.any(Function));
  });

  it('conserve le sens des transitions entre onglets', () => {
    const { result, rerender } = renderHook(({ tab }: { tab: NavTab }) => useAppDisplay(tab), { initialProps: { tab: 'dashboard' as NavTab } });
    expect(result.current.tabDirection).toBe(1);
    rerender({ tab: 'cash' });
    expect(result.current.tabDirection).toBe(1);
    rerender({ tab: 'bays' });
    expect(result.current.tabDirection).toBe(-1);
    rerender({ tab: 'bays' });
    expect(result.current.tabDirection).toBe(-1);
  });
});
