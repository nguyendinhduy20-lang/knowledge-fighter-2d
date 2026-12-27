import React from 'react';
import { MissionsScreen } from '../screens/MissionsScreen';
import type { QuickNavDestination } from '@shared/missionsConfig';

export const MissionsModal: React.FC<{
  onClose: () => void;
  onQuickNavigate?: (dest: QuickNavDestination) => void;
}> = ({ onClose, onQuickNavigate }) => (
  <div className="absolute inset-0 z-50 flex flex-col">
    <MissionsScreen onBack={onClose} onQuickNavigate={onQuickNavigate ?? (() => onClose())} />
  </div>
);

