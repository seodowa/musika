import { jest } from '@jest/globals';
import { useEffect, useState } from 'react';

type Source = { uri: string };

export class FakePlaylist {
  sources: Source[] = [];
  currentIndex = 0;
  currentTime = 0;
  duration = 0;
  playing = false;
  loop = 'none';
  isLoaded = true;
  isBuffering = false;
  release = jest.fn();
  get trackCount() {
    return this.sources.length;
  }
  listeners = new Set<(extra?: object) => void>();
  setActiveForLockScreen = jest.fn();
  updateLockScreenMetadata = jest.fn();
  clear = jest.fn(() => {
    this.sources = [];
    this.currentIndex = 0;
    this.emit();
  });
  add(source: Source) {
    this.sources.push(source);
    this.emit();
  }
  insert(source: Source, index: number) {
    this.sources.splice(index, 0, source);
    if (index <= this.currentIndex && this.sources.length > 1) this.currentIndex++;
    this.emit();
  }
  remove(index: number) {
    this.sources.splice(index, 1);
    if (index < this.currentIndex) this.currentIndex--;
    this.emit();
  }
  skipTo = jest.fn((index: number) => {
    this.currentIndex = index;
    this.emit();
  });
  play() {
    this.playing = true;
    this.emit();
  }
  pause() {
    this.playing = false;
    this.emit();
  }
  next() {
    if (this.currentIndex < this.sources.length - 1) this.currentIndex++;
    this.emit();
  }
  seekTo = jest.fn(async (seconds: number) => {
    this.currentTime = seconds;
    this.emit();
  });
  previous() {
    if (this.currentIndex > 0) this.currentIndex--;
    this.emit();
  }
  addListener(_event: string, callback: (status: ReturnType<typeof snapshot> & { error?: { code: number; message: string } }) => void) {
    const listener = (extra?: object) => callback({ ...snapshot(this), ...extra });
    this.listeners.add(listener);
    return { remove: () => this.listeners.delete(listener) };
  }
  failToOpen(code = 2005) {
    this.playing = false;
    this.isLoaded = false;
    this.emit({ error: { code, message: 'Source error' } });
  }
  stopFromSystem() {
    this.playing = false;
    this.isLoaded = false;
    this.emit();
  }
  emit(extra?: object) {
    this.listeners.forEach((listener) => listener(extra));
  }
}

export const fakeAudio = { latest: null as FakePlaylist | null };

const snapshot = (playlist: FakePlaylist) => ({
  currentIndex: playlist.currentIndex,
  trackCount: playlist.sources.length,
  playing: playlist.playing,
  currentTime: playlist.currentTime,
  duration: playlist.duration,
  isLoaded: playlist.isLoaded,
  isBuffering: playlist.isBuffering,
});

export const expoAudioMock = {
  createAudioPlaylist: ({ loop = 'none' }: { loop?: string } = {}) => {
    const playlist = new FakePlaylist();
    playlist.loop = loop;
    fakeAudio.latest = playlist;
    return playlist;
  },
  useAudioPlaylist: () => {
    const [playlist] = useState(() => new FakePlaylist());
    fakeAudio.latest = playlist;
    return playlist;
  },
  useAudioPlaylistStatus: (playlist: FakePlaylist) => {
    const [status, setStatus] = useState(() => snapshot(playlist));
    useEffect(() => {
      const listener = () => setStatus(snapshot(playlist));
      playlist.listeners.add(listener);
      return () => {
        playlist.listeners.delete(listener);
      };
    }, [playlist]);
    return status;
  },
  setAudioModeAsync: jest.fn(async () => {}),
  requestNotificationPermissionsAsync: jest.fn(async () => ({ granted: true })),
};
