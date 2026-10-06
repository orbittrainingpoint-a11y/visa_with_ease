import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App';
import { BusinessProductRoutes } from './b2b/B2BPages';
import './styles.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      {/* The business build (VITE_PRODUCT=business) serves only the business surface. */}
      {import.meta.env.VITE_PRODUCT === 'business' ? <BusinessProductRoutes /> : <App />}
    </BrowserRouter>
  </React.StrictMode>
);
