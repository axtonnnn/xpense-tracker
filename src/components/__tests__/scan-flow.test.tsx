import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import type { ReactElement } from 'react';

import { useScanFlow } from '../ScanFlow';
import { ApiError } from '@/lib/api';

// jest.mock calls below are hoisted above these imports.

// The hook is called directly (there is no component renderer in this project), so React's state and refs
// are swapped for plain values the test controls.
const mockState: { value: unknown } = { value: null };
jest.mock('react', () => {
  const actual = jest.requireActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: (initial: unknown) => [mockState.value ?? initial, (next: unknown) => (mockState.value = next)],
    useRef: (initial: unknown) => ({ current: initial }),
  };
});
jest.mock('expo-router', () => ({ router: { push: jest.fn(), navigate: jest.fn() } }));
jest.mock('expo-sqlite', () => ({ useSQLiteContext: () => ({}) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../motion', () => ({ Appear: () => null }));
jest.mock('../pictures', () => ({ Corners: () => null, ReadingReceipt: () => null, ReceiptPicture: () => null, WorkingBar: () => null }));
jest.mock('../ui', () => ({ AppText: () => null, Button: () => null, TextLink: () => null, TopBar: () => null, haptic: jest.fn() }));
const mockSetSettings = jest.fn(async (..._args: unknown[]) => undefined);
jest.mock('@/db/settings', () => ({ setSettings: (...args: unknown[]) => mockSetSettings(...args) }));
const mockPickImage = jest.fn<(source: string) => Promise<unknown>>();
const mockRunScan = jest.fn<() => Promise<{ id: string; trialRemaining: number | null }>>();
jest.mock('@/lib/scan', () => ({
  pickImage: (source: string) => mockPickImage(source),
  runScan: () => mockRunScan(),
  takePendingScan: () => undefined,
  clearPendingScan: jest.fn(),
}));

type Props = { onRetry?: () => void; onCancel?: () => void; children?: unknown };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

/** The "Try again" handler on the "couldn't read this one" screen. */
function retryButton(element: ReactElement<Props>) {
  const children = ([] as unknown[]).concat(element.props.children);
  const failed = children.find((c): c is ReactElement<Props> => !!c && typeof c === 'object' && 'props' in c && !!(c as ReactElement<Props>).props.onRetry);
  if (!failed?.props.onRetry) throw new Error('no Try again button');
  return failed.props.onRetry;
}

beforeEach(() => {
  jest.useRealTimers();
  mockState.value = null;
  mockSetSettings.mockClear();
  mockPickImage.mockReset();
  mockRunScan.mockReset();
});

describe('useScanFlow', () => {
  it('reports a problem on the first try to the screen', async () => {
    mockPickImage.mockResolvedValue({ uri: 'x', width: 1, height: 1 });
    mockRunScan.mockRejectedValue(new ApiError('network', "Couldn't reach the AI service."));
    const onError = jest.fn();
    await useScanFlow('USD', onError).start('camera');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'network' }));
  });

  it('reports a problem after "Try again" too, instead of closing without a word', async () => {
    jest.useFakeTimers();
    mockState.value = { phase: 'failed', source: 'camera', started: 0 };
    const onError = jest.fn();
    const flow = useScanFlow('USD', onError);
    mockPickImage.mockResolvedValue({ uri: 'x', width: 1, height: 1 });
    mockRunScan.mockRejectedValue(new ApiError('ai_timeout', 'The AI took too long.', 504));
    retryButton(flow.element as ReactElement<Props>)();
    jest.advanceTimersByTime(400);
    jest.useRealTimers();
    await tick();
    await tick();
    expect(mockPickImage).toHaveBeenCalledWith('camera');
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ code: 'ai_timeout' }));
  });

  it('keeps an unreadable photo on the "couldn\'t read this one" screen, not as an error', async () => {
    mockPickImage.mockResolvedValue({ uri: 'x', width: 1, height: 1 });
    mockRunScan.mockRejectedValue(new ApiError('ai_declined', 'Not a receipt.'));
    const onError = jest.fn();
    await useScanFlow('USD', onError).start('library');
    expect(onError).not.toHaveBeenCalled();
    expect(mockState.value).toMatchObject({ phase: 'failed', source: 'library' });
  });

  it('saves the free scans left even when the scan was cancelled while it was read', async () => {
    let finish!: (v: { id: string; trialRemaining: number | null }) => void;
    mockPickImage.mockResolvedValue({ uri: 'x', width: 1, height: 1 });
    mockRunScan.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    mockState.value = null;
    const flow = useScanFlow('USD', jest.fn());
    const running = flow.start('camera');
    await tick();
    // Cancel from the reading screen, then the server answers.
    (flow as unknown as { element: ReactElement<{ onRequestClose: () => void }> }).element.props.onRequestClose();
    finish({ id: '1', trialRemaining: 2 });
    await running;
    expect(mockSetSettings).toHaveBeenCalledWith(expect.anything(), { trial_remaining: 2 });
  });
});
