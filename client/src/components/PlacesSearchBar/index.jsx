import { useEffect, useRef, useState } from 'react';
import { searchSingaporeLocations } from '../../utils/placesAutocomplete';

function PlacesSearchBar({
  value,
  onChange,
  onLocationSelected,
  placeholder = 'Search locations in Singapore',
  source = 'search',
  disabled = false,
  inputClassName = 'form-control pe-5',
  dropdownZIndex = 1060,
}) {
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isLocating, setIsLocating] = useState(false);
  const [isAutocompleteLoading, setIsAutocompleteLoading] = useState(false);
  const [results, setResults] = useState([]);

  const wrapperRef = useRef(null);
  const inputRef = useRef(null);

  const normalizedQuery = String(value || '').trim();
  const hasQuery = normalizedQuery.length > 0;

  const handleSelectResult = (result) => {
    if (!result) {
      return;
    }

    onChange(result.label);
    setResults([]);
    setIsInputFocused(false);

    onLocationSelected?.({
      lat: result.lat,
      lng: result.lng,
      label: result.label,
      name: result.name,
      address: result.address,
      source,
    });
  };

  const handleUseCurrentLocation = () => {
    if (!navigator.geolocation) {
      return;
    }

    setIsLocating(true);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextLocation = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          label: 'Your location',
          source,
        };

        onChange(nextLocation.label);
        setResults([]);
        setIsInputFocused(false);
        setIsLocating(false);
        onLocationSelected?.(nextLocation);
      },
      () => {
        setIsLocating(false);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 60000,
      },
    );
  };

  useEffect(() => {
    if (!isInputFocused) {
      setIsAutocompleteLoading(false);
      return undefined;
    }

    if (normalizedQuery.length < 2) {
      setResults([]);
      setIsAutocompleteLoading(false);
      return undefined;
    }

    let isCancelled = false;
    const timeoutId = window.setTimeout(async () => {
      setIsAutocompleteLoading(true);

      try {
        const suggestions = await searchSingaporeLocations(normalizedQuery, { limit: 5 });
        if (!isCancelled) {
          setResults(suggestions);
        }
      } catch {
        if (!isCancelled) {
          setResults([]);
        }
      } finally {
        if (!isCancelled) {
          setIsAutocompleteLoading(false);
        }
      }
    }, 300);

    return () => {
      isCancelled = true;
      window.clearTimeout(timeoutId);
    };
  }, [isInputFocused, normalizedQuery]);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (!wrapperRef.current || wrapperRef.current.contains(event.target)) {
        return;
      }

      setIsInputFocused(false);
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const handleInputKeyDown = async (event) => {
    if (event.key !== 'Enter') {
      return;
    }

    const submittedQuery = normalizedQuery;
    if (submittedQuery.length < 2) {
      return;
    }

    event.preventDefault();

    if (results.length > 0) {
      handleSelectResult(results[0]);
      return;
    }

    try {
      const suggestions = await searchSingaporeLocations(submittedQuery, { limit: 1 });
      if (suggestions.length > 0) {
        handleSelectResult(suggestions[0]);
      }
    } catch {
      // Silent fail: users can keep typing and retry.
    }
  };

  return (
    <div className="position-relative" ref={wrapperRef}>
      <input
        ref={inputRef}
        type="text"
        className={inputClassName}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={() => setIsInputFocused(true)}
        onKeyDown={handleInputKeyDown}
        placeholder={placeholder}
        autoComplete="off"
        disabled={disabled}
      />

      {!hasQuery && (
        <button
          type="button"
          className="btn btn-link text-secondary position-absolute top-50 end-0 translate-middle-y me-3 p-0"
          onClick={() => {
            setIsInputFocused(true);
            inputRef.current?.focus();
          }}
          disabled={disabled}
          aria-label="Search location"
        >
          <i className="bi bi-search fs-5"></i>
        </button>
      )}

      {hasQuery && isInputFocused && (
        <button
          type="button"
          className="btn btn-link text-secondary position-absolute top-50 end-0 translate-middle-y me-3 p-0"
          onClick={() => {
            onChange('');
            inputRef.current?.focus();
          }}
          disabled={disabled}
          aria-label="Clear search"
        >
          <i className="bi bi-x-lg fs-6"></i>
        </button>
      )}

      {isInputFocused && (
        <div className="position-absolute top-100 start-0 end-0 mt-1" style={{ zIndex: dropdownZIndex }}>
          <div className="list-group shadow-sm">
            <button
              type="button"
              className="list-group-item list-group-item-action text-start"
              onClick={handleUseCurrentLocation}
              disabled={disabled || isLocating}
            >
              <div className="fw-semibold">Your location</div>
              <div className="small text-muted">
                {isLocating ? 'Getting your current location...' : 'Use your current location'}
              </div>
            </button>

            {isAutocompleteLoading && normalizedQuery.length >= 2 && (
              <div className="list-group-item text-muted small">Searching locations...</div>
            )}

            {!isAutocompleteLoading && normalizedQuery.length >= 2 && results.map((result) => (
              <button
                key={result.id}
                type="button"
                className="list-group-item list-group-item-action text-start"
                onClick={() => handleSelectResult(result)}
              >
                <div className="fw-semibold">{result.name}</div>
                <div className="small text-muted">{result.address}</div>
              </button>
            ))}

            {!isAutocompleteLoading && normalizedQuery.length >= 2 && results.length === 0 && (
              <div className="list-group-item text-muted small">No matching location found in Singapore.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default PlacesSearchBar;
