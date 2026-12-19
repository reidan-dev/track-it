import { Suspense, lazy } from 'react'
import { LoadingState } from '@/components/shared/Loading'

const LazyPickerImpl = lazy(async () => {
  const [{ default: Picker }, { default: data }] = await Promise.all([
    import('@emoji-mart/react'),
    import('@emoji-mart/data'),
  ])
  return {
    default: function EmojiMartWrapper(props) {
      return <Picker data={data} {...props} />
    },
  }
})

/**
 * Dynamically imports @emoji-mart/react + @emoji-mart/data (~450 KB) ONLY when
 * the user actually opens an emoji picker, keeping Settings/People lightweight.
 */
export function LazyEmojiPicker(props) {
  return (
    <Suspense fallback={<div className="w-[280px] rounded-xl border border-border bg-card p-4 shadow-lg"><LoadingState text="Loading emojis…" /></div>}>
      <LazyPickerImpl {...props} />
    </Suspense>
  )
}
