import { defineConfig } from 'vitest/config';

export default defineConfig({
  // relative paths, so the build works under any sub-path (GitHub Pages serves it at /ShowTime/)
  base: './',
  test: { include: ['tests/**/*.test.ts'] },
});
