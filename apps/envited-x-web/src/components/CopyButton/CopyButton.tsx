import { useEffect, useRef, useState } from 'react'

import { CheckIcon, CopyIcon } from '../icons'

interface CopyButtonProps {
  value: string
  label?: string
}

export const CopyButton = ({ value, label = 'Copy' }: CopyButtonProps) => {
  const [copied, setCopied] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={label}
      aria-label={label}
      className="inline-flex shrink-0 items-center rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
    >
      {copied ? <CheckIcon className="text-green-600" /> : <CopyIcon />}
    </button>
  )
}
