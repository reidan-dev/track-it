import { useEffect, useRef, useState } from 'react'
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Share2, Copy, Check, Eye, Bell } from 'lucide-react'
import {
  getSharedTracker, addSharedTrackerRow, updateSharedTrackerRow,
  deleteSharedTrackerRow, updateSharedTrackerEntry, getShareLink,
} from '@/api/sharedTracker'
import { getPeople } from '@/api/people'
import { Card, CardContent } from '@/components/shared/Card'
import { Button } from '@/components/shared/Button'
import { Input } from '@/components/shared/Input'
import { PageHeader } from '@/components/shared/PageHeader'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { SharedTrackerTable } from '@/components/shared/SharedTrackerTable'
import { SkeletonList } from '@/components/shared/Loading'
import { usePeriod } from '@/contexts/PeriodContext'
import { useOptimistic, tempId } from '@/lib/optimistic'

export default function SharedTracker() {
  const qc = useQueryClient()
  const { month: MONTH, year: YEAR } = usePeriod()
  const queryKey = ['shared-tracker', MONTH, YEAR]
  const [newLabel, setNewLabel] = useState('')
  const [shareLink, setShareLink] = useState(null)
  const [copied, setCopied] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [banner, setBanner] = useState(null)
  const [confirmDelete, setConfirmDelete] = useState(null)
  const prevRowsRef = useRef(null)
  const prevKeyRef = useRef(null)
  const lastLocalEditRef = useRef(0)

  const { data: rows = [], isLoading } = useQuery({
    queryKey,
    queryFn: () => getSharedTracker(MONTH, YEAR).then(r => r.data),
    placeholderData: keepPreviousData,
    refetchInterval: 15000,
  })
  const { data: people = [] } = useQuery({ queryKey: ['people'], queryFn: () => getPeople().then(r => r.data) })

  // Notice when a background poll brings in a change this tab didn't make itself.
  useEffect(() => {
    const key = `${MONTH}-${YEAR}`
    const prev = prevRowsRef.current
    const recentlyEditedLocally = Date.now() - lastLocalEditRef.current < 4000
    if (prevKeyRef.current === key && prev && !recentlyEditedLocally) {
      for (const row of rows) {
        const prevRow = prev.find(r => r.id === row.id)
        if (!prevRow) continue
        const a = prevRow.entry, b = row.entry
        if (a.amount !== b.amount || a.state !== b.state || a.notes !== b.notes || a.held_by !== b.held_by) {
          setBanner(`Viewer updated "${row.label}"`)
          break
        }
      }
    }
    prevKeyRef.current = key
    prevRowsRef.current = rows
  }, [rows, MONTH, YEAR])

  useEffect(() => {
    if (!banner) return
    const t = setTimeout(() => setBanner(null), 5000)
    return () => clearTimeout(t)
  }, [banner])

  const markLocal = () => { lastLocalEditRef.current = Date.now() }
  const also = [['dashboard'], ['dashboard-trends'], ['calendar'], ['bills'], ['expenses'], ['income'], ['installments']]

  const addMutation = useOptimistic(qc, queryKey, {
    mutationFn: (label) => addSharedTrackerRow(label),
    apply: (rows, label) => {
      markLocal()
      return [...rows, {
        id: tempId(), label, allowed_holders: [], holders: [],
        entry: { id: tempId(), amount: null, state: 'unpaid', notes: null, held_by: null },
      }]
    },
    onSuccess: () => setNewLabel(''),
  })
  const rowMutation = useOptimistic(qc, queryKey, {
    mutationFn: ({ id, data }) => updateSharedTrackerRow(id, data),
    apply: (rows, { id, data }) => {
      markLocal()
      return rows.map(r => (r.id === id ? { ...r, ...data } : r))
    },
    also,
  })
  const deleteMutation = useOptimistic(qc, queryKey, {
    mutationFn: (id) => deleteSharedTrackerRow(id),
    apply: (rows, id) => {
      markLocal()
      return rows.filter(r => r.id !== id)
    },
    also,
  })
  const entryMutation = useOptimistic(qc, queryKey, {
    mutationFn: ({ entryId, data }) => updateSharedTrackerEntry(entryId, data),
    apply: (rows, { entryId, data }) => {
      markLocal()
      return rows.map(r => (r.entry.id === entryId ? { ...r, entry: { ...r.entry, ...data } } : r))
    },
    also,
  })

  const handleAdd = (e) => {
    e.preventDefault()
    if (!newLabel.trim()) return
    addMutation.mutate(newLabel.trim())
  }

  const handleShare = async () => {
    try {
      const { data } = await getShareLink()
      setShareLink(`${window.location.origin}/shared/${data.token}`)
    } catch {
      setBanner('Could not generate share link. Please try again.')
    }
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareLink)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch {
      setBanner('Clipboard blocked — select and copy the link manually.')
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Shared Tracker"
        help="A list anyone with the link can view and update — amounts, Paid/Unpaid, and notes. Only you can add or remove rows here."
      >
        <Button variant="outline" size="sm" onClick={() => setShowPreview(v => !v)}>
          <Eye className="w-4 h-4 mr-1.5" />{showPreview ? 'Hide' : 'Preview'}
        </Button>
        <Button variant="outline" size="sm" onClick={handleShare}>
          <Share2 className="w-4 h-4 mr-1.5" />Share
        </Button>
      </PageHeader>

      {banner && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="py-2.5 flex items-center gap-2 text-sm">
            <Bell className="w-4 h-4 text-primary shrink-0" />
            {banner}
          </CardContent>
        </Card>
      )}

      {shareLink && (
        <Card>
          <CardContent className="py-3 flex items-center gap-2">
            <Input readOnly value={shareLink} className="flex-1 text-xs" onFocus={e => e.target.select()} />
            <Button size="icon" variant="outline" onClick={handleCopy} aria-label="Copy link">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </Button>
          </CardContent>
        </Card>
      )}

      {isLoading && <Card><CardContent className="py-2"><SkeletonList rows={3} /></CardContent></Card>}

      {showPreview && !isLoading && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-medium text-muted-foreground uppercase tracking-wide">What viewers see</p>
          <div className="pointer-events-none opacity-90">
            <SharedTrackerTable rows={rows} isEditor={false} onEntryChange={() => {}} />
          </div>
        </div>
      )}

      {!isLoading && (
        <SharedTrackerTable
          rows={rows}
          isEditor
          people={people}
          onRenameRow={(id, label) => { if (typeof id === 'number') rowMutation.mutate({ id, data: { label } }) }}
          onDeleteRow={(id) => {
            const target = rows.find(r => r.id === id)
            if (target && typeof id === 'number') setConfirmDelete(target)
          }}
          onAllowedHoldersChange={(id, allowed_holders) => { if (typeof id === 'number') rowMutation.mutate({ id, data: { allowed_holders } }) }}
          onRowChange={(id, data) => { if (typeof id === 'number') rowMutation.mutate({ id, data }) }}
          onEntryChange={(entryId, data) => { if (typeof entryId === 'number') entryMutation.mutate({ entryId, data }) }}
        />
      )}

      <form onSubmit={handleAdd} className="flex items-center gap-2">
        <Input value={newLabel} onChange={e => setNewLabel(e.target.value)} placeholder="New row label" className="flex-1" />
        <Button type="submit" disabled={addMutation.isPending}>
          <Plus className="w-4 h-4 mr-1.5" />Add
        </Button>
      </form>

      <ConfirmDialog
        open={confirmDelete != null}
        message={`Delete "${confirmDelete?.label}" from the Shared Tracker? Any linked records propagated from it will also be removed.`}
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => { deleteMutation.mutate(confirmDelete.id); setConfirmDelete(null) }}
      />
    </div>
  )
}
