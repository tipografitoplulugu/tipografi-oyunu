import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/arvo/latin-700.css';
import '@fontsource/bodoni-moda/latin-700.css';
import '@fontsource/eb-garamond/latin-600.css';
import '@fontsource/eb-garamond/latin-600-italic.css';
import '@fontsource/poppins/latin-600.css';
import '@fontsource/sacramento/latin-400.css';
import '@fontsource/unifrakturmaguntia/latin-400.css';
import './styles/tokens.css';
import './styles/layout.css';
import './styles/views.css';
import './styles/share.css';
import { ErrorBoundary } from './components/ErrorBoundary';
import App from './App';

document.documentElement.dataset.appBuild = import.meta.env.VITE_BUILD_TAG || 'prod';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>
);
