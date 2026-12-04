import React from 'react';

interface FabikLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  subtitle?: string;
  className?: string;
}

export const FabikLogo: React.FC<FabikLogoProps> = ({
  size = 'md',
  showWordmark = false,
  subtitle,
  className = '',
}) => {
  const boxSize =
    size === 'sm' ? 'h-9 w-9' : size === 'lg' ? 'h-14 w-14' : 'h-11 w-11';

  return (
    <div className={`inline-flex items-center gap-3 min-w-0 ${className}`}>
      <div
        className={`${boxSize} relative shrink-0 rounded-xl bg-[#161918] border border-[#282E2B] flex items-center justify-center shadow-sm overflow-hidden`}
      >
        <svg
          viewBox="0 0 64 64"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-full w-full"
          aria-hidden="true"
        >
          {/* Architectural outer hairline in Vivid Emerald (#10B981) */}
          <rect
            x="5.5"
            y="5.5"
            width="53"
            height="53"
            rx="9"
            stroke="#10B981"
            strokeOpacity="0.45"
            strokeWidth="1"
          />
          {/* Minimalist architectural gable outline in Vivid Emerald (#10B981) */}
          <path
            d="M16 28.5L32 15.5L48 28.5V48.5H16V28.5Z"
            stroke="#10B981"
            strokeWidth="1.45"
            strokeLinejoin="miter"
          />
          {/* Crisp geometric F monogram in Off-White (#F8FAF9) */}
          <path
            d="M26 42.5V25.5H39.5M26 33.5H36.5"
            stroke="#F8FAF9"
            strokeWidth="2.6"
            strokeLinecap="square"
            strokeLinejoin="miter"
          />
          {/* Emerald baseline detail */}
          <line
            x1="21"
            y1="48.5"
            x2="43"
            y2="48.5"
            stroke="#10B981"
            strokeWidth="1.75"
          />
        </svg>
      </div>

      {showWordmark && (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className={`font-display font-bold tracking-tight text-[#F8FAF9] truncate ${
                size === 'lg' ? 'text-lg sm:text-xl' : size === 'sm' ? 'text-sm' : 'text-base'
              }`}
            >
              Fabik Reformas
            </span>
          </div>
          {subtitle && (
            <p className="text-[11px] font-medium text-[#10B981] truncate">
              {subtitle}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
