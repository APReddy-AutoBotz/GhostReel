import { useState, useEffect, useCallback } from 'react';
import './Tour.css';

interface TourProps {
  onClose: () => void;
}

export default function Tour({ onClose }: TourProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const [cardPosition, setCardPosition] = useState<React.CSSProperties>({});

  const steps = [
    {
      id: 'strips',
      title: 'Drawn Strips',
      content: 'Each sound is three drawn strips: wave shape, pitch and loudness. Draw on a strip to change the sound.',
      highlightSelector: '.strip-canvas',
    },
    {
      id: 'hit-line',
      title: 'Hit Line',
      content: 'The red Hit line is the picture frame the sound lands on. Drag Start or End and the Hit stays on its frame.',
      highlightSelector: '.strip-canvas', // Hit marker is on canvas
    },
    {
      id: 'recipes',
      title: 'Recipes',
      content: 'Click a recipe to add a sound at the playhead.',
      highlightSelector: '.identity-shelf',
    },
    {
      id: 'export',
      title: 'Export Audio',
      content: 'Export a WAV that lines up with your picture from the first frame.',
      highlightSelector: '.export-button',
    },
  ];

  const currentStepData = steps[currentStep];

  const handleNext = useCallback(() => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      handleClose();
    }
  }, [currentStep, steps.length]);

  const handleBack = useCallback(() => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  }, [currentStep]);

  const handleClose = useCallback(() => {
    sessionStorage.setItem('ghostreel_tour_seen', 'true');
    onClose();
  }, [onClose]);

  // Calculate card position based on highlighted element
  const getCardPosition = useCallback(() => {
    const element = document.querySelector(currentStepData.highlightSelector);
    if (!element) return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };

    const rect = element.getBoundingClientRect();
    const margin = 12;
    const cardWidth = 320;
    const cardHeight = 200; // Approximate

    let top = 0;
    let left = 0;
    let transform = '';

    // Position card to the right of the element if possible, otherwise above
    if (currentStepData.id === 'strips' || currentStepData.id === 'hit-line') {
      // Place to the right, vertically centered
      top = rect.top + rect.height / 2;
      left = rect.right + 16;
      transform = 'translateY(-50%)';
      
      // Keep card in viewport
      if (left + cardWidth > window.innerWidth - margin) {
        // Not enough space on right, place on left
        left = rect.left - cardWidth - 16;
      }
      if (top - cardHeight / 2 < margin) {
        top = margin + cardHeight / 2;
      }
      if (top + cardHeight / 2 > window.innerHeight - margin) {
        top = window.innerHeight - margin - cardHeight / 2;
      }
    } else if (currentStepData.id === 'recipes') {
      // Place to the left of the shelf
      top = rect.top + rect.height / 2;
      left = rect.left - 16;
      transform = 'translate(-100%, -50%)';
      
      // Keep in viewport
      if (left - cardWidth < margin) {
        // Not enough space on left, place on right
        left = rect.right + 16;
        transform = 'translateY(-50%)';
      }
      if (top - cardHeight / 2 < margin) {
        top = margin + cardHeight / 2;
      }
      if (top + cardHeight / 2 > window.innerHeight - margin) {
        top = window.innerHeight - margin - cardHeight / 2;
      }
    } else if (currentStepData.id === 'export') {
      // Place below the export button
      top = rect.bottom + 8;
      left = rect.left + rect.width / 2;
      transform = 'translateX(-50%)';
      
      // Keep in viewport
      if (top + cardHeight > window.innerHeight - margin) {
        // Not enough space below, place above
        top = rect.top - 8;
        transform = 'translate(-50%, -100%)';
      }
      if (left - cardWidth / 2 < margin) {
        left = margin + cardWidth / 2;
      }
      if (left + cardWidth / 2 > window.innerWidth - margin) {
        left = window.innerWidth - margin - cardWidth / 2;
      }
    }

    return {
      top: `${top}px`,
      left: `${left}px`,
      transform,
    };
  }, [currentStepData]);

  // Update card position when step changes or window resizes
  useEffect(() => {
    const updatePosition = () => {
      setCardPosition(getCardPosition());
    };
    
    updatePosition();
    window.addEventListener('resize', updatePosition);
    
    return () => window.removeEventListener('resize', updatePosition);
  }, [getCardPosition]);

  // Handle Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleClose]);

  // Add highlight class to current element
  useEffect(() => {
    const element = document.querySelector(currentStepData.highlightSelector);
    if (element) {
      element.classList.add('tour-highlight');
    }

    return () => {
      const element = document.querySelector(currentStepData.highlightSelector);
      if (element) {
        element.classList.remove('tour-highlight');
      }
    };
  }, [currentStepData.highlightSelector]);

  return (
    <div className="tour-overlay">
      <div className="tour-card" style={cardPosition}>
        <div className="tour-card-header">
          <h3>{currentStepData.title}</h3>
          <span className="tour-step-indicator">
            {currentStep + 1} of {steps.length}
          </span>
        </div>
        <p className="tour-card-content">{currentStepData.content}</p>
        <div className="tour-card-buttons">
          {currentStep > 0 && (
            <button onClick={handleBack} className="tour-button tour-button-back">
              Back
            </button>
          )}
          <button onClick={handleClose} className="tour-button tour-button-skip">
            Skip tour
          </button>
          <button onClick={handleNext} className="tour-button tour-button-next">
            {currentStep < steps.length - 1 ? 'Next' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  );
}
