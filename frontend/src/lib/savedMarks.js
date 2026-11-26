// "Saved" marks: money set aside for a bill/installment/expense before it's
// actually paid. Purely informational (see backend SavedMark) — mirrors the
// useDeductions/deductionsFor pattern.
import { useQuery } from '@tanstack/react-query'
import { getSavedMarks } from '@/api/savedMarks'

export function useSavedMarks(month, year) {
  const { data = [] } = useQuery({
    queryKey: ['saved-marks', month, year],
    queryFn: () => getSavedMarks(month, year).then(r => r.data),
  })
  return data
}

export const isSaved = (all, itemType, itemId, period = null) =>
  (all || []).some(m => m.item_type === itemType && m.item_id === itemId && (m.period ?? null) === (period ?? null))
