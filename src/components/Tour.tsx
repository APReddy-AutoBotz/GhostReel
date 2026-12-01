import { useState, useEffect, useCallback } from 'react';
import './Tour.css';

interface TourProps {
  onClose: () => void;
}

export default function Tour({ onClose }: TourProps) {
  const [currentStep, setCurrentStep] = useState(0);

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

  // Calculate card position based on highlighted element
  const getCardPosition = () => {
    const element = document.querySelector(currentStepData.highlightSelector);
    if (!element) return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };

    const rect = element.getBoundingClientRect();

    // Position card to the right of the element if possible, otherwise above
    if (currentStepData.id === 'strips' || currentStepData.id === 'hit-line') {
      // Place to the right, vertically centered
      return {
        top: `${rect.top + rect.height / 2}px`,
        left: `${rect.right + 16}px`,
        transform: 'translateY(-50%)',
      };
    } else if (currentStepData.id === 'recipes') {
      // Place to the left of the shelf
      return {
        top: `${rect.top + rect.height / 2}px`,
        left: `${rect.left - 16}px`,
        transform: 'translate(-100%, -50%)',
      };
    } else if (currentStepData.id === 'export') {
      // Place below the export button
      return {
        top: `${rect.bottom + 8}px`,
        left: `${rect.left + rect.width / 2}px`,
        transform: 'translateX(-50%)',
      };
    }

    return { top: '50%', left: '50%', transform: 'translate(-50%, -50%)' };
  };

  const cardStyle = getCardPosition();

  return (
    <div className="tour-overlay">
      <div className="tour-card" style={cardStyle}>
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
