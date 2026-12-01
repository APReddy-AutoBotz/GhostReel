import { useState } from 'react';
import TestPage from './TestPage';

function App() {
  const [showTest, setShowTest] = useState(false);
  
  if (showTest) {
    return (
      <div>
        <button
          onClick={() => setShowTest(false)}
          style={{
            position: 'fixed',
            top: '10px',
            right: '10px',
            padding: '8px 16px',
            backgroundColor: '#333',
            color: '#fff',
            border: 'none',
            borderRadius: '4px',
            cursor: 'pointer',
            zIndex: 1000,
          }}
        >
          Back to Main
        </button>
        <TestPage />
      </div>
    );
  }
  
  return (
    <div style={{ padding: '20px', fontFamily: 'system-ui, sans-serif' }}>
      <h1>GhostReel</h1>
      <p>MVP Implementation</p>
      <button
        onClick={() => setShowTest(true)}
        style={{
          marginTop: '20px',
          padding: '10px 20px',
          backgroundColor: '#0a84ff',
          color: '#fff',
          border: 'none',
          borderRadius: '4px',
          cursor: 'pointer',
          fontSize: '14px',
        }}
      >
        Open Engine Test Page
      </button>
    </div>
  );
}

export default App;
