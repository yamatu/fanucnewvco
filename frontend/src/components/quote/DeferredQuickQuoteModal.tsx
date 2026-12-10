"use client";

import dynamic from 'next/dynamic';
import { useQuoteModalStore } from '@/store/quote-modal.store';

const QuickQuoteModal = dynamic(() => import('./QuickQuoteModal'), { ssr: false });

export default function DeferredQuickQuoteModal() {
  const isOpen = useQuoteModalStore((state) => state.isOpen);
  if (!isOpen) return null;
  return <QuickQuoteModal />;
}
