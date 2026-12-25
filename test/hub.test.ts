import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { test } from 'node:test';
import { Hub } from '../server/hub.ts';

/** A phone that fell asleep: it takes nothing in, so its line never finishes closing. */
const sleepingPhone = () => {
  const written: string[] = [];
  const line = Object.assign(new EventEmitter(), {
    destroyed: false,
    writableEnded: false,
    writableLength: 0,
    writeHead: () => undefined,
    write: (text: string) => {
      if (line.writableEnded) throw new Error('write after end');
      written.push(text);
    },
    end: () => (line.writableEnded = true),
  });
  return { line: line as unknown as ServerResponse, written };
};

test('a sleeping phone whose line was closed gets nothing more, and does not stop the server', () => {
  const hub = new Hub();
  const { line, written } = sleepingPhone();
  const client = hub.join(1, 'guest', 1, line, {});
  client.send('before');
  client.close();
  assert.equal(hub.room(1).size, 1, 'it is still in the room');
  for (const one of hub.room(1)) one.send('after');
  assert.deepEqual(written.slice(1), ['before']);
  hub.closeAll();
});
