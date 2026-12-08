import React from 'react';
import { CheckCircle2, Info } from 'lucide-react';
import { DataSourceMetadata } from '../types/transport';

interface DemoNoticeBannerProps {
  metadata: DataSourceMetadata;
  extraNote?: string;
}

export const DemoNoticeBanner: React.FC<DemoNoticeBannerProps> = ({ metadata, extraNote }) => {
  const isLive = metadata.isLiveConnected;
  return (
    <div
      className={`bg-white border rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-neutral-600 ${
        isLive ? 'border-[#15803D]/30' : 'border-neutral-200/90'
      }`}
    >
      {isLive ? (
        <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
      ) : (
        <Info className="w-4 h-4 text-[#9A7209] shrink-0 mt-0.5" />
      )}
      <div className="leading-relaxed">
        <span className="font-semibold text-neutral-900">
          {isLive ? 'Live Google Sheets Data:' : 'Demonstration Data:'}
        </span>{' '}
        {extraNote || metadata.disclaimer}
      </div>
    </div>
  );
};
