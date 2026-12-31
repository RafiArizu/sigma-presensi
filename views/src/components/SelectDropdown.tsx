import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import gsap from 'gsap';
import BlueScrollArea from './BlueScrollArea';
import styles from '../styles/components-reusable/SelectDropdown.module.css';

export type SelectDropdownOption<T extends string = string> = {
  value: T;
  label: string;
  description?: string;
  disabled?: boolean;
};

export type SelectDropdownProps<T extends string = string> = {
  id?: string;
  label?: string;
  required?: boolean;
  ariaLabel?: string;
  value: T;
  options: readonly SelectDropdownOption<T>[];
  onChange: (value: T) => void;
  size?: 'sm' | 'md' | 'lg';
  placement?: 'down' | 'up';
  disabled?: boolean;
  className?: string;
};

export default function SelectDropdown<T extends string = string>({
  id,
  label,
  required = false,
  ariaLabel,
  value,
  options,
  onChange,
  size = 'md',
  placement = 'down',
  disabled = false,
  className = '',
}: SelectDropdownProps<T>) {
  const generatedId = useId();
  const controlId = id ?? generatedId;
  const listboxId = `${controlId}-listbox`;

  const selectedIndex = useMemo(
    () => Math.max(0, options.findIndex((option) => option.value === value)),
    [options, value],
  );
  const selectedOption = options[selectedIndex] ?? options[0];

  const [isOpen, setIsOpen] = useState(false);
  const [menuMounted, setMenuMounted] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(selectedIndex);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const chevronRef = useRef<SVGSVGElement | null>(null);
  const menuHostRef = useRef<HTMLDivElement | null>(null);
  const menuTlRef = useRef<gsap.core.Timeline | null>(null);

  useEffect(() => {
    setHighlightedIndex(selectedIndex);
  }, [selectedIndex]);

  useEffect(() => {
    if (isOpen) {
      setMenuMounted(true);
    }
  }, [isOpen]);

  useLayoutEffect(() => {
    const chevronEl = chevronRef.current;
    if (!chevronEl) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      gsap.set(chevronEl, { rotate: isOpen ? 180 : 0 });
      return;
    }
    gsap.to(chevronEl, {
      rotate: isOpen ? 180 : 0,
      duration: 0.24,
      ease: 'power3.out',
      overwrite: 'auto',
    });
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!menuMounted) return undefined;
    const menuEl = menuHostRef.current;
    if (!menuEl) return undefined;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    menuTlRef.current?.kill();

    if (reduced) {
      if (!isOpen) setMenuMounted(false);
      return undefined;
    }

    const scrollWrapEl = menuEl.querySelector<HTMLElement>('.sigma-blue-scroll');
    const prevScrollOverflow = scrollWrapEl ? scrollWrapEl.style.overflow : '';
    if (scrollWrapEl) scrollWrapEl.style.overflow = 'hidden';

    const restoreOverflow = () => {
      if (scrollWrapEl) scrollWrapEl.style.overflow = prevScrollOverflow;
    };

    const optionItems = Array.from(menuEl.querySelectorAll<HTMLElement>('[data-gsap-option]')).slice(0, 8);
    const tl = gsap.timeline({
      onComplete: () => {
        restoreOverflow();
        if (!isOpen) {
          setMenuMounted(false);
        }
      },
    });

    const isUp = placement === 'up';
    const origin = isUp ? 'bottom left' : 'top left';
    const openYOffset = isUp ? 8 : -8;
    const itemYOffset = isUp ? 4 : -4;
    const closeYOffset = isUp ? 6 : -6;

    if (isOpen) {
      gsap.set(menuEl, { transformOrigin: origin });
      tl.fromTo(
        menuEl,
        { opacity: 0, y: openYOffset, scale: 0.96 },
        { opacity: 1, y: 0, scale: 1, duration: 0.26, ease: 'power3.out', clearProps: 'transform,opacity' },
        0,
      );
      if (optionItems.length > 0) {
        tl.fromTo(
          optionItems,
          { opacity: 0, y: itemYOffset },
          { opacity: 1, y: 0, duration: 0.2, stagger: 0.03, ease: 'power2.out', clearProps: 'transform,opacity' },
          0.04,
        );
      }
    } else {
      gsap.set(menuEl, { transformOrigin: origin });
      tl.to(menuEl, {
        opacity: 0,
        y: closeYOffset,
        scale: 0.97,
        duration: 0.15,
        ease: 'power2.in',
      });
    }

    menuTlRef.current = tl;
    return () => {
      restoreOverflow();
      tl.kill();
    };
  }, [isOpen, menuMounted, placement]);

  useEffect(() => {
    if (!isOpen) return undefined;

    function handleOutsideMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [isOpen]);

  function findNextEnabledIndex(startIndex: number, step: 1 | -1): number {
    if (!options.length) return 0;
    for (let offset = 1; offset <= options.length; offset += 1) {
      const candidate = (startIndex + offset * step + options.length) % options.length;
      if (!options[candidate]?.disabled) return candidate;
    }
    return startIndex;
  }

  function selectOption(option: SelectDropdownOption<T>) {
    if (option.disabled) return;
    setIsOpen(false);
    onChange(option.value);
    triggerRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (disabled || !options.length) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(selectedIndex);
        return;
      }
      setHighlightedIndex((current) => findNextEnabledIndex(current, 1));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) {
        setIsOpen(true);
        setHighlightedIndex(selectedIndex);
        return;
      }
      setHighlightedIndex((current) => findNextEnabledIndex(current, -1));
      return;
    }

    if (event.key === 'Enter' || event.key === ' ') {
      if (isOpen && options[highlightedIndex]) {
        event.preventDefault();
        selectOption(options[highlightedIndex]);
      }
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      triggerRef.current?.focus();
    }
  }

  const sizeClass = size === 'sm' ? styles.sizeSm : size === 'lg' ? styles.sizeLg : styles.sizeMd;

  return (
    <div className={`${styles.field} ${className}`.trim()}>
      {label && (
        <label htmlFor={controlId} className={`staff-form-label-row ${styles.fieldLabel}`}>
          {label}
          {required && <span className="staff-required-mark" aria-hidden="true">*</span>}
        </label>
      )}

      <div className={styles.wrapper} ref={containerRef}>
        <button
          id={controlId}
          ref={triggerRef}
          type="button"
          role="combobox"
          aria-expanded={isOpen}
          aria-haspopup="listbox"
          aria-controls={listboxId}
          aria-label={ariaLabel ?? label}
          disabled={disabled}
          className={`${styles.trigger} ${sizeClass} ${isOpen ? styles.triggerOpen : ''}`.trim()}
          onClick={() => {
            if (disabled) return;
            const triggerEl = triggerRef.current;
            if (triggerEl && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              gsap.killTweensOf(triggerEl, 'scale');
              gsap.fromTo(
                triggerEl,
                { scale: 0.985 },
                { scale: 1, duration: 0.22, ease: 'power2.out', clearProps: 'transform' },
              );
            }
            setIsOpen((current) => {
              if (!current) setHighlightedIndex(selectedIndex);
              return !current;
            });
          }}
          onKeyDown={handleKeyDown}
        >
          <span className={styles.triggerText}>{selectedOption?.label ?? ''}</span>
          <span className={styles.chevronWrap} aria-hidden="true">
            <svg
              ref={chevronRef}
              className={styles.chevronGlyph}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </span>
        </button>

        {menuMounted && (
          <div ref={menuHostRef} className={`${styles.menuHost} ${placement === 'up' ? styles.menuHostUp : ''}`.trim()}>
            <BlueScrollArea className={styles.menu}>
              <ul
                id={listboxId}
                role="listbox"
                aria-label={ariaLabel ?? label ?? 'Pilihan status'}
                className={styles.menuList}
              >
                {options.map((option, index) => {
                  const isSelected = option.value === value;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <li key={option.value} role="option" aria-selected={isSelected} data-gsap-option>
                      <button
                        type="button"
                        disabled={option.disabled}
                        className={`${styles.option} ${isSelected ? styles.optionSelected : ''} ${isHighlighted ? styles.optionHighlighted : ''}`.trim()}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          selectOption(option);
                        }}
                      >
                        <span className={styles.optionText}>
                          <span className={styles.optionLabel}>{option.label}</span>
                          {option.description && (
                            <small className={styles.optionDescription}>{option.description}</small>
                          )}
                        </span>
                        {isSelected && <span className={styles.checkMark} aria-hidden="true">✓</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </BlueScrollArea>
          </div>
        )}
      </div>
    </div>
  );
}
