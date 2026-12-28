import { useLayoutEffect, type RefObject } from 'react';
import gsap from 'gsap';

type UseModalGsapOptions = {
  active: boolean;
  backdropRef: RefObject<HTMLDivElement | null>;
  dialogRef: RefObject<HTMLElement | null>;
  dialogDuration?: number;
  backdropDuration?: number;
  animateItems?: boolean;
};

/**
 * Reusable GSAP modal entrance with StrictMode-safe cleanup,
 * prefers-reduced-motion guard, and temporary overflow lock to prevent scrollbar flash.
 */
export function useModalGsap({
  active,
  backdropRef,
  dialogRef,
  dialogDuration = 0.34,
  backdropDuration = 0.22,
  animateItems = true,
}: UseModalGsapOptions): void {
  useLayoutEffect(() => {
    if (!active) return undefined;
    const backdrop = backdropRef.current;
    const dialog = dialogRef.current;
    if (!backdrop || !dialog || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return undefined;
    }

    const scrollWrap = dialog.closest<HTMLElement>('.staff-participant-modal-scroll');
    const prevBackdropOverflow = backdrop.style.overflow;
    const prevDialogOverflow = dialog.style.overflow;
    const prevScrollOverflow = scrollWrap ? scrollWrap.style.overflow : '';

    backdrop.style.overflow = 'hidden';
    dialog.style.overflow = 'hidden';
    if (scrollWrap) scrollWrap.style.overflow = 'hidden';

    const restoreOverflow = () => {
      backdrop.style.overflow = prevBackdropOverflow;
      dialog.style.overflow = prevDialogOverflow;
      if (scrollWrap) scrollWrap.style.overflow = prevScrollOverflow;
    };

    const ctx = gsap.context(() => {
      gsap.set([backdrop, dialog], { animation: 'none' });
      const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, onComplete: restoreOverflow });
      tl.fromTo(
        backdrop,
        { opacity: 0 },
        { opacity: 1, duration: backdropDuration, ease: 'power2.out', clearProps: 'opacity' },
        0,
      );
      tl.fromTo(
        dialog,
        { opacity: 0, y: 14, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: dialogDuration, clearProps: 'transform,opacity' },
        0.04,
      );
      if (animateItems) {
        const items = Array.from(dialog.querySelectorAll<HTMLElement>('[data-gsap-modal-item]')).slice(0, 8);
        if (items.length > 0) {
          tl.fromTo(
            items,
            { opacity: 0, y: 6 },
            { opacity: 1, y: 0, duration: 0.24, stagger: 0.035, ease: 'power2.out', clearProps: 'transform,opacity' },
            0.12,
          );
        }
      }
    }, backdrop);

    return () => {
      restoreOverflow();
      ctx.revert();
    };
  }, [active, animateItems, backdropDuration, backdropRef, dialogDuration, dialogRef]);
}
