'use client';

import { Moon, Sun } from 'lucide-react';
import { useTheme } from './ThemeProvider';

export default function ThemeToggle() {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      onClick={toggleTheme}
      aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
      className="relative w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-white/80 dark:bg-[#17233b]/95 backdrop-blur-md border border-slate-200/80 dark:border-white/15 flex items-center justify-center text-slate-600 dark:text-slate-200 hover:bg-white dark:hover:bg-[#1f2f4e] hover:text-slate-900 dark:hover:text-white transition-all duration-200 shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_4px_12px_rgba(0,0,0,0.4)] active:scale-95 shrink-0 cursor-pointer"
    >
      <Sun
        className={`w-[18px] h-[18px] sm:w-5 sm:h-5 absolute transition-all duration-300 ${
          theme === 'dark' ? 'opacity-0 rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100 text-amber-500'
        }`}
      />
      <Moon
        className={`w-[18px] h-[18px] sm:w-5 sm:h-5 absolute transition-all duration-300 ${
          theme === 'dark' ? 'opacity-100 rotate-0 scale-100 text-sky-300' : 'opacity-0 -rotate-90 scale-50'
        }`}
      />
    </button>
  );
}
