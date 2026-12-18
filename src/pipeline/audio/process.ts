import { spawn } from "node:child_process";
import { once } from "node:events";

export const ffmpegPath = (): string => process.env.FFMPEG_PATH?.trim() || "ffmpeg";

export async function runProcess(
  command: string,
  args: readonly string[],
  input: Uint8Array | null = null,
): Promise<Buffer> {
  const child = spawn(command, args);
  const output: Buffer[] = [];
  let message = "";
  child.stdout.on("data", (bytes: Buffer) => output.push(bytes));
  child.stderr.setEncoding("utf8").on("data", (text: string) => {
    if (message.length < 500) message = (message + text).trimStart().slice(0, 500);
  });
  child.stdin.on("error", () => undefined);
  const exit = once(child, "close");
  child.stdin.end(input ?? undefined);
  const [code, signal] = await exit.catch((cause: Error) => {
    throw new Error(`runProcess: cannot start ${command}: ${cause.message}`, { cause });
  });
  if (code !== 0)
    throw new Error(`runProcess: ${command} exited with ${code ?? signal}: ${message.trimEnd()}`);
  return Buffer.concat(output);
}

export const runFfmpeg = (args: readonly string[], input: Uint8Array | null = null) =>
  runProcess(ffmpegPath(), ["-hide_banner", "-loglevel", "error", ...args], input);

export async function decodeMono16k(audioPath: string): Promise<Int16Array> {
  const raw = await runFfmpeg(["-i", audioPath, "-f", "s16le", "-ac", "1", "-ar", "16000", "-"]);
  const bytes = raw.byteLength - (raw.byteLength % 2);
  if (bytes === raw.buffer.byteLength) return new Int16Array(raw.buffer);
  return new Int16Array(new Uint8Array(raw.subarray(0, bytes)).buffer);
}
