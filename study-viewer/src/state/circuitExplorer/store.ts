import { createContext, useContext, useMemo } from 'react'

import type { DerivedData, ExplorerState } from './state'
import type { ExplorerAction } from './actions'

export type ExplorerDispatch = React.Dispatch<ExplorerAction>

export const StateContext = createContext<ExplorerState | null>(null)
export const DispatchContext = createContext<ExplorerDispatch | null>(null)
export const DerivedContext = createContext<DerivedData | null>(null)

/** Full explorer state. Prefer the granular selector hook for fewer re-renders. */
export function useExplorerState(): ExplorerState {
  const ctx = useContext(StateContext)
  if (ctx === null) throw new Error('useExplorerState must be used within an ExplorerProvider')
  return ctx
}

export function useExplorerDispatch(): ExplorerDispatch {
  const ctx = useContext(DispatchContext)
  if (ctx === null) throw new Error('useExplorerDispatch must be used within an ExplorerProvider')
  return ctx
}

/** Select a derived slice of state with a custom selector. */
export function useExplorerSelector<T>(selector: (state: ExplorerState) => T): T {
  return selector(useExplorerState())
}

/** Convenience hook returning both state and dispatch, memoized as a tuple. */
export function useExplorer(): [ExplorerState, ExplorerDispatch] {
  const state = useExplorerState()
  const dispatch = useExplorerDispatch()
  return useMemo(() => [state, dispatch], [state, dispatch])
}

/** Derived/transformed data shared across the workspace, computed once per provider. */
export function useDerived(): DerivedData {
  const ctx = useContext(DerivedContext)
  if (ctx === null) throw new Error('useDerived must be used within an ExplorerProvider')
  return ctx
}
