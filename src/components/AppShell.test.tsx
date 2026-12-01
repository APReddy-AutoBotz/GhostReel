import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import AppShell from './AppShell';
import { AppProvider } from '../context/AppContext';
import * as playback from '../playback/playback';

// Mock the playback module
vi.mock('../playback/playback', () => ({
  startPlayback: vi.fn(),
  stopPlayback: vi.fn(),
  setVolume: vi.fn(),
}));

// Mock renderCoordinator
vi.mock('../playback/renderCoordinator', () => ({
  renderSceneWithCache: vi.fn(() => ({
    samples: new Float32Array(96000),
    reductionDb: 0,
  })),
}));

// Mock VideoPlayer component
vi.mock('./VideoPlayer', () => ({
  default: ({ videoRef }: any) => {
    return <video ref={videoRef} data-testid="video-player" />;
  },
}));

// Mock StripCanvas component
vi.mock('./StripCanvas', () => ({
  default: () => <div data-testid="strip-canvas">Strip Canvas</div>,
}));

describe('AppShell', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('calls startPlayback exactly once when Play button clicked', async () => {
    const { container } = render(
      <AppProvider>
        <AppShell />
      </AppProvider>
    );

    // Find the Play button
    const playButton = screen.getByRole('button', { name: /play/i });
    
    // Click Play once
    fireEvent.click(playButton);

    // Verify startPlayback was called exactly once
    expect(playback.startPlayback).toHaveBeenCalledTimes(1);
  });
});
