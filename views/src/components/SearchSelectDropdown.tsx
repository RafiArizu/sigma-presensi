import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import BlueScrollArea from './BlueScrollArea';
import styles from '../styles/components-reusable/SearchSelectDropdown.module.css';

export type SearchSelectOption<T extends string = string> = {
  value: T;
  label: string;
  description?: string;
  keywords?: string;
  disabled?: boolean;
};

export type SearchSelectDropdownProps<T extends string = string> = {
  id?: string;
  label?: string;
  required?: boolean;
  ariaLabel?: string;
  value: T | '';
  options: readonly SearchSelectOption<T>[];
  onChange: (value: T) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyText?: string;
  size?: 'sm' | 'md' | 'lg';
  disabled?: boolean;
  className?: string;
};

export default function SearchSelectDropdown<T extends string = string>({
  id,
  label,
  required = false,
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Pilih opsi...',
  searchPlaceholder,
  emptyText = 'Data tidak ditemukan',
  size = 'md',
  disabled = false,
  className = '',
}: SearchSelectDropdownProps<T>) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;

  const selectedOption = useMemo(
    () => options.find((option) => option.value === value) ?? null,
    [options, value],
  );
  const selectedLabel = selectedOption?.label ?? '';

  const [searchText, setSearchText] = useState(selectedLabel);
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setSearchText(selectedLabel);
  }, [selectedLabel]);

  useEffect(() => {
    if (!isOpen) return undefined;

    function handleOutsideMouseDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setSearchText(selectedLabel);
      }
    }

    document.addEventListener('mousedown', handleOutsideMouseDown);
    return () => document.removeEventListener('mousedown', handleOutsideMouseDown);
  }, [isOpen, selectedLabel]);

  const filteredOptions = useMemo(() => {
    const query = searchText.trim().toLowerCase();
    if (!query || (isOpen && selectedLabel && searchText === selectedLabel)) {
      return options;
    }
    return options.filter((option) => (
      `${option.label} ${option.description ?? ''} ${option.keywords ?? ''}`
        .toLowerCase()
        .includes(query)
    ));
  }, [isOpen, options, searchText, selectedLabel]);

  function chooseOption(option: SearchSelectOption<T>) {
    if (option.disabled) return;
    setIsOpen(false);
    setSearchText(option.label);
    onChange(option.value);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (disabled) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      setHighlightedIndex((current) => (
        filteredOptions.length ? (current + 1) % filteredOptions.length : 0
      ));
      return;
    }

    if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (!isOpen) setIsOpen(true);
      setHighlightedIndex((current) => (
        filteredOptions.length ? (current - 1 + filteredOptions.length) % filteredOptions.length : 0
      ));
      return;
    }

    if (event.key === 'Enter' && isOpen && filteredOptions[highlightedIndex]) {
      event.preventDefault();
      chooseOption(filteredOptions[highlightedIndex]);
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      setSearchText(selectedLabel);
    }
  }

  const sizeClass = size === 'sm' ? styles.sizeSm : size === 'lg' ? styles.sizeLg : styles.sizeMd;

  return (
    <div className={`${styles.field} ${className}`.trim()}>
      {label && (
        <label htmlFor={inputId} className={`staff-form-label-row ${styles.fieldLabel}`}>
          {label}
          {required && <span className="staff-required-mark" aria-hidden="true">*</span>}
        </label>
      )}

      <div className={styles.combobox} ref={containerRef}>
        <div
          className={`${styles.shell} ${sizeClass} ${isOpen ? styles.shellOpen : ''} ${disabled ? styles.shellDisabled : ''}`.trim()}
        >
          <svg
            className={styles.searchIcon}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>

          <input
            id={inputId}
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-controls={listboxId}
            aria-autocomplete="list"
            aria-label={ariaLabel ?? label ?? placeholder}
            disabled={disabled}
            value={searchText}
            placeholder={isOpen ? (searchPlaceholder ?? placeholder) : placeholder}
            className={styles.input}
            onFocus={() => {
              if (disabled) return;
              setIsOpen(true);
              setSearchText('');
              setHighlightedIndex(0);
            }}
            onChange={(event) => {
              setSearchText(event.target.value);
              setIsOpen(true);
              setHighlightedIndex(0);
            }}
            onKeyDown={handleKeyDown}
          />

          <button
            type="button"
            className={styles.toggleButton}
            aria-label={isOpen ? 'Tutup daftar pilihan' : 'Buka daftar pilihan'}
            disabled={disabled}
            onClick={() => {
              if (disabled) return;
              if (isOpen) {
                setIsOpen(false);
                setSearchText(selectedLabel);
              } else {
                setIsOpen(true);
                setSearchText('');
                setHighlightedIndex(0);
                inputRef.current?.focus();
              }
            }}
          >
            <svg
              className={`${styles.toggleGlyph} ${isOpen ? styles.toggleGlyphOpen : ''}`.trim()}
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>
        </div>

        {isOpen && (
          <BlueScrollArea className={styles.menu}>
            <ul
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel ?? label ?? 'Daftar pilihan'}
              className={styles.menuList}
            >
              {filteredOptions.length === 0 ? (
                <li className={styles.emptyText}>{emptyText}</li>
              ) : (
                filteredOptions.map((option, index) => {
                  const isSelected = option.value === value;
                  const isHighlighted = index === highlightedIndex;
                  return (
                    <li key={option.value} role="option" aria-selected={isSelected}>
                      <button
                        type="button"
                        disabled={option.disabled}
                        className={`${styles.option} ${isSelected ? styles.optionSelected : ''} ${isHighlighted ? styles.optionHighlighted : ''}`.trim()}
                        onMouseEnter={() => setHighlightedIndex(index)}
                        onMouseDown={(event) => {
                          event.preventDefault();
                          chooseOption(option);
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
                })
              )}
            </ul>
          </BlueScrollArea>
        )}
      </div>
    </div>
  );
}
