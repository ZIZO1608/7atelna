import { useEffect, useState } from 'preact/hooks';
import type { Where } from '../../../shared/types.ts';
import { call } from './api.ts';

/** The address phones should open. On the laptop that runs the server, "localhost" would lead them nowhere. */
export const useWhere = (): Where => {
  const [where, setWhere] = useState<Where>({ base: location.origin, local: false });
  useEffect(() => {
    call<Where>('GET', '/api/where').then(setWhere, () => undefined);
  }, []);
  return where;
};
