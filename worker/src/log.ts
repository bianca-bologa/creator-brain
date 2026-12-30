/* JSON-lines logging. Only ids, kinds, counts, durations and error codes: never prompts, user text, photos or
   results, and never keys. */
type Fields = Record<string, string | number | boolean | null | undefined>;
export type Logger = { info: (msg: string, f?: Fields) => void; warn: (msg: string, f?: Fields) => void; error: (msg: string, f?: Fields) => void };

export const log: Logger = {
  info: (msg, f) => write('info', msg, f),
  warn: (msg, f) => write('warn', msg, f),
  error: (msg, f) => write('error', msg, f),
};

function write(level: string, msg: string, f?: Fields) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...f });
  (level === 'info' ? process.stdout : process.stderr).write(line + '\n');
}

export const silentLog: Logger = { info: () => {}, warn: () => {}, error: () => {} };
