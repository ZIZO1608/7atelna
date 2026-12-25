import type { DjAction, DjSong } from '../../../shared/types.ts';
import type { DjApi } from '../lib/api.ts';
import type { Say } from '../lib/lang.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Sheet } from '../ui/parts.tsx';
import { EXAMPLE_ID } from './example.ts';

type Props = { song: DjSong; t: Say; act: (song: DjSong, action: DjAction) => void; api: DjApi; onClose: () => void; onFail: () => void };

/** Everything that is needed now and then, kept out of the way of what is needed all the time. */
export const MoreSheet = ({ song, t, act, api, onClose, onFail }: Props) => {
  const item = (icon: IconName, label: string, run: () => void) => (
    <button
      type="button"
      class="menu-item"
      onClick={() => {
        run();
        onClose();
      }}
    >
      <Icon name={icon} />
      <span dir="auto">{label}</span>
    </button>
  );
  const playing = song.status === 'playing';
  return (
    <Sheet title={song.title} onClose={onClose} t={t}>
      <div class="menu">
        {song.status === 'new' && item('play', t('markPlaying'), () => act(song, 'play'))}
        {song.status === 'next' && item('up', t('playFirst'), () => act(song, 'first'))}
        {song.status !== 'new' && item('undo', t('toList'), () => act(song, 'back'))}
        {!song.file && !playing && item('upload', t(song.needsFile ? 'askedFile' : 'askFile'), () => act(song, 'ask-file'))}
        {song.file && (
          <a class="menu-item" href={api.fileUrl(song.file.id)} download={song.file.name} onClick={onClose}>
            <Icon name="download" />
            <span>{t('download')}</span>
          </a>
        )}
        {song.link && song.id !== EXAMPLE_ID && (
          <a class="menu-item" href={song.link} target="_blank" rel="noopener noreferrer" onClick={onClose}>
            <Icon name="out" />
            <span>{t('openLink', { host: song.host ?? '' })}</span>
          </a>
        )}
        {!playing && item('skip', t('skip'), () => act(song, 'skip'))}
        {song.askers.map((person) => (
          <span key={person.guestId}>
            {item('mute', t(person.muted ? 'unmute' : 'mute', { name: person.name || t('someone') }), () => void api.mute(person.guestId, !person.muted).catch(onFail))}
          </span>
        ))}
      </div>
    </Sheet>
  );
};
