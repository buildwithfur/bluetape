export function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

/** Runs a command, reporting its outcome as one JSON log line and an exit code. */
export async function main(job: string, work: () => Promise<object>): Promise<void> {
  try {
    console.log(JSON.stringify({ level: 'info', msg: `${job}_ok`, ...(await work()) }));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(JSON.stringify({ level: 'error', msg: `${job}_failed`, message }));
    process.exitCode = 1;
  }
}
