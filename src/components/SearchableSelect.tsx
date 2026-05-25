import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search, X, Check } from 'lucide-react';
import '../styles/searchable-select.css';

export interface SelectOption {
  value: string;
  label: string;
  description?: string;
}

interface SearchableSelectProps {
  options: SelectOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  searchPlaceholder?: string;
  disabled?: boolean;
  allowClear?: boolean;
  emptyMessage?: string;
  className?: string;
  size?: 'sm' | 'md';
}

const SearchableSelect: React.FC<SearchableSelectProps> = ({
  options,
  value,
  onChange,
  placeholder = 'Select...',
  searchPlaceholder = 'Search...',
  disabled = false,
  allowClear = false,
  emptyMessage = 'No matches found',
  className = '',
  size = 'md',
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  // -1 means nothing highlighted yet (avoids visual fusion with the "Please select" header)
  const [highlighted, setHighlighted] = useState(-1);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selected = options.find((o) => o.value === value) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        (o.description ?? '').toLowerCase().includes(q)
    );
  }, [options, query]);

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (
        wrapperRef.current &&
        !wrapperRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  // Focus the search field when opening
  useEffect(() => {
    if (open) {
      setHighlighted(-1);
      setTimeout(() => inputRef.current?.focus(), 10);
    } else {
      setQuery('');
    }
  }, [open]);

  // Keep highlighted item in view
  useEffect(() => {
    if (!open || !listRef.current) return;
    const items = listRef.current.querySelectorAll<HTMLElement>('li[role="option"]');
    const target = items[highlighted];
    if (target) {
      target.scrollIntoView({ block: 'nearest' });
    }
  }, [highlighted, open]);

  const commit = (v: string) => {
    onChange(v);
    setOpen(false);
    setQuery('');
  };

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setQuery('');
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlighted((h) => Math.min(filtered.length - 1, h + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlighted((h) => Math.max(0, h - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (highlighted >= 0 && filtered[highlighted]) commit(filtered[highlighted].value);
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange('');
    setQuery('');
  };

  return (
    <div
      ref={wrapperRef}
      className={`searchable-select ${size === 'sm' ? 'ss-sm' : ''} ${
        open ? 'ss-open' : ''
      } ${disabled ? 'ss-disabled' : ''} ${className}`}
    >
      <button
        type="button"
        className="ss-trigger"
        onClick={() => !disabled && setOpen((o) => !o)}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <span className={`ss-value ${selected ? '' : 'ss-placeholder'}`}>
          {selected ? selected.label : placeholder}
        </span>
        <span className="ss-actions">
          {allowClear && selected && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              className="ss-clear"
              onClick={handleClear}
              aria-label="Clear"
            >
              <X size={14} />
            </span>
          )}
          <ChevronDown size={16} className="ss-chevron" />
        </span>
      </button>

      {open && (
        <div className="ss-popover" role="listbox">
          <div className="ss-search">
            <Search size={16} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setHighlighted(0);
              }}
              onKeyDown={handleKey}
              placeholder={searchPlaceholder}
            />
          </div>

          {filtered.length === 0 ? (
            <div className="ss-empty">{emptyMessage}</div>
          ) : (
            <>
              {!value && <div className="ss-please-select">Please select:</div>}
              <ul ref={listRef} className="ss-list">
                {filtered.map((opt, idx) => {
                  const isSelected = opt.value === value;
                  const isHighlighted = idx === highlighted;
                  return (
                    <li
                      key={opt.value}
                      role="option"
                      aria-selected={isSelected}
                      className={`ss-item ${isSelected ? 'is-selected' : ''} ${
                        isHighlighted ? 'is-highlighted' : ''
                      }`}
                      onMouseEnter={() => setHighlighted(idx)}
                      onClick={() => commit(opt.value)}
                    >
                      <span className="ss-item-text">
                        <span className="ss-item-label">{opt.label}</span>
                        {opt.description && (
                          <span className="ss-item-desc">{opt.description}</span>
                        )}
                      </span>
                      {isSelected && (
                        <Check size={16} className="ss-item-check" />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default SearchableSelect;
