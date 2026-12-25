import { render } from 'preact';
import '../styles/base.css';
import { AdminApp } from './AdminApp.tsx';

const root = document.getElementById('app');
if (root) render(<AdminApp />, root);
