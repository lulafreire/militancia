import { create } from 'zustand'
import type { MapFilters, MapPrecision, MemberRole } from '@/core/types/domain'

interface MapFiltersState extends MapFilters {
  toggleCity: (city: string) => void
  toggleRole: (role: MemberRole) => void
  setPrecision: (precision: MapPrecision | 'all') => void
  setQuery: (query: string) => void
  reset: () => void
}

const initialFilters: MapFilters = {
  cities: [],
  roles: [],
  precision: 'all',
  query: '',
}

// Filtros do mapa (não persistidos: são por sessão).
export const useMapFiltersStore = create<MapFiltersState>((set) => ({
  ...initialFilters,
  toggleCity: (city) =>
    set((state) => ({
      cities: state.cities.includes(city)
        ? state.cities.filter((item) => item !== city)
        : [...state.cities, city],
    })),
  toggleRole: (role) =>
    set((state) => ({
      roles: state.roles.includes(role)
        ? state.roles.filter((item) => item !== role)
        : [...state.roles, role],
    })),
  setPrecision: (precision) => set({ precision }),
  setQuery: (query) => set({ query }),
  reset: () => set(initialFilters),
}))
