import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";

export default function MultiSelectDropdown({
  label,
  options,
  selectedIds,
  onChange,
  placeholder,
  emptyMessage = options.length ? "No matches found." : "No options available.",
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const dropdownRef = useRef(null);
  const selectedOptions = options.filter((option) => selectedIds.includes(option.id));
  const visibleOptions = useMemo(() => {
    const normalize = (value) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const query = normalize(search.trim());
    return options.filter((option) => normalize(option.searchText || option.name).includes(query));
  }, [options, search]);

  useEffect(() => {
    if (!open) return undefined;
    function closeOnOutsideClick(event) {
      if (!dropdownRef.current?.contains(event.target)) setOpen(false);
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  function toggleOption(id) {
    if (options.find((option) => option.id === id)?.disabled) return;
    onChange(selectedIds.includes(id)
      ? selectedIds.filter((selectedId) => selectedId !== id)
      : [...selectedIds, id]);
  }

  function toggleAll() {
    const visibleIds = visibleOptions.filter((option) => !option.disabled).map((option) => option.id);
    if (!visibleIds.length) return;
    const allVisibleSelected = visibleIds.every((id) => selectedIds.includes(id));
    onChange(allVisibleSelected
      ? selectedIds.filter((id) => !visibleIds.includes(id))
      : [...new Set([...selectedIds, ...visibleIds])]);
    setOpen(false);
  }

  return (
    <div className="multi-select" ref={dropdownRef}>
      <span className="setting-label">{label}</span>
      <div className="multi-select-control">
        {selectedOptions.map((option) => (
          <span className="multi-select-chip" key={option.id}>
            {option.name}
            <button
              aria-label={`Remove ${option.name}`}
              onClick={() => toggleOption(option.id)}
              type="button"
            >
              ×
            </button>
          </span>
        ))}
        <button
          aria-expanded={open}
          className="multi-select-trigger"
          onClick={() => setOpen((value) => !value)}
          type="button"
        >
          {selectedOptions.length ? "Add selection" : placeholder}
          <Icon name="grid" size={14} />
        </button>
      </div>
      {open && <div className="multi-select-menu">
        <label className="multi-select-search">
          <Icon name="search" size={15} />
          <span className="sr-only">Search {label.toLowerCase()}</span>
          <input
            autoFocus
            onChange={(event) => setSearch(event.target.value)}
            placeholder={`Search ${label.toLowerCase()} by name or ID...`}
            value={search}
          />
        </label>
        <button className="multi-select-all" onClick={toggleAll} type="button">
          Select / clear all shown
        </button>
        <div className="multi-select-options">
          {visibleOptions.length ? visibleOptions.map((option) => (
            <label className="multi-select-option" key={option.id}>
              <input
                checked={selectedIds.includes(option.id)}
                disabled={option.disabled}
                onChange={() => toggleOption(option.id)}
                type="checkbox"
              />
              <span>{option.name}{option.disabled ? " (no active students)" : ""}</span>
            </label>
          )) : <p className="multi-select-empty">{emptyMessage}</p>}
        </div>
      </div>}
    </div>
  );
}
