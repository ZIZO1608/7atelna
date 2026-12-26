import '../styles/logo.css';
import { markFor } from '../lib/logo.ts';

type Props = {
  /** The name in the language of the page. Arabic letters bring the Arabic logo. */
  name: string;
  /** The dot nods while a song is on. */
  playing?: boolean;
};

/** The logo. Its height is one em, so the size of the text around it is the size of the logo. */
export const Logo = ({ name, playing = false }: Props) => {
  const { box, letters, dot } = markFor(name);
  return (
    <svg class={`logo ${playing ? 'playing' : ''}`} style={{ width: `${box[2] / box[3]}em` }} viewBox={box.join(' ')} role="img" aria-label={name}>
      <path d={letters} />
      <circle class="logo-dot" cx={dot[0]} cy={dot[1]} r={dot[2]} />
    </svg>
  );
};
