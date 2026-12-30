import React from 'react';

interface CrestProps {
  size?: number;
  logoData?: string;
  className?: string;
}

export const SchoolCrest: React.FC<CrestProps> = ({ size = 48, logoData, className = '' }) => {
  if (logoData && logoData.startsWith('data:image/')) {
    return (
      <img
        src={logoData}
        alt="Shri Guru Teg Bahadur Platinum School Emblem"
        width={size}
        height={size}
        className={`object-contain rounded-lg ${className}`}
        referrerPolicy="no-referrer"
      />
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Shri Guru Teg Bahadur Platinum School Crest"
    >
      <circle cx="50" cy="50" r="47" fill="#0B1F3A" stroke="#E5B94C" strokeWidth="3.5" />
      <circle cx="50" cy="50" r="41" stroke="#E5B94C" strokeWidth="1" strokeDasharray="3 2" />
      {/* Laurel Wreath Accents */}
      <path d="M22 65 C15 52 17 36 27 25" stroke="#E5B94C" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      <path d="M78 65 C85 52 83 36 73 25" stroke="#E5B94C" strokeWidth="2.2" strokeLinecap="round" fill="none" />
      {/* Shield */}
      <path
        d="M30 28 H70 V52 C70 66 50 76 50 76 C50 76 30 66 30 52 Z"
        fill="#132D52"
        stroke="#E5B94C"
        strokeWidth="2.4"
      />
      {/* Open Book */}
      <path
        d="M36 44 C41 42 46 43 50 47 C54 43 59 42 64 44 V59 C59 57 54 58 50 62 C46 58 41 57 36 59 Z"
        fill="#FFFDF5"
        stroke="#E5B94C"
        strokeWidth="1.5"
      />
      <line x1="50" y1="47" x2="50" y2="62" stroke="#0B1F3A" strokeWidth="1.5" />
      {/* Torch of Knowledge */}
      <path
        d="M50 20 C53.5 24.5 55.5 29 53 33 C51.8 35 48.2 35 47 33 C44.5 29 46.5 24.5 50 20 Z"
        fill="#F6C851"
      />
      <rect x="48.5" y="34" width="3" height="6" rx="1" fill="#E5B94C" />
      {/* Scroll Banner */}
      <path d="M19 78 H81 L76 87 H24 Z" fill="#E5B94C" />
      <text
        x="50"
        y="84.8"
        textAnchor="middle"
        fill="#0B1F3A"
        fontSize="6.8"
        fontWeight="800"
        fontFamily="Plus Jakarta Sans, sans-serif"
        letterSpacing="0.7"
      >
        SGTB PLATINUM
      </text>
    </svg>
  );
};

export const SchoolCampusVisual: React.FC<{ buildingImageData?: string; className?: string }> = ({
  buildingImageData,
  className = '',
}) => {
  if (buildingImageData && buildingImageData.startsWith('data:image/')) {
    return (
      <img
        src={buildingImageData}
        alt="Shri Guru Teg Bahadur Platinum School Campus"
        className={`object-cover rounded ${className}`}
        referrerPolicy="no-referrer"
      />
    );
  }

  // Crisp sunlit architectural campus illustration matching the header institutional banner
  return (
    <svg
      viewBox="0 0 320 92"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Shri Guru Teg Bahadur Platinum School Campus Building"
    >
      <defs>
        <linearGradient id="campusSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="65%" stopColor="#BAE6FD" />
          <stop offset="100%" stopColor="#E0F2FE" />
        </linearGradient>
        <linearGradient id="campusFadeLeft" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#0B1F3A" stopOpacity="1" />
          <stop offset="28%" stopColor="#0B1F3A" stopOpacity="0" />
          <stop offset="85%" stopColor="#0B1F3A" stopOpacity="0" />
          <stop offset="100%" stopColor="#0B1F3A" stopOpacity="1" />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width="320" height="92" fill="url(#campusSky)" />
      {/* Distant Foliage */}
      <circle cx="38" cy="64" r="18" fill="#15803D" />
      <circle cx="58" cy="68" r="15" fill="#16A34A" />
      <circle cx="272" cy="62" r="18" fill="#15803D" />
      <circle cx="294" cy="66" r="16" fill="#16A34A" />
      {/* Flagpole & Indian Tricolour */}
      <line x1="160" y1="5" x2="160" y2="26" stroke="#334155" strokeWidth="1.6" />
      <rect x="160" y="6" width="16" height="3.2" fill="#FF9933" />
      <rect x="160" y="9.2" width="16" height="3.2" fill="#FFFFFF" />
      <rect x="160" y="12.4" width="16" height="3.2" fill="#138808" />
      {/* Left & Right Wings */}
      <rect x="44" y="38" width="232" height="36" fill="#FDE68A" stroke="#1E3A5F" strokeWidth="1.2" />
      <rect x="44" y="54" width="232" height="3" fill="#B45309" opacity="0.35" />
      {/* Central Clock/Entrance Portico */}
      <rect x="108" y="25" width="104" height="49" fill="#FEF3C7" stroke="#0B1F3A" strokeWidth="1.5" />
      <polygon points="103,25 160,12 217,25" fill="#1E3A5F" />
      {/* School Name Signboard */}
      <rect x="122" y="27" width="76" height="10" rx="1.5" fill="#0B1F3A" />
      <text
        x="160"
        y="34"
        textAnchor="middle"
        fill="#FACC15"
        fontSize="5.4"
        fontWeight="700"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        SGTB PLATINUM SCHOOL
      </text>
      {/* Windows */}
      {[56, 74, 92, 218, 236, 254].map((x) => (
        <g key={x}>
          <rect x={x} y="43" width="10" height="9" rx="1" fill="#1E3A5F" opacity="0.8" />
          <rect x={x} y="59" width="10" height="9" rx="1" fill="#1E3A5F" opacity="0.8" />
        </g>
      ))}
      {[120, 138, 172, 190].map((x) => (
        <g key={x}>
          <rect x={x} y="41" width="10" height="10" rx="1" fill="#1E3A5F" opacity="0.85" />
          <rect x={x} y="57" width="10" height="11" rx="1" fill="#1E3A5F" opacity="0.85" />
        </g>
      ))}
      {/* Main Entrance */}
      <rect x="150" y="54" width="20" height="20" rx="1" fill="#0B1F3A" />
      <rect x="153" y="57" width="14" height="17" fill="#334155" />
      {/* Manicured Lawn */}
      <rect x="0" y="74" width="320" height="18" fill="#16A34A" />
      <rect x="0" y="74" width="320" height="3" fill="#E5B94C" />
      {/* Seamless Edge Blending into Navy Header */}
      <rect x="0" y="0" width="320" height="92" fill="url(#campusFadeLeft)" />
    </svg>
  );
};
