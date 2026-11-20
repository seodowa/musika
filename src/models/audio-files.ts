export type AudioFile = { uri: string; name: string };

export const AUDIO_EXTENSIONS: ReadonlySet<string> = new Set(['mp3', 'm4a', 'aac', 'flac', 'ogg', 'opus', 'wav']);
export const MAX_FOLDER_DEPTH = 12;

type Entry = { uri: string; name: string; list?: () => Entry[] };
type Folder = { list(): Entry[] };

function isAudio(name: string) {
  const dot = name.lastIndexOf('.');
  return dot > 0 && AUDIO_EXTENSIONS.has(name.slice(dot + 1).toLowerCase());
}

export function findAudioFiles(root: Folder, maxDepth = MAX_FOLDER_DEPTH): AudioFile[] {
  const found: AudioFile[] = [];
  const visit = (folder: Folder, depth: number) => {
    for (const entry of folder.list()) {
      if (entry.name.startsWith('.')) continue;
      if (typeof entry.list === 'function') {
        if (depth < maxDepth) visit(entry as Folder, depth + 1);
      } else if (isAudio(entry.name)) {
        found.push({ uri: entry.uri, name: entry.name });
      }
    }
  };
  visit(root, 0);
  return found;
}
