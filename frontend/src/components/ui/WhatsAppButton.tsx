'use client';

import { useState } from 'react';

interface WhatsAppButtonProps {
  phoneNumber?: string;
  message?: string;
  position?: 'bottom-right' | 'bottom-left';
}

export default function WhatsAppButton({
  phoneNumber = '8613348028050',
  message = 'Hello, I am interested in your FANUC parts!',
  position = 'bottom-right'
}: WhatsAppButtonProps) {
  const [isHovered, setIsHovered] = useState(false);

  const handleClick = () => {
    const encodedMessage = encodeURIComponent(message);
    const whatsappUrl = `https://web.whatsapp.com/send?phone=${phoneNumber}&text=${encodedMessage}`;

    // 在移动设备上使用 wa.me，在桌面上使用 web.whatsapp.com
    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const finalUrl = isMobile
      ? `https://wa.me/${phoneNumber}?text=${encodedMessage}`
      : whatsappUrl;

    window.open(finalUrl, '_blank');
  };

  // bottom-right: stacked above the floating cart button (positions live in design-system.css).
  const positionClasses = position === 'bottom-right' ? 'fab-whatsapp' : 'left-4 bottom-4 sm:left-6 sm:bottom-6';

  return (
    <div className={`fixed ${positionClasses} z-50`}>
      <button
        onClick={handleClick}
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        className="fab-whatsapp-btn group relative flex items-center justify-center rounded-full bg-[#25D366] shadow-[0_14px_30px_-12px_rgba(37,211,102,0.9)] ring-2 ring-white transition-all duration-300 hover:scale-110 hover:bg-[#20BA5A] active:scale-95"
        aria-label="Chat on WhatsApp"
      >
        <svg
          className="relative z-10 h-[55%] w-[55%] text-white"
          fill="currentColor"
          viewBox="0 0 24 24"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/>
        </svg>

        {/* Short attention pulse (3 times), not an endless blink */}
        <span className="fab-whatsapp-pulse absolute inset-0 rounded-full bg-[#25D366]" aria-hidden="true"></span>
      </button>

      {/* Hover tooltip (desktop) */}
      {isHovered && (
        <div className="fab-tip absolute right-full top-1/2 mr-3 -translate-y-1/2 whitespace-nowrap rounded-lg bg-gray-900 px-3 py-2 text-xs font-semibold text-white shadow-lg">
          Chat with us on WhatsApp
        </div>
      )}
    </div>
  );
}
