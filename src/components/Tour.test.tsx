import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import Tour from './Tour';

describe('Tour', () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.clear();
  });

  it('shows tour when flag is absent', () => {
    // No flag set
    expect(sessionStorage.getItem('ghostreel_tour_seen')).toBeNull();
    
    const onClose = vi.fn();
    render(<Tour onClose={onClose} />);
    
    // First step should be visible
    expect(screen.getByText('Drawn Strips')).toBeInTheDocument();
    expect(screen.getByText(/Each sound is three drawn strips/)).toBeInTheDocument();
  });

  it('sets flag when Skip tour is clicked', () => {
    const onClose = vi.fn();
    render(<Tour onClose={onClose} />);
    
    const skipButton = screen.getByText('Skip tour');
    fireEvent.click(skipButton);
    
    expect(sessionStorage.getItem('ghostreel_tour_seen')).toBe('true');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('advances through steps with Next button', () => {
    const onClose = vi.fn();
    render(<Tour onClose={onClose} />);
    
    // Step 1
    expect(screen.getByText('Drawn Strips')).toBeInTheDocument();
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
    
    // Click Next
    const nextButton = screen.getByText('Next');
    fireEvent.click(nextButton);
    
    // Step 2
    expect(screen.getByText('Hit Line')).toBeInTheDocument();
    expect(screen.getByText('2 of 4')).toBeInTheDocument();
    
    // Click Next
    fireEvent.click(screen.getByText('Next'));
    
    // Step 3
    expect(screen.getByText('Recipes')).toBeInTheDocument();
    expect(screen.getByText('3 of 4')).toBeInTheDocument();
    
    // Click Next
    fireEvent.click(screen.getByText('Next'));
    
    // Step 4
    expect(screen.getByText('Export Audio')).toBeInTheDocument();
    expect(screen.getByText('4 of 4')).toBeInTheDocument();
    
    // Last step shows "Done" instead of "Next"
    expect(screen.getByText('Done')).toBeInTheDocument();
    
    // Click Done
    fireEvent.click(screen.getByText('Done'));
    
    expect(sessionStorage.getItem('ghostreel_tour_seen')).toBe('true');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('goes back with Back button', () => {
    const onClose = vi.fn();
    render(<Tour onClose={onClose} />);
    
    // Go to step 2
    fireEvent.click(screen.getByText('Next'));
    expect(screen.getByText('Hit Line')).toBeInTheDocument();
    
    // Click Back
    const backButton = screen.getByText('Back');
    fireEvent.click(backButton);
    
    // Should be on step 1
    expect(screen.getByText('Drawn Strips')).toBeInTheDocument();
    expect(screen.getByText('1 of 4')).toBeInTheDocument();
  });

  it('closes on Escape key', () => {
    const onClose = vi.fn();
    render(<Tour onClose={onClose} />);
    
    // Press Escape
    fireEvent.keyDown(window, { key: 'Escape' });
    
    expect(sessionStorage.getItem('ghostreel_tour_seen')).toBe('true');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does not cause infinite re-render loop', async () => {
    // Add a strip-canvas element for getBoundingClientRect
    const stripCanvas = document.createElement('div');
    stripCanvas.className = 'strip-canvas';
    document.body.appendChild(stripCanvas);
    
    // Spy on getBoundingClientRect
    const getBoundingRectSpy = vi.spyOn(Element.prototype, 'getBoundingClientRect');
    
    const onClose = vi.fn();
    render(<Tour onClose={onClose} />);
    
    // Wait one tick
    await new Promise(resolve => setTimeout(resolve, 0));
    
    // Should be called a reasonable number of times (< 10)
    // Initial render + positioning + highlight effects
    expect(getBoundingRectSpy.mock.calls.length).toBeLessThan(10);
    
    getBoundingRectSpy.mockRestore();
    document.body.removeChild(stripCanvas);
  });
});
