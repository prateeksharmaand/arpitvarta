import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { TooltipProvider } from './components/Tooltip';
import App from './App';
import './index.css';
import { initAnalytics } from './lib/analytics';

initAnalytics('admin_portal');

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter basename="/admin">
    <TooltipProvider>
      <App />
    <Toaster
      position="top-right"
      toastOptions={{
        style: { background: 'rgb(var(--color-card))', color: 'rgb(var(--color-text-primary))', border: '1px solid rgb(var(--color-border))' },
        success: { iconTheme: { primary: '#43A047', secondary: '#fff' } },
        error: { iconTheme: { primary: '#E53935', secondary: '#fff' } },
      }}
    />
    </TooltipProvider>
  </BrowserRouter>
);
