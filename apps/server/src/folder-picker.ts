import { execFile } from 'node:child_process';
let picking = false;
/** Native selection only; never registers or modifies the selected directory. */
export async function chooseWorkspace(): Promise<string | null> {
  if (process.platform !== 'darwin')
    throw new Error(
      'Native folder selection is available on macOS. Enter the directory path manually on this platform.',
    );
  if (picking) throw new Error('A folder chooser is already open. Finish or cancel it first.');
  picking = true;
  try {
    return await new Promise((resolve, reject) => {
      execFile(
        '/usr/bin/osascript',
        [
          '-e',
          'activate',
          '-e',
          'POSIX path of (choose folder with prompt "เลือกโฟลเดอร์โปรเจกต์ที่ต้องการให้ Agent ทำงาน")',
        ],
        { timeout: 180000, maxBuffer: 16384 },
        (error, stdout, stderr) => {
          if (error) {
            if (/\(-128\)/.test(stderr)) resolve(null);
            else
              reject(
                new Error(
                  error.killed
                    ? 'Folder selection timed out. Please try again.'
                    : stderr.trim() || error.message,
                ),
              );
          } else resolve(stdout.replace(/\r?\n$/, ''));
        },
      );
    });
  } finally {
    picking = false;
  }
}
