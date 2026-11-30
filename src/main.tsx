import React from 'react';
import ReactDOM from 'react-dom/client';
import './styles/theme.css';
import './styles/layout.css';
import App from './ui/App';

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('Root element #root not found');

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
