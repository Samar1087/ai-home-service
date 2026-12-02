import React from 'react';

const LoadingIndicator = ({ label = 'Loading HomeEase...', className = '' }) => (
  <div
    role="status"
    aria-live="polite"
    className={`flex flex-col items-center justify-center gap-4 py-12 ${className}`}
  >
    <span className="loading-mark" aria-hidden="true">
      <span className="loading-mark__orbit" />
      <span className="loading-mark__letters">HE</span>
    </span>
    <span className="loading-label text-sm font-medium text-dark-200">{label}</span>
    <span className="loading-track" aria-hidden="true">
      <span className="loading-track__fill" />
    </span>
  </div>
);

export default LoadingIndicator;
