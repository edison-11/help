import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";

export default function SearchableSelect({
  label,
  options,
  value,
  onChange,
  placeholder = "Choose an option",
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const selectRef = useRef(null);
  const selectedOption = options.find((option) => option.id === value);
  const visibleOptions = useMemo(() => {
    const query = search.trim().toLowerCase();
    return options.filter((option) => option.name.toLowerCase().includes(query));
  }, [options, search]);

  useEffect(() => {
    if (!open) return undefined;
    function closeOnOutsideClick(event) {
      if (!selectRef.current?.contains(event.target)) {
        setOpen(false);
        setSearch("");
      }
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setOpen(false);
        setSearch("");
      }
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function chooseOption(option) {
    onChange(option.id);
    setOpen(false);
    setSearch("");
  }

  return (
    <div className="searchable-select" ref={selectRef}>
      <span className="setting-label">{label}</span>
      <button
        aria-label={`${label}: ${selectedOption?.name || placeholder}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        className="searchable-select-trigger"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        <span>{selectedOption?.name || placeholder}</span>
        <Icon name="down" size={14} />
      </button>
      {open && <div className="searchable-select-menu">
        <label className="multi-select-search">
          <Icon name="search" size={15} />
          <span className="sr-only">Search {label.toLowerCase()}</span>
          <input
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${label.toLowerCase()}...`}
            value={search}
          />
        </label>
        <div className="searchable-select-options" role="listbox" aria-label={label}>
          {visibleOptions.length ? visibleOptions.map((option) => (
            <button
              aria-selected={option.id === value}
              className="searchable-select-option"
              key={option.id}
              onClick={() => chooseOption(option)}
              role="option"
              type="button"
            >
              {option.name}
            </button>
          )) : <p className="multi-select-empty">No matches found.</p>}
        </div>
      </div>}
    </div>
  );
}
