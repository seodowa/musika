import { jest } from '@jest/globals';

export const fakeFiles = new Map<string, Uint8Array>();
export const createFolder = jest.fn();

type Place = { uri: string } | string;
const uriOf = (place: Place, name?: string) =>
  typeof place === 'string' ? place : `${place.uri}${name ?? ''}`;

class FakeFile {
  uri: string;
  constructor(place: Place, name?: string) {
    this.uri = uriOf(place, name);
  }
  get exists() {
    return fakeFiles.has(this.uri);
  }
  get size() {
    return fakeFiles.get(this.uri)?.length ?? 0;
  }
  async digest(algorithm: 'SHA-256') {
    if (algorithm !== 'SHA-256' || !this.exists) throw new Error(`Can't digest ${this.uri}`);
    return `fake-sha256-${[...fakeFiles.get(this.uri)!].join('.')}`;
  }
  async write(data: Uint8Array) {
    fakeFiles.set(this.uri, data);
  }
  delete() {
    fakeFiles.delete(this.uri);
  }
  async move(to: { uri: string }) {
    fakeFiles.set(to.uri, fakeFiles.get(this.uri)!);
    fakeFiles.delete(this.uri);
    this.uri = to.uri;
  }
}

class FakeDirectory {
  uri: string;
  create = createFolder;
  constructor(parent: { uri: string }, name: string) {
    this.uri = `${parent.uri}${name}/`;
  }
  get exists() {
    return [...fakeFiles.keys()].some((uri) => uri.startsWith(this.uri));
  }
  list() {
    return [...fakeFiles.keys()]
      .filter((uri) => uri.startsWith(this.uri))
      .map((uri) => new FakeFile({ uri: this.uri }, uri.slice(this.uri.length)));
  }
}

export const expoFileSystemMock = {
  Paths: { document: { uri: 'file:///docs/' }, availableDiskSpace: 8_200_000_000 },
  File: FakeFile,
  Directory: FakeDirectory,
};
