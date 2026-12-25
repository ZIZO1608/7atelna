import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { DjSong, SongFile } from '../../../shared/types.ts';
import { Failure, type DjApi } from '../lib/api.ts';

// Chrome and Edge can write into a folder the person picks. TypeScript does not know these calls yet.
type Permission = { mode: 'readwrite' };
type FolderHandle = FileSystemDirectoryHandle & {
  queryPermission?: (p: Permission) => Promise<PermissionState>;
  requestPermission?: (p: Permission) => Promise<PermissionState>;
};
type Picker = (options: { id: string; mode: 'readwrite'; startIn: 'music' }) => Promise<FolderHandle>;

const picker = (): Picker | undefined => (window as { showDirectoryPicker?: Picker }).showDirectoryPicker;
const READ_WRITE: Permission = { mode: 'readwrite' };
const RETRY_MS = 4000;

export type FolderState =
  | { state: 'unsupported' | 'none' }
  /** The browser remembers the folder but wants a click before using it again. */
  | { state: 'ask'; name: string }
  | { state: 'on'; name: string };

/** File name to upload: which song this site has put into which file of the folder. */
type Written = Map<string, string>;
type Kept = { folder: FolderHandle; written: Written };

/** The one thing IndexedDB is needed for: it can keep a folder, which localStorage cannot. */
const memory = {
  open: (): Promise<IDBDatabase> =>
    new Promise((done, fail) => {
      const request = indexedDB.open('7atelna', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('keep');
      request.onsuccess = () => done(request.result);
      request.onerror = () => fail(request.error);
    }),
  get: async <K extends keyof Kept>(key: K): Promise<Kept[K] | null> => {
    const db = await memory.open();
    return new Promise((done) => {
      const request = db.transaction('keep').objectStore('keep').get(key);
      request.onsuccess = () => done((request.result as Kept[K] | undefined) ?? null);
      request.onerror = () => done(null);
    });
  },
  set: async <K extends keyof Kept>(key: K, value: Kept[K]): Promise<void> => {
    const db = await memory.open();
    db.transaction('keep', 'readwrite').objectStore('keep').put(value, key);
  },
};

/** Null when there is no such file. A file that cannot be read right now still counts as being there. */
const sizeOf = async (folder: FolderHandle, name: string): Promise<number | null> =>
  folder.getFileHandle(name).then(
    (handle) => handle.getFile().then((file) => file.size, () => -1),
    () => null,
  );

/**
 * The name to save a song under, or null when it is already there. A different file with the same name may be the
 * DJ's own, or another guest's recording, so it is left alone and ours gets a number. An empty file is what is left
 * when the page was closed in the middle of saving.
 */
const nameToSave = async (folder: FolderHandle, file: SongFile, written: Written): Promise<string | null> => {
  // DJ programs write their own notes into a song, so one we saved may have another size by now.
  for (const [name, id] of written) if (id === file.id && (await sizeOf(folder, name))) return null;
  const dot = file.name.lastIndexOf('.');
  for (let n = 1; ; n++) {
    const name = n === 1 ? file.name : `${file.name.slice(0, dot)} (${n})${file.name.slice(dot)}`;
    const size = await sizeOf(folder, name);
    if (!size) return name;
    // Two songs may share a name and even a size, so this only counts for a file we know nothing about.
    if (size === file.bytes && !written.has(name)) return null;
  }
};

/** Saves every uploaded song into a folder on the DJ's laptop, where any DJ program can see it. */
export const useFolder = (api: DjApi, songs: ReadonlyMap<number, DjSong>, onLost: () => void) => {
  const [folder, setFolder] = useState<FolderState>({ state: picker() ? 'none' : 'unsupported' });
  const [saving, setSaving] = useState<string | null>(null);
  const handle = useRef<FolderHandle | null>(null);
  const waiting = useRef<SongFile[]>([]);
  const written = useRef<Written>(new Map());
  const working = useRef(false);
  const retry = useRef(0);
  const lost = useRef(onLost);
  lost.current = onLost;

  const save = useCallback(
    async (to: FolderHandle, file: SongFile) => {
      const name = await nameToSave(to, file, written.current);
      if (name) {
        const song = await api.fetchFile(file.id);
        const writer = await (await to.getFileHandle(name, { create: true })).createWritable();
        await writer.write(song);
        await writer.close();
        written.current.set(name, file.id);
        await memory.set('written', written.current).catch(() => undefined);
      }
      await api.fileSaved(file.id);
    },
    [api],
  );

  const work = useCallback(async () => {
    if (working.current) return;
    working.current = true;
    clearTimeout(retry.current);
    try {
      for (let file = waiting.current[0]; file && handle.current; file = waiting.current[0]) {
        setSaving(file.id);
        await save(handle.current, file).catch((error: unknown) => {
          // Taken back by the guest, or the party is over. Nothing to save, and no reason to stop.
          if (!(error instanceof Failure && error.code === 'not-found')) throw error;
        });
        waiting.current.shift();
      }
    } catch (error) {
      // The internet dropped, not the folder. The song keeps its place and is tried again.
      if (error instanceof Failure) {
        retry.current = window.setTimeout(() => void work(), RETRY_MS);
        return;
      }
      // The folder was moved, the drive unplugged, or the permission taken back.
      const name = handle.current?.name ?? '';
      handle.current = null;
      waiting.current = [];
      setFolder(name ? { state: 'ask', name } : { state: 'none' });
      lost.current();
    } finally {
      working.current = false;
      setSaving(null);
    }
  }, [save]);
  useEffect(
    () => () => {
      clearTimeout(retry.current);
      handle.current = null;
    },
    [],
  );

  const queue = useCallback(
    (files: SongFile[]) => {
      const known = new Set(waiting.current.map((file) => file.id));
      waiting.current.push(...files.filter((file) => !known.has(file.id)));
      void work();
    },
    [work],
  );

  const allFiles = useRef<SongFile[]>([]);
  allFiles.current = [...songs.values()].flatMap((song) => (song.file ? [song.file] : []));

  /** Starts using a folder, and first copies in whatever it is missing. */
  const use = useCallback(
    async (chosen: FolderHandle) => {
      const before = await memory.get('folder').catch(() => null);
      const same = before && (await chosen.isSameEntry(before).catch(() => false));
      written.current = (same && (await memory.get('written').catch(() => null))) || new Map();
      if (!same) await memory.set('written', written.current).then(() => memory.set('folder', chosen)).catch(() => undefined);
      handle.current = chosen;
      setFolder({ state: 'on', name: chosen.name });
      queue(allFiles.current);
    },
    [queue],
  );

  const choose = useCallback(async () => {
    const chosen = await picker()?.({ id: '7atelna', mode: 'readwrite', startIn: 'music' }).catch(() => null);
    if (chosen) await use(chosen);
  }, [use]);

  const reconnect = useCallback(async () => {
    const kept = await memory.get('folder').catch(() => null);
    if (kept && (await kept.requestPermission?.(READ_WRITE).catch(() => 'denied')) === 'granted') await use(kept);
    else await choose();
  }, [choose, use]);

  useEffect(() => {
    if (!picker()) return;
    void (async () => {
      const kept = await memory.get('folder').catch(() => null);
      if (!kept || handle.current) return;
      const allowed = await kept.queryPermission?.(READ_WRITE).catch(() => 'prompt');
      if (allowed === 'granted') await use(kept);
      else setFolder({ state: 'ask', name: kept.name });
    })();
  }, [use]);

  useEffect(() => {
    if (!handle.current) return;
    const fresh = allFiles.current.filter((file) => !file.savedAt);
    if (fresh.length) queue(fresh);
  }, [songs, queue]);

  return { folder, saving, choose, reconnect };
};
