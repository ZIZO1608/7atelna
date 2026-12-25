import { markFor, TEETH, TOOTH } from '../lib/logo.ts';

type Props = {
  /** The name in the language of the page. Arabic letters bring the Arabic logo. */
  name: string;
  /** The reel turns while a song is on. */
  turning?: boolean;
};

/** The logo. Its height is one em, so the size of the text around it is the size of the logo. */
export const Logo = ({ name, turning = false }: Props) => {
  const { box, letters, reel, tape } = markFor(name);
  return (
    <svg class={`logo ${turning ? 'spin' : ''}`} style={{ width: `${box[2] / box[3]}em` }} viewBox={box.join(' ')} role="img" aria-label={name}>
      <path d={letters} />
      <g transform={`translate(${reel.join(' ')})`}>
        <g class="hub">
          {TEETH.map((angle) => (
            <rect key={angle} {...TOOTH} rx="2.6" transform={`rotate(${angle})`} />
          ))}
        </g>
      </g>
      {tape && <path class="logo-tape" d={tape.shape} transform={`translate(${tape.at.join(' ')})`} />}
    </svg>
  );
};
