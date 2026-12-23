import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/app';
import { startAppearance } from './lib/appearance';
import { startLiquidTouch } from './lib/liquid-touch';
import { appWindow } from './lib/window';
import { loadIcon } from './themes/use-icon';
import './styles/global.css';

startAppearance();
startLiquidTouch();
loadIcon();

const container = document.getElementById('root');
if (!container) throw new Error('index.html has no #root element');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// The window starts hidden so it never flashes white. By the second frame the
// interface has been painted.
requestAnimationFrame(() => requestAnimationFrame(() => void appWindow?.show()));
