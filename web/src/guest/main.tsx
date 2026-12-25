import { render } from 'preact';
import '../styles/base.css';
import { guestApi } from '../lib/api.ts';
import { GuestDoor } from './GuestDoor.tsx';

const code = decodeURIComponent(location.pathname.split('/')[1] ?? '');
const root = document.getElementById('app');
if (root) render(<GuestDoor code={code} api={code ? guestApi(code) : null} />, root);
