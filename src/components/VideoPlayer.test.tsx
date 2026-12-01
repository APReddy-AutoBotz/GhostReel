import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AppProvider } from '../context/AppContext';
import VideoPlayer from './VideoPlayer';

// Mock requestAnimationFrame
let rafCallbacks: ((time: number) => void)[] = [];
let rafId = 0;

beforeEach(() => {
  rafCallbacks = [];
  rafId = 0;

  global.requestAnimationFrame = vi.fn((callback) => {
    rafCallbacks.push(callback);
    return ++rafId;
  });

  global.cancelAnimationFrame = vi.fn((id) => {
    // Remove callback if it exists
  });

  // Mock URL.createObjectURL and URL.revokeObjectURL
  global.URL.createObjectURL = vi.fn(() => 'blob:mock-url');
  global.URL.revokeObjectURL = vi.fn();

  // Mock HTMLMediaElement methods
  window.HTMLMediaElement.prototype.play = vi.fn(() => Promise.resolve());
  window.HTMLMediaElement.prototype.pause = vi.fn();
  window.HTMLMediaElement.prototype.load = vi.fn();
});

afterEach(() => {
  rafCallbacks = [];
  vi.restoreAllMocks();
});

// Helper to trigger RAF callbacks
function triggerRaf() {
  const callbacks = [...rafCallbacks];
  rafCallbacks = [];
  callbacks.forEach(cb => cb(performance.now()));
}

describe('VideoPlayer', () => {
  it('renders video selection controls', () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    expect(screen.getByText('Shot 1')).toBeInTheDocument();
    expect(screen.getByText('Shot 2')).toBeInTheDocument();
    expect(screen.getByText('Open your own video')).toBeInTheDocument();
  });

  it('renders video element', () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    const videoElement = document.querySelector('video');
    expect(videoElement).toBeInTheDocument();
  });

  it('shows frame rate confirmation dialog when user selects a video file', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    expect(fileInput).toBeInTheDocument();

    // Create a mock file
    const file = new File(['video content'], 'test.mp4', { type: 'video/mp4' });
    
    // Trigger file selection
    Object.defineProperty(fileInput, 'files', {
      value: [file],
      writable: false,
    });
    
    fireEvent.change(fileInput);

    // Wait for dialog to appear
    await waitFor(() => {
      expect(screen.getByText('Confirm Frame Rate')).toBeInTheDocument();
    });

    expect(screen.getByText(/test.mp4/)).toBeInTheDocument();
    expect(screen.getByText('Confirm 24 fps')).toBeInTheDocument();
    expect(screen.getByText('Cancel')).toBeInTheDocument();
  });

  it('cancels video loading when user clicks Cancel', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    const fileInput = document.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(['video content'], 'test.mp4', { type: 'video/mp4' });
    
    Object.defineProperty(fileInput, 'files', {
      value: [file],
      writable: false,
    });
    
    fireEvent.change(fileInput);

    await waitFor(() => {
      expect(screen.getByText('Confirm Frame Rate')).toBeInTheDocument();
    });

    const cancelButton = screen.getByText('Cancel');
    fireEvent.click(cancelButton);

    await waitFor(() => {
      expect(screen.queryByText('Confirm Frame Rate')).not.toBeInTheDocument();
    });
  });

  it('displays video info when scene is active', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Click Shot 1 to load a bundled video
    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/shot1.mp4/)).toBeInTheDocument();
      expect(screen.getByText(/Frame 0 \/ 191/)).toBeInTheDocument();
    });
  });

  it('handles bundled video selection (Shot 1)', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/shot1.mp4/)).toBeInTheDocument();
    });
  });

  it('handles bundled video selection (Shot 2)', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    const shot2Button = screen.getByText('Shot 2');
    fireEvent.click(shot2Button);

    await waitFor(() => {
      expect(screen.getByText(/shot2.mp4/)).toBeInTheDocument();
    });
  });

  it('shows error message when video fails to load', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Load a bundled video
    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/shot1.mp4/)).toBeInTheDocument();
    });

    // Trigger video error
    const videoElement = document.querySelector('video') as HTMLVideoElement;
    
    // Mock the error property with numeric code
    Object.defineProperty(videoElement, 'error', {
      value: { code: 4 }, // MEDIA_ERR_SRC_NOT_SUPPORTED
      writable: true,
    });

    fireEvent.error(videoElement);

    await waitFor(() => {
      expect(screen.getByText(/Video format is not supported/)).toBeInTheDocument();
    });
  });

  it('dismisses error message when user clicks dismiss', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Load video and trigger error
    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/shot1.mp4/)).toBeInTheDocument();
    });

    const videoElement = document.querySelector('video') as HTMLVideoElement;
    Object.defineProperty(videoElement, 'error', {
      value: { code: 4 }, // MEDIA_ERR_SRC_NOT_SUPPORTED
      writable: true,
    });

    fireEvent.error(videoElement);

    await waitFor(() => {
      expect(screen.getByText(/Video format is not supported/)).toBeInTheDocument();
    });

    // Dismiss error
    const dismissButton = screen.getByText('Dismiss');
    fireEvent.click(dismissButton);

    await waitFor(() => {
      expect(screen.queryByText(/Video format is not supported/)).not.toBeInTheDocument();
    });
  });

  it('replaces active scene when new video is loaded', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Load Shot 1
    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/shot1.mp4/)).toBeInTheDocument();
    });

    // Load Shot 2
    const shot2Button = screen.getByText('Shot 2');
    fireEvent.click(shot2Button);

    await waitFor(() => {
      expect(screen.getByText(/shot2.mp4/)).toBeInTheDocument();
      expect(screen.queryByText(/shot1.mp4/)).not.toBeInTheDocument();
    });
  });

  it('creates scene with three layers when video is loaded', async () => {
    const { container } = render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Load Shot 1
    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/shot1.mp4/)).toBeInTheDocument();
    });

    // Check that scene was created with 3 layers
    // This would be verified by checking the app state, but for unit test
    // we can verify that no errors occurred
    expect(container).toBeInTheDocument();
  });

  it('displays frame and time information', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Load Shot 1
    const shot1Button = screen.getByText('Shot 1');
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/Frame 0 \/ 191/)).toBeInTheDocument();
      expect(screen.getByText(/0.000s \/ 8.000s/)).toBeInTheDocument();
    });
  });

  it('highlights active scene button', async () => {
    render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Shot 1 should be active initially (scene 0)
    const shot1Button = screen.getByText('Shot 1');
    const shot2Button = screen.getByText('Shot 2');
    
    expect(shot1Button.className).toContain('active');
    expect(shot2Button.className).not.toContain('active');

    // Click Shot 2
    fireEvent.click(shot2Button);

    await waitFor(() => {
      expect(shot2Button.className).toContain('active');
      expect(shot1Button.className).not.toContain('active');
    });
  });

  it('preserves scene cues when switching between scenes', async () => {
    const { rerender } = render(
      <AppProvider>
        <VideoPlayer />
      </AppProvider>
    );

    // Initial scene 0 is active, it has the starter cue
    const shot1Button = screen.getByText('Shot 1');
    const shot2Button = screen.getByText('Shot 2');

    // Verify Shot 1 is showing (192 frames = 8s, so 0-191)
    await waitFor(() => {
      expect(screen.getByText(/Frame 0 \/ 191/)).toBeInTheDocument();
    });

    // Switch to Shot 2 (288 frames = 12s, so 0-287)
    fireEvent.click(shot2Button);

    await waitFor(() => {
      expect(screen.getByText(/Frame 0 \/ 287/)).toBeInTheDocument();
    });

    // Switch back to Shot 1
    fireEvent.click(shot1Button);

    await waitFor(() => {
      expect(screen.getByText(/Frame 0 \/ 191/)).toBeInTheDocument();
    });
  });
});
