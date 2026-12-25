/** One JSON object per line, so Coolify/Docker logs stay searchable. */
type Fields = Record<string, unknown>;

const write = (level: 'info' | 'warn' | 'error', event: string, fields: Fields = {}): void => {
  if (process.env.LOG === 'off') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...fields });
  if (level === 'error') console.error(line);
  else console.log(line);
};

export const log = {
  info: (event: string, fields?: Fields) => write('info', event, fields),
  warn: (event: string, fields?: Fields) => write('warn', event, fields),
  error: (event: string, error: unknown, fields?: Fields) =>
    write('error', event, {
      ...fields,
      message: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    }),
};
