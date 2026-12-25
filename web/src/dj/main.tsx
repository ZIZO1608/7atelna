import { render } from 'preact';
import '../styles/base.css';
import { djApi } from '../lib/api.ts';
import { DjDoor } from './DjDoor.tsx';

const code = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const root = document.getElementById('app');
if (root) render(<DjDoor code={code} api={djApi(code)} />, root);
