"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { getDictionary } from "@/i18n";
import { formatMonthYear } from "@/lib/format";
import { photoPlaceText } from "@/lib/photo-location";
import type { Photo } from "@/lib/types";
import { ChevronDown } from "./icons";
import { PhotoCard } from "./photo-card";

const UNKNOWN = "__unknown__";
const DICT = getDictionary("en");

type FilterKey = "location" | "camera" | "lens" | "tag";
type Filters = Record<FilterKey, string[]>;
type FilterOption = { value: string; label: string; count: number };

const FILTER_KEYS: FilterKey[] = ["location", "camera", "lens", "tag"];
const EMPTY_FILTERS: Filters = { location: [], camera: [], lens: [], tag: [] };

function monthOf(photo: Photo): string {
  return photo.date.slice(0, 7);
}

function monthDomId(key: string): string {
  return `photos-${key}`;
}

function aggregate(values: string[]): Array<{ value: string; count: number }> {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, "en"));
}

function cardSizes(groupSize: number, index: number): string {
  if (groupSize === 1) return "(min-width: 900px) 62vw, 100vw";
  if (index === 0) return "(min-width: 900px) 58vw, 100vw";
  if (index === 1) return "(min-width: 900px) 34vw, 100vw";
  return "(min-width: 900px) 46vw, 100vw";
}

export function PhotoExplorer({ photos }: { photos: Photo[] }) {
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [openFilter, setOpenFilter] = useState<FilterKey | null>(null);
  const [activeMonth, setActiveMonth] = useState<string | null>(null);
  const [railProgress, setRailProgress] = useState(0);
  const groupsRef = useRef<HTMLDivElement | null>(null);
  const filtersRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Partial<Record<FilterKey, HTMLButtonElement | null>>>({});

  const chronological = useMemo(
    () => [...photos].sort((a, b) => b.date.localeCompare(a.date) || a.order - b.order),
    [photos],
  );

  const locationOptions = useMemo(
    () =>
      aggregate(photos.map((photo) => photoPlaceText(photo) ?? UNKNOWN)).map((option) => ({
        ...option,
        label: option.value === UNKNOWN ? DICT.photos.locationFallback : option.value,
      })),
    [photos],
  );

  const cameraOptions = useMemo(
    () =>
      aggregate(photos.map((photo) => photo.camera ?? UNKNOWN)).map((option) => ({
        ...option,
        label: option.value === UNKNOWN ? DICT.photos.cameraFallback : option.value,
      })),
    [photos],
  );

  const lensOptions = useMemo(
    () =>
      aggregate(photos.map((photo) => photo.lens ?? UNKNOWN)).map((option) => ({
        ...option,
        label: option.value === UNKNOWN ? DICT.photos.lensFallback : option.value,
      })),
    [photos],
  );

  const tagOptions = useMemo(
    () =>
      aggregate(photos.flatMap((photo) => photo.tags)).map((option) => ({
        ...option,
        label: DICT.tags[option.value] ?? option.value,
      })),
    [photos],
  );

  const filtered = useMemo(
    () =>
      chronological.filter((photo) => {
        if (filters.location.length > 0 && !filters.location.includes(photoPlaceText(photo) ?? UNKNOWN)) return false;
        if (filters.camera.length > 0 && !filters.camera.includes(photo.camera ?? UNKNOWN)) return false;
        if (filters.lens.length > 0 && !filters.lens.includes(photo.lens ?? UNKNOWN)) return false;
        if (filters.tag.length > 0 && !photo.tags.some((tag) => filters.tag.includes(tag))) return false;
        return true;
      }),
    [chronological, filters],
  );

  const groups = useMemo(() => {
    const byMonth = new Map<string, Photo[]>();
    for (const photo of filtered) {
      const key = monthOf(photo);
      const bucket = byMonth.get(key);
      if (bucket) bucket.push(photo);
      else byMonth.set(key, [photo]);
    }
    return [...byMonth.entries()].map(([key, items]) => ({
      key,
      label: formatMonthYear(`${key}-01`, "en"),
      photos: items,
    }));
  }, [filtered]);

  const hasFilters = FILTER_KEYS.some((key) => filters[key].length > 0);
  const filterLabels: Record<FilterKey, string> = {
    location: DICT.photos.location,
    camera: DICT.photos.camera,
    lens: DICT.photos.lens,
    tag: DICT.photos.tag,
  };
  const optionsByKey: Record<FilterKey, FilterOption[]> = {
    location: locationOptions,
    camera: cameraOptions,
    lens: lensOptions,
    tag: tagOptions,
  };

  // Close the shared filter panel on Escape or a click outside the filter bar.
  useEffect(() => {
    if (!openFilter) return;
    const onPointerDown = (event: PointerEvent) => {
      if (filtersRef.current && !filtersRef.current.contains(event.target as Node)) setOpenFilter(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      const current = openFilter;
      setOpenFilter(null);
      triggerRefs.current[current]?.focus();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [openFilter]);

  // If the current month disappears after filtering, fall back to the first one.
  useEffect(() => {
    if (groups.length === 0) {
      setActiveMonth(null);
      return;
    }
    setActiveMonth((current) => (current && groups.some((group) => group.key === current) ? current : groups[0].key));
  }, [groups]);

  // Scroll-spy for the rail: the active month and the cursor on the meter both
  // follow the reader's position through the monthly groups.
  useEffect(() => {
    if (groups.length === 0) return;
    let frame = 0;

    const compute = () => {
      const threshold = window.matchMedia("(min-width: 761px)").matches ? 112 : 28;
      let current = groups[0].key;
      for (const group of groups) {
        const element = document.getElementById(monthDomId(group.key));
        if (element && element.getBoundingClientRect().top <= threshold) current = group.key;
      }
      setActiveMonth(current);

      const container = groupsRef.current;
      if (!container) {
        setRailProgress(0);
        return;
      }
      const rect = container.getBoundingClientRect();
      const denominator = Math.max(rect.height, 1);
      const progress = (threshold + window.innerHeight * 0.35 - rect.top) / denominator;
      setRailProgress(Math.min(1, Math.max(0, progress)));
    };

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        compute();
      });
    };

    compute();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [groups]);

  function clearHash() {
    if (window.location.hash.startsWith("#photos-")) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }

  function toggleFilter(key: FilterKey, value: string) {
    setFilters((current) => {
      const selected = new Set(current[key]);
      if (selected.has(value)) selected.delete(value);
      else selected.add(value);
      return { ...current, [key]: [...selected] };
    });
    clearHash();
  }

  function clearFilters() {
    setFilters({ location: [], camera: [], lens: [], tag: [] });
    clearHash();
    setOpenFilter(null);
  }

  function jumpToMonth(key: string) {
    const element = document.getElementById(monthDomId(key));
    if (!element) return;
    setActiveMonth(key);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    element.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
    window.history.replaceState(null, "", `#${monthDomId(key)}`);
  }

  return (
    <div className="photo-explorer">
      <div className="explorer-main">
        <div className="explorer-toolbar">
          <div className="explorer-filters" role="group" aria-label={DICT.photos.filters} ref={filtersRef}>
            {FILTER_KEYS.map((key) => {
              const selected = filters[key].length;
              const isOpen = openFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  className={`filter-trigger${isOpen ? " is-open" : ""}${selected > 0 ? " has-selection" : ""}`}
                  aria-expanded={isOpen}
                  aria-controls="photo-filter-panel"
                  data-filter-trigger={key}
                  ref={(node) => {
                    triggerRefs.current[key] = node;
                  }}
                  onClick={() => setOpenFilter(isOpen ? null : key)}
                >
                  <span className="filter-trigger-label">{filterLabels[key]}</span>
                  {selected > 0 ? (
                    <span className="filter-badge">
                      <span aria-hidden="true">{selected}</span>
                      <span className="sr-only"> selected</span>
                    </span>
                  ) : null}
                  <ChevronDown className="filter-chevron" />
                </button>
              );
            })}
            <button type="button" className="filter-clear" onClick={clearFilters} disabled={!hasFilters}>
              {DICT.photos.clear}
            </button>
            {openFilter ? (
              <div className="filter-panel" id="photo-filter-panel" role="group" aria-labelledby={`photo-filter-title-${openFilter}`}>
                <div className="filter-panel-head">
                  <p className="filter-panel-title" id={`photo-filter-title-${openFilter}`}>
                    {filterLabels[openFilter]}
                  </p>
                  <p className="filter-panel-hint">{DICT.photos.filterHint}</p>
                </div>
                <div className="filter-options">
                  {optionsByKey[openFilter].map((option) => (
                    <label className="filter-option" key={option.value}>
                      <input
                        type="checkbox"
                        value={option.value}
                        data-filter-option={openFilter}
                        checked={filters[openFilter].includes(option.value)}
                        onChange={() => toggleFilter(openFilter, option.value)}
                      />
                      <span className="filter-option-label">{option.label}</span>
                      <span className="filter-option-count" aria-hidden="true">
                        {option.count}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <p className="explorer-summary" aria-live="polite">
            {DICT.photos.summary(filtered.length, photos.length, groups.length)}
          </p>
        </div>

        {groups.length === 0 ? (
          <div className="explorer-empty" role="status">
            <p className="explorer-empty-title">{DICT.photos.empty}</p>
            <p>{DICT.photos.emptyHint}</p>
            <button type="button" className="button button--primary button--small" onClick={clearFilters}>
              {DICT.photos.clear}
            </button>
          </div>
        ) : (
          <div className="timeline-groups" ref={groupsRef}>
            {groups.map((group, groupIndex) => (
              <section
                key={group.key}
                id={monthDomId(group.key)}
                data-month-group={group.key}
                className="timeline-group"
                aria-labelledby={`heading-${monthDomId(group.key)}`}
              >
                <header className="timeline-group-head">
                  <h2 id={`heading-${monthDomId(group.key)}`}>{group.label}</h2>
                  <span>{DICT.photos.photoCount(group.photos.length)}</span>
                </header>
                <div className={`photo-grid${group.photos.length === 1 ? " photo-grid--single" : ""}`}>
                  {group.photos.map((photo, index) => (
                    <PhotoCard
                      key={photo.slug}
                      photo={photo}
                      locale="en"
                      headingLevel={3}
                      priority={groupIndex === 0 && index === 0}
                      sizes={cardSizes(group.photos.length, index)}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>
        )}
      </div>

      {groups.length > 0 ? (
        <aside className="photo-rail" aria-label={DICT.photos.timeline}>
          <p className="rail-title">{DICT.photos.timeline}</p>
          <div className="rail-body">
            <div className="rail-meter" aria-hidden="true">
              <span className="rail-line" />
              <span className="rail-fill" style={{ height: `${railProgress * 100}%` }} />
              <span className="rail-cursor" style={{ top: `${railProgress * 100}%` }} />
            </div>
            <nav className="rail-months" aria-label={DICT.photos.jumpToMonth}>
              {groups.map((group) => {
                const active = activeMonth === group.key;
                return (
                  <a
                    key={group.key}
                    href={`#${monthDomId(group.key)}`}
                    className={`rail-month${active ? " is-active" : ""}`}
                    aria-current={active ? "true" : undefined}
                    data-timeline-jump={group.key}
                    onClick={(event) => {
                      event.preventDefault();
                      jumpToMonth(group.key);
                    }}
                  >
                    <span className="rail-month-label">{group.label}</span>
                    <span className="rail-month-count">
                      <span aria-hidden="true">{group.photos.length}</span>
                      <span className="sr-only">{DICT.photos.photoCount(group.photos.length)}</span>
                    </span>
                  </a>
                );
              })}
            </nav>
          </div>
        </aside>
      ) : null}
    </div>
  );
}
