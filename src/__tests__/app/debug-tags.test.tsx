import { beforeEach, expect, jest, test } from '@jest/globals';
import { render, screen, userEvent } from '@testing-library/react-native';
import { File } from 'expo-file-system';

import { readTags } from '@/models/audio-tags';

import DebugTagsScreen from '@/app/debug-tags';

jest.mock('expo-file-system', () => ({ File: { pickFileAsync: jest.fn() } }));
jest.mock('@/models/audio-tags', () => ({ readTags: jest.fn() }));

const pickFileAsync = File.pickFileAsync as unknown as jest.Mock<(...args: unknown[]) => Promise<unknown>>;
const mockedReadTags = readTags as jest.MockedFunction<typeof readTags>;

beforeEach(() => {
  pickFileAsync.mockReset();
  mockedReadTags.mockReset();
});

async function pickFile() {
  const user = userEvent.setup();
  await render(<DebugTagsScreen />);
  await user.press(screen.getByRole('button', { name: 'Pick an audio file' }));
}

test('shows the tags of the picked file, with (none) for missing ones', async () => {
  pickFileAsync.mockResolvedValue({
    canceled: false,
    result: { name: 'song.mp3', uri: 'file:///music/song.mp3' },
  });
  mockedReadTags.mockResolvedValue({ title: 'Glass Hours', artist: 'Northbound Static' });

  await pickFile();

  expect(pickFileAsync).toHaveBeenCalledWith({ mimeTypes: ['audio/*'] });
  expect(mockedReadTags).toHaveBeenCalledWith('file:///music/song.mp3');
  expect(await screen.findByText('Title: Glass Hours')).toBeTruthy();
  expect(screen.getByText('Artist: Northbound Static')).toBeTruthy();
  expect(screen.getByText('Album: (none)')).toBeTruthy();
});

test('shows nothing when the picker is canceled', async () => {
  pickFileAsync.mockResolvedValue({ canceled: true, result: null });

  await pickFile();

  expect(mockedReadTags).not.toHaveBeenCalled();
  expect(screen.queryByText(/^Title:/)).toBeNull();
});

test('shows the error when reading fails', async () => {
  pickFileAsync.mockRejectedValue(new Error('permission denied'));

  await pickFile();

  expect(await screen.findByText('Error: permission denied')).toBeTruthy();
});
