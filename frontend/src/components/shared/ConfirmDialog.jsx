import { Modal } from '@/components/shared/Modal'
import { Button } from '@/components/shared/Button'

// Confirm-before-delete step, shared by every page with a delete action.
// Usage: const [toDelete, setToDelete] = useState(null)
//   <ConfirmDialog open={toDelete != null} message={`Delete "${toDelete?.name}"?`}
//     onCancel={() => setToDelete(null)} onConfirm={() => { delMutation.mutate(toDelete.id); setToDelete(null) }} />
export function ConfirmDialog({ open, title = 'Delete this?', message, onConfirm, onCancel, confirmLabel = 'Delete' }) {
  return (
    <Modal open={open} onClose={onCancel} title={title}
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>Cancel</Button>
          <Button type="button" variant="destructive" onClick={onConfirm}>{confirmLabel}</Button>
        </div>
      }
    >
      <p className="text-sm text-muted-foreground">{message || "This can't be undone."}</p>
    </Modal>
  )
}
