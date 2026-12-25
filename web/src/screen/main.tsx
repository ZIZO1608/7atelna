import { render } from 'preact';
import '../styles/base.css';
import { screenApi } from '../lib/api.ts';
import { ScreenDoor } from './ScreenDoor.tsx';

const code = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const root = document.getElementById('app');
if (root) render(<ScreenDoor code={code} api={screenApi(code)} />, root);
