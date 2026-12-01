import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { checkBrowserSupport } from './engine/browserSupport'

// Check browser support before rendering
const missing = checkBrowserSupport(window);
if (missing.length > 0) {
  document.body.innerHTML = `
    <div style="
      display: flex;
      align-items: center;
      justify-content: center;
      height: 100vh;
      font-family: sans-serif;
      background: #cfc8ba;
      padding: 20px;
      box-sizing: border-box;
    ">
      <div style="
        max-width: 600px;
        background: #f4f1ed;
        padding: 40px;
        border-radius: 8px;
        box-shadow: 0 4px 12px rgba(0,0,0,0.1);
      ">
        <h1 style="margin-top: 0; color: #14110e;">Unsupported Browser</h1>
        <p style="line-height: 1.6; color: #14110e;">
          GhostReel requires a modern browser. Tested on current Chrome for Windows and macOS.
        </p>
      </div>
    </div>
  `;
} else {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  );
}

