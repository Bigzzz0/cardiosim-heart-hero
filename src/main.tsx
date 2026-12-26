import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { installHaptics } from './course/haptics';
import './ui-scale.css';
import './index.css';
import './course/reading-font.css';

installHaptics();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
