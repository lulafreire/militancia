import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Member, Session } from '@/core/types/domain'

interface AuthState {
  token: string | null
  member: Member | null
  isAuthenticated: boolean
  setSession: (session: Session) => void
  updateMember: (patch: Partial<Member>) => void
  clear: () => void
}

// Sessão persistida localmente (token + dados do militante).
export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      member: null,
      isAuthenticated: false,
      setSession: (session) =>
        set({ token: session.token, member: session.member, isAuthenticated: true }),
      updateMember: (patch) =>
        set((state) => ({
          member: state.member ? { ...state.member, ...patch } : state.member,
        })),
      clear: () => set({ token: null, member: null, isAuthenticated: false }),
    }),
    { name: 'militancia.auth' },
  ),
)
