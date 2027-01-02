import { useCallback, useMemo } from 'react';
import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export interface VisitedCity {
    id: number;
    country_code: string;
    city_name: string;
    lat: number;
    lon: number;
    dot_col: number;
    dot_row: number;
    created_at: string;
}

/** In the query cache for the same reason as `visitedCountriesQuery`. */
export const visitedCitiesQuery = queryOptions({
    queryKey: ['travel', 'visited-cities'],
    queryFn: async () => {
        const { data, error } = await supabase.from('visited_cities')
            .select('*')
            .order('city_name', { ascending: true });
        if (error) {
            console.error('Error fetching visited cities:', error);
            throw error;
        }
        const rows: VisitedCity[] = data ?? [];
        return rows;
    },
});

const NO_CITIES: VisitedCity[] = [];

export function useVisitedCities() {
    const queryClient = useQueryClient();
    const { data: visitedCities = NO_CITIES, isLoading: loading, isSuccess, isFetchedAfterMount, isFetching, refetch } = useQuery(visitedCitiesQuery);

    const fetchCities = useCallback(
        () => queryClient.invalidateQueries({ queryKey: visitedCitiesQuery.queryKey }),
        [queryClient],
    );

    /** Group cities by country code — memoized */
    const citiesByCountry = useMemo(() => {
        const groups: Record<string, VisitedCity[]> = {};
        for (const city of visitedCities) {
            if (!groups[city.country_code]) groups[city.country_code] = [];
            groups[city.country_code].push(city);
        }
        return groups;
    }, [visitedCities]);

    const addCity = async (
        countryCode: string,
        cityName: string,
        lat: number,
        lon: number,
        dotCol: number,
        dotRow: number
    ) => {
        try {
            const { error } = await supabase.from('visited_cities')
                .insert({
                    country_code: countryCode,
                    city_name: cityName,
                    lat,
                    lon,
                    dot_col: dotCol,
                    dot_row: dotRow,
                });
            if (error) throw error;
            await fetchCities();
            return true;
        } catch (err) {
            console.error('Error adding visited city:', err);
            return false;
        }
    };

    const removeCity = async (id: number) => {
        try {
            const { error } = await supabase.from('visited_cities')
                .delete()
                .eq('id', id);
            if (error) throw error;
            await fetchCities();
            return true;
        } catch (err) {
            console.error('Error removing visited city:', err);
            return false;
        }
    };

    return {
        visitedCities,
        citiesByCountry,
        loading,
        /** Read since the page opened. Rows kept from before, or a failed read, cannot say a city is missing. */
        checked: isSuccess && isFetchedAfterMount && !isFetching,
        recheck: refetch,
        addCity,
        removeCity,
        fetchCities,
    };
}
