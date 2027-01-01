import React, { useState, useMemo, useRef, useEffect } from 'react';
import { MapPin, ArrowLeft, Search, Plus, X, ChevronRight, BookOpen } from '@/components/ui/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useDeleteConfirm } from '@/hooks/useDeleteConfirm';
import { cityIdentity, type CityIdentity } from './journal-types';
import { placeKey } from './place-search';
import type { VisitedCity } from './useVisitedCities';

export interface City {
  id: string;
  city_name: string;
  country_code: string;
  dot_col: number;
  dot_row: number;
  lat: number;
  lon: number;
}

interface CountryCityPanelProps {
  onEntryGuide?: () => void;
  countryCode: string;
  countryName: string;
  flagUrl: string;
  capitals?: string[];
  continent?: string;
  sovereign: boolean;
  flights: { label: string; value: string }[];
  loading: boolean;
  cities: City[];
  visitedCities: VisitedCity[];
  isAdmin?: boolean;
  onAddCity: (city: City) => Promise<void>;
  onRemoveCity: (id: string) => Promise<void>;
  onBack: () => void;
  onSelectCity: (city: City | VisitedCity) => void;
  journalCities: CityIdentity[];
  onSelectJournalCity: (city: CityIdentity) => void;
  countryVisited: boolean;
  onMarkCountryVisited: () => void;
  countryError: string;
}

export const CountryCityPanel: React.FC<CountryCityPanelProps> = ({
  countryCode, onEntryGuide,
  countryName,
  flagUrl, capitals, continent, sovereign, flights, loading,
  cities,
  visitedCities,
  isAdmin,
  onAddCity,
  onRemoveCity,
  onBack, onSelectCity, journalCities, onSelectJournalCity, countryVisited, onMarkCountryVisited, countryError,
}) => {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => { headingRef.current?.focus(); }, [countryCode]);
  const [searchQuery, setSearchQuery] = useState('');
  const { askDelete, deleteDialog } = useDeleteConfirm();
  const query = placeKey(searchQuery);
  const status = !sovereign ? 'Territory' : countryCode === 'VA' || countryCode === 'PS' ? 'UN observer' : 'UN member';
  const savedKeys = useMemo(() => new Set(visitedCities.map(city => cityIdentity(city).city_key)), [visitedCities]);
  const savedNames = useMemo(() => new Set(visitedCities.map(city => city.city_name)), [visitedCities]);
  const journalOnly = journalCities.filter(city => !savedKeys.has(city.city_key));
  const filteredCities = useMemo(() => {
    if (!query) return [];
    const matches: City[] = [];
    for (const city of cities) {
      if (placeKey(city.city_name).includes(query)) matches.push(city);
      if (matches.length === 10) break;
    }
    return matches;
  }, [query, cities]);

  return (
    <>
      <header className="city-panel-header">
        <button type="button" aria-label="Back to visited countries" onClick={onBack} className="city-panel-back">
          <ArrowLeft size={17} aria-hidden="true" />
        </button>
        <img src={flagUrl} alt="" width={28} height={19} className="travel-flag" />
        <div className="min-w-0">
          <h3 ref={headingRef} tabIndex={-1} className="city-panel-country-name">{countryName}</h3>
          <p className="text-xs text-muted-foreground">{countryCode}{continent && ` · ${continent}`}</p>
        </div>
      </header>

      <dl className="travel-country-facts">
        {!!capitals?.length && <div><dt>{capitals.length > 1 ? 'Capitals' : 'Capital'}</dt><dd>{capitals.join(', ')}</dd></div>}
        {continent && <div><dt>Status</dt><dd>{status}</dd></div>}
        <div><dt>Travel history</dt><dd>{countryVisited ? 'Visited' : 'Not visited'}</dd></div>
      </dl>
      {onEntryGuide && <Button className="mx-3 min-h-11" variant="outline" onClick={onEntryGuide}>Entry requirements</Button>}
      {countryError && <p role="alert" className="p-3 text-xs text-destructive">{countryError}</p>}
      {isAdmin && !countryVisited && <Button size="sm" variant="outline" className="m-3 max-w-[calc(100%-1.5rem)] whitespace-normal h-auto min-h-11" onClick={onMarkCountryVisited}>Mark country visited publicly</Button>}
      {isAdmin && (
        <div className="travel-search">
          <Search size={16} aria-hidden="true" />
          <Input aria-label="Search cities" type="search" placeholder="Find a city to add" autoComplete="off"
            value={searchQuery} onChange={e => setSearchQuery(e.target.value)} />
        </div>
      )}

      {query ? (
        <div className="travel-matches">
          {!filteredCities.length && <p role="status">{loading ? 'Loading cities…' : 'No matching cities.'}</p>}
          {filteredCities.map(city => (
            <div key={city.id} className="city-list-row">
              <button type="button" className="city-list-name" onClick={() => {
                onSelectCity(city);
                setSearchQuery('');
              }}>
                <span>{city.city_name}<small>Open journal</small></span>
              </button>
              {!savedNames.has(city.city_name) &&
                <Button size="icon" variant="ghost" aria-label={`Mark ${city.city_name} visited publicly`} onClick={() => { void onAddCity(city); }}>
                  <Plus size={16} aria-hidden="true" />
                </Button>}
            </div>
          ))}
        </div>
      ) : (
        <>
          <h4 className="city-panel-label">Visited cities <span>{visitedCities.length}</span></h4>
          {visitedCities.length === 0 && <p className="travel-sidebar-empty">No city visits recorded here yet.</p>}
          <ul>
            {visitedCities.map(city => (
              <li key={city.id} className="city-list-row">
                <button type="button" onClick={() => onSelectCity(city)} className="city-list-name">
                  <MapPin size={15} aria-hidden="true" />
                  <span>{city.city_name}</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </button>
                {isAdmin && (
                  <button type="button" onClick={() => askDelete({
                    name: city.city_name, title: `Remove ${city.city_name}`, confirmLabel: 'Remove',
                    onConfirm: () => onRemoveCity(String(city.id)),
                  })} aria-label={`Remove ${city.city_name}`} className="travel-remove-btn">
                    <X size={14} aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
          {journalOnly.length > 0 && <>
            <h4 className="city-panel-label">Other journals <span>{journalOnly.length}</span></h4>
            {journalOnly.map(city => (
              <button type="button" key={city.city_key} className="city-list-name" onClick={() => onSelectJournalCity(city)}>
                <BookOpen size={15} aria-hidden="true" /><span>{city.city_name}</span><ChevronRight size={14} aria-hidden="true" />
              </button>
            ))}
          </>}
        </>
      )}
      {!query && flights.length > 0 && (
        <dl className="travel-country-facts">
          {flights.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
        </dl>
      )}
      {deleteDialog}
    </>
  );
};
