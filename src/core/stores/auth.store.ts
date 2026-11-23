import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Member, Session } from '@/core/types/domain'

interface AuthState {
  token: string | null
  member: Member | null
  isAuthenticated: boolean
  // Sinaliza que a sessão terminou por 401 (expirada/inválida).
  sessionExpired: boolean
  // Revalidação da sessão em andamento (GET /auth/me).
  isValidating: boolean
  setSession: (session: Session) => void
  updateMember: (patch: Partial<Member>) => void
  clear: () => void
  expire: () => void
  setValidating: (value: boolean) => void
}

// Sessão persistida localmente (token + dados do militante).
// `sessionExpired` e `isValidating` não são persistidos: valem só para a aba atual.
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      member: null,
      isAuthenticated: false,
      sessionExpired: false,
      isValidating: false,
      setSession: (session) =>
        set({
          token: session.token,
          member: session.member,
          isAuthenticated: true,
          sessionExpired: false,
        }),
      updateMember: (patch) =>
        set((state) => ({
          member: state.member ? { ...state.member, ...patch } : state.member,
        })),
      clear: () =>
        set({ token: null, member: null, isAuthenticated: false, sessionExpired: false }),
      expire: () =>
        set({ token: null, member: null, isAuthenticated: false, sessionExpired: true }),
      setValidating: (value) => set({ isValidating: value }),
    }),
    {
      name: 'militancia.auth',
      partialize: (state) => ({
        token: state.token,
        member: state.member,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
)
