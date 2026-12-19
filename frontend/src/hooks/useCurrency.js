import { useSyncExternalStore } from 'react'
import { getGlobalCurrency, subscribeCurrency } from '@/lib/utils'

export function useCurrency() {
  return useSyncExternalStore(subscribeCurrency, getGlobalCurrency, getGlobalCurrency)
}
