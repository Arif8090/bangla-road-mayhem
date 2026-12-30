import './ui/styles.css';
import { Game } from './core/Game';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('gameCanvas') as HTMLCanvasElement | null;
  const uiRoot = document.getElementById('uiRoot') as HTMLElement | null;
  if (!canvas || !uiRoot) {
    throw new Error('Missing #gameCanvas or #uiRoot in index.html');
  }

  // Register PWA Service Worker for offline play & Android installability
  if ('serviceWorker' in navigator && import.meta.env.PROD) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // ignore SW registration failure in restricted environments
      });
    });
  }

  const game = new Game(canvas, uiRoot);
  await game.start();
}

bootstrap().catch((err) => {
  console.error('Failed to initialize Mamar Rasta BD:', err);
});
