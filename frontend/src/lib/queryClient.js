import { QueryClient } from '@tanstack/react-query'

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // Stale-while-revalidate with a generous window so tab switches feel instant
      // and alt-tabbing back to the app doesn't trigger a full refetch storm.
      staleTime: 2 * 60_000,
      gcTime: 24 * 60 * 60 * 1000,
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
})
