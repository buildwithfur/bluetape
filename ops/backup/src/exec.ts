import { spawn } from 'node:child_process';

/**
 * Runs a program with `input` on stdin and returns its stdout. The arguments
 * can hold a database password, so an error names only the program.
 */
export function exec(program: string, args: string[], input?: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn(program, args, { stdio: 'pipe' });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', (error: NodeJS.ErrnoException) =>
      reject(new Error(`${program} could not start: ${error.code}`)),
    );
    child.on('close', (code) => {
      if (code === 0) resolve(Buffer.concat(out));
      else reject(new Error(`${program} exited with ${code}: ${Buffer.concat(err).toString().trim()}`));
    });
    // A program that stops early closes stdin; its exit code reports why.
    child.stdin.on('error', () => undefined);
    child.stdin.end(input);
  });
}
