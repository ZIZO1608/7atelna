import { spawn, type ChildProcess } from 'node:child_process';

/**
 * Windows: the request a video player makes, for as long as the server runs. Plugged in, asking once is enough.
 * On battery Windows drops the request after a few minutes, so the sleep timer is also set back every 30 seconds.
 */
const WINDOWS = `
  $ErrorActionPreference = 'Stop'
  $power = Add-Type -PassThru -Namespace Party -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);'
  $server = Get-Process -Id ${process.pid}
  $continuous = 2147483648; $system = 1
  if ($power::SetThreadExecutionState($continuous + $system) -eq 0) { exit 1 }
  'awake'
  while (-not $server.WaitForExit(30000)) { [void]$power::SetThreadExecutionState($system) }`;

const helper = (): ChildProcess | null => {
  if (process.platform === 'win32') {
    return spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  }
  // Detached, so Ctrl+C reaches the server only. It leaves by itself once the server is gone.
  if (process.platform === 'darwin') return spawn('caffeinate', ['-i', '-w', String(process.pid)], { detached: true, stdio: 'ignore' });
  // A server in a data centre never sleeps.
  return null;
};

/**
 * A laptop that falls asleep takes the whole party offline. This keeps it awake while the server runs, and changes
 * no settings: the helper ends together with this program, however it ends. Closing the lid still means sleep.
 */
export const stayAwake = (): void => {
  const child = helper();
  if (!child) return;
  const awake = () => console.log('  This computer stays awake while the server runs. Keep it plugged in, and do not close the lid.');
  // Windows answers once it has agreed. The Mac's own tool says nothing.
  if (child.stdout) child.stdout.once('data', awake);
  else child.once('spawn', awake);
  // Every failure ends in 'close', where the owner hears about it once.
  child.on('error', () => {});
  child.once('close', () => console.warn('  This computer may fall asleep, and that stops the party. Set its sleep time to "Never" for tonight.'));
};
