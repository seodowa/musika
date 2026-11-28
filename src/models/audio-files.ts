export type FileStamp = { size: number; modifiedAt: number };
export type AudioFile = { uri: string; name: string; stamp?: FileStamp };

export const AUDIO_EXTENSIONS: ReadonlySet<string> = new Set(['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav']);
export const MAX_FOLDER_DEPTH = 12;
// Reading a file's size and modified time is two blocking native calls, so a large folder yields to the UI every so often.
export const FILES_PER_YIELD = 50;

type Entry = { uri: string; name: string; size?: number | null; lastModified?: number | null; list?: () => Entry[] };
type Folder = { list(): Entry[] };

function isAudio(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && AUDIO_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

const yieldToUi = () => new Promise((resolve) => setTimeout(resolve, 0));

async function visit(folder: Folder, depth: number, maxDepth: number, found: AudioFile[]) {
  await yieldToUi();
  let read = 0;
  for (const entry of folder.list()) {
    if (entry.name.startsWith('.')) continue;
    if (++read % FILES_PER_YIELD === 0) await yieldToUi();
    if (typeof entry.list === 'function') {
      if (depth < maxDepth) await visit(entry as Folder, depth + 1, maxDepth, found);
    } else if (isAudio(entry.name)) {
      const { size, lastModified } = entry;
      const stamp = size && lastModified ? { size, modifiedAt: lastModified } : undefined;
      found.push({ uri: entry.uri, name: entry.name, ...(stamp && { stamp }) });
    }
  }
}

export async function findAudioFiles(root: Folder, maxDepth = MAX_FOLDER_DEPTH): Promise<AudioFile[]> {
  const found: AudioFile[] = [];
  await visit(root, 0, maxDepth, found);
  return found;
}
