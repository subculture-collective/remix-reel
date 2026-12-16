import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/league-gothic/400.css';
import '@fontsource-variable/libre-franklin';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
