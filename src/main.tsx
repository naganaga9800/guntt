import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { UIProvider, extendConfig } from '@yamada-ui/react';
import './index.css';
import App from './App';

const appConfig = extendConfig({
  breakpoint: {
    direction: 'up',
  },
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <UIProvider config={appConfig}>
      <App />
    </UIProvider>
  </StrictMode>
);
