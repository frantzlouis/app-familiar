import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { SessionProvider } from './lib/session';
import App from './App';
import './styles.css';
import { registerSW } from 'virtual:pwa-register';

// Al publicar una versión nueva, la app se actualiza sola (y revisa al volver a abrirla)
const updateSW = registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update(); });
  }
});
void updateSW;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SessionProvider>
      <App />
    </SessionProvider>
  </StrictMode>
);
