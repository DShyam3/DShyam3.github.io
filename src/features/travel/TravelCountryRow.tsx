import { ChevronRight, X } from '@/components/ui/icons';
import type { useVisitedCountries } from '@/features/travel/useVisitedCountries';
import type { useVisitedCities } from '@/features/travel/useVisitedCities';

interface TravelCountryRowProps {
    country: ReturnType<typeof useVisitedCountries>['visitedCountries'][number];
    selectedCountry: { code: string } | null;
    hovered: { code: string } | null;
    citiesByCountry: ReturnType<typeof useVisitedCities>['citiesByCountry'];
    isAdmin: boolean;
    handleCountryClick: (code: string) => void;
    confirmRemoveCountry: (code: string, name: string) => void;
}

export function TravelCountryRow({ country, selectedCountry, hovered, citiesByCountry, isAdmin, handleCountryClick, confirmRemoveCountry }: TravelCountryRowProps) {
    const flag = country.flag_url || `https://flagcdn.com/w80/${country.country_code.toLowerCase()}.png`;
    const isHighlighted = (selectedCountry?.code || hovered?.code) === country.country_code;
    const cityCount = citiesByCountry[country.country_code]?.length ?? 0;
    return (
        <li className={`travel-country-row${isHighlighted ? ' travel-country-row--active' : ''}`}>
            <button
                type="button"
                className="travel-country-link"
                data-country={country.country_code}
                aria-label={`Explore ${country.country_name}, ${cityCount} ${cityCount === 1 ? 'city' : 'cities'}`}
                onClick={() => handleCountryClick(country.country_code)}
            >
            <span className="travel-flag">
                <img src={flag} alt={`${country.country_name} flag`} width={28} height={19} className="travel-flag-img"
                    onError={event => {
                        const fallback = `https://flagcdn.com/w80/${country.country_code.toLowerCase()}.png`;
                        if (event.currentTarget.src === fallback) event.currentTarget.hidden = true;
                        else event.currentTarget.src = fallback;
                    }}
                />
            </span>
            <span className="travel-country-name">{country.country_name}</span>
            {cityCount > 0 && (
                <span className="travel-city-col">
                    <span className="travel-city-count">{cityCount}</span>
                    <span>{cityCount === 1 ? 'city' : 'cities'}</span>
                </span>
            )}
            <ChevronRight size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
            {isAdmin && (
                <button
                    className="travel-remove-btn"
                    onClick={(e) => { e.stopPropagation(); confirmRemoveCountry(country.country_code, country.country_name); }}
                    aria-label={`Remove ${country.country_name}`}
                    title={`Remove ${country.country_name}`}
                >
                    <X className="w-3 h-3" />
                </button>
            )}
        </li>
    );
}
