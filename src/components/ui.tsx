import { createContext, forwardRef, useCallback, useContext, useEffect, useId, useMemo, useRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import clsx from 'clsx'
import { AlertTriangle, CheckCircle2, ChevronLeft, ChevronRight, Info, Loader2, X } from 'lucide-react'
import type { Tone } from '@/lib/format'

export const cx = clsx

/* ------------------------------------------------------------------ Button */
type Variant = 'primary' | 'accent' | 'secondary' | 'ghost' | 'danger'
const variants: Record<Variant, string> = {
  primary: 'bg-navy text-white hover:bg-slate2 active:bg-midnight disabled:bg-cool disabled:text-midnight',
  accent: 'bg-honey text-midnight hover:bg-[#d98319] active:bg-[#c97812] disabled:bg-silver disabled:text-steel',
  secondary: 'bg-white text-navy border border-cool hover:border-navy hover:bg-paper active:bg-silver/50 disabled:text-steel disabled:bg-paper',
  ghost: 'text-navy hover:bg-silver/40 active:bg-silver/70 disabled:text-steel',
  danger: 'bg-bad text-white hover:bg-[#8a2323] active:bg-[#741c1c] disabled:bg-silver disabled:text-steel',
}
interface BtnProps extends ButtonHTMLAttributes<HTMLButtonElement> { variant?: Variant; size?: 'md' | 'sm'; loading?: boolean; icon?: ReactNode }
export const Button = forwardRef<HTMLButtonElement, BtnProps>(function Button({ variant = 'primary', size = 'md', loading, icon, className, children, disabled, type = 'button', ...rest }, ref) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined}
      className={cx('inline-flex items-center justify-center gap-2 rounded-ctl font-medium transition-colors select-none',
        size === 'md' ? 'min-h-[44px] px-4 text-[15px]' : 'min-h-[36px] px-3 text-sm', variants[variant], className)} {...rest}>
      {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
      {children}
    </button>
  )
})

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label}
      className={cx('inline-flex h-11 w-11 items-center justify-center rounded-ctl text-navy transition-colors hover:bg-silver/50 active:bg-silver disabled:text-steel', className)} {...rest}>
      {children}
    </button>
  )
}

/* ------------------------------------------------------------------ Form */
export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: string; error?: string | null; children: ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={className}>
      <label className="label" htmlFor={htmlFor}>{label}</label>
      {children}
      {hint && !error && <p className="mt-1 text-xs text-steel">{hint}</p>}
      {error && <p role="alert" className="mt-1 text-xs font-medium text-bad">{error}</p>}
    </div>
  )
}

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cx('input', className)} {...rest} />
})
export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx('input min-h-[88px]', className)} {...rest} />
})
export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...rest }, ref) {
  return <select ref={ref} className={cx('input pr-8', className)} {...rest}>{children}</select>
})

/** Input angka rupiah/jumlah dengan pemisah ribuan. Mengembalikan number (atau null jika kosong). */
export function NumberInput({ value, onChange, allowDecimal, allowNegative, ...rest }: { value: number | null | undefined; onChange: (v: number | null) => void; allowDecimal?: boolean; allowNegative?: boolean } & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'>) {
  const [text, setText] = useState(value == null ? '' : String(value).replace('.', ','))
  const last = useRef(value)
  useEffect(() => { if (value !== last.current) { last.current = value; setText(value == null ? '' : String(value).replace('.', ',')) } }, [value])
  return (
    <input {...rest} className={cx('input tabular-nums', rest.className)} inputMode={allowDecimal ? 'decimal' : 'numeric'} value={text}
      onChange={(e) => {
        const re = allowDecimal ? /[^0-9,\-]/g : /[^0-9\-]/g
        let t = e.target.value.replace(re, '')
        if (!allowNegative) t = t.replace(/-/g, '')
        else t = t.replace(/(?!^)-/g, '')
        setText(t)
        const n = t === '' || t === '-' ? null : Number(t.replace(',', '.'))
        last.current = n == null || Number.isNaN(n) ? null : n
        onChange(last.current)
      }} />
  )
}

export function Checkbox({ label, checked, onChange, hint, disabled }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string; disabled?: boolean }) {
  const id = useId()
  return (
    <div className="flex min-h-[44px] items-start gap-3 py-2">
      <input id={id} type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-navy" />
      <label htmlFor={id} className="text-[15px] leading-snug">{label}{hint && <span className="mt-0.5 block text-xs text-steel">{hint}</span>}</label>
    </div>
  )
}

/* ------------------------------------------------------------------ Display */
const tones: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', info: 'bg-[#E3EBF1] text-slate2', neutral: 'bg-silver/60 text-slate2',
}
export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx('inline-flex items-center rounded-md px-2 py-0.5 text-xs font-semibold leading-5', tones[tone])}>{children}</span>
}

export function Spinner({ label = 'Memuat' }: { label?: string }) {
  return <div role="status" className="flex items-center gap-2 text-sm text-steel"><Loader2 className="h-4 w-4 animate-spin" aria-hidden />{label}</div>
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cx('animate-pulse rounded-md bg-silver/60', className)} />
}

export function SkeletonRows({ rows = 5 }: { rows?: number }) {
  return <div role="status" aria-label="Memuat data" className="space-y-3 p-4">{Array.from({ length: rows }, (_, i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
}

export function EmptyState({ title, message, action, image }: { title: string; message?: string; action?: ReactNode; image?: string }) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      {image && <img src={image} alt="" width={96} height={96} className="mb-4 h-24 w-24 object-contain" />}
      <h3 className="text-base">{title}</h3>
      {message && <p className="mt-1 max-w-sm text-sm text-steel">{message}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center px-6 py-10 text-center">
      <AlertTriangle className="mb-3 h-8 w-8 text-bad" aria-hidden />
      <h3 className="text-base">Data tidak dapat dimuat</h3>
      <p className="mt-1 max-w-sm text-sm text-steel">{message ?? 'Periksa koneksi internet lalu coba lagi.'}</p>
      {onRetry && <Button variant="secondary" className="mt-4" onClick={onRetry}>Muat ulang</Button>}
    </div>
  )
}

export function Notice({ tone = 'info', title, children }: { tone?: Tone; title?: string; children: ReactNode }) {
  const Icon = tone === 'ok' ? CheckCircle2 : tone === 'bad' || tone === 'warn' ? AlertTriangle : Info
  return (
    <div role={tone === 'bad' ? 'alert' : 'status'} className={cx('flex gap-3 rounded-card p-3 text-sm', tones[tone])}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>{title && <p className="font-semibold">{title}</p>}<div className={title ? 'mt-0.5' : ''}>{children}</div></div>
    </div>
  )
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0"><h1 className="text-2xl">{title}</h1>{description && <p className="mt-1 max-w-2xl text-sm text-steel">{description}</p>}</div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Pagination({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  if (total <= pageSize) return null
  return (
    <nav aria-label="Halaman" className="flex items-center justify-between gap-3 border-t border-silver px-4 py-3 text-sm">
      <span className="text-steel">Halaman {page + 1} dari {pages} ({total} data)</span>
      <div className="flex gap-2">
        <IconButton label="Halaman sebelumnya" disabled={page === 0} onClick={() => onPage(page - 1)}><ChevronLeft className="h-5 w-5" /></IconButton>
        <IconButton label="Halaman berikutnya" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}><ChevronRight className="h-5 w-5" /></IconButton>
      </div>
    </nav>
  )
}

export function Tabs<T extends string>({ tabs, value, onChange, label }: { tabs: { id: T; label: string; count?: number }[]; value: T; onChange: (v: T) => void; label: string }) {
  return (
    <div role="tablist" aria-label={label} className="scroll-x mb-4 flex gap-1 border-b border-silver">
      {tabs.map((t) => (
        <button key={t.id} role="tab" aria-selected={value === t.id} type="button" onClick={() => onChange(t.id)}
          className={cx('-mb-px min-h-[44px] shrink-0 border-b-2 px-3 text-sm font-medium transition-colors',
            value === t.id ? 'border-honey text-midnight' : 'border-transparent text-steel hover:text-midnight')}>
          {t.label}{t.count != null && <span className="ml-1.5 rounded bg-silver/60 px-1.5 text-xs">{t.count}</span>}
        </button>
      ))}
    </div>
  )
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'bad' | 'ok' }) {
  return (
    <div className="card p-4">
      <p className="text-sm text-steel">{label}</p>
      <p className={cx('mt-1 text-2xl font-semibold tabular-nums tracking-tight', tone === 'bad' && 'text-bad', tone === 'ok' && 'text-ok')}>{value}</p>
      {sub && <p className="mt-1 text-xs text-steel">{sub}</p>}
    </div>
  )
}

/* ------------------------------------------------------------------ Overlay (dialog native: Escape + fokus terkunci) */
export function Overlay({ open, onClose, title, children, variant = 'modal', footer, wide }: { open: boolean; onClose: () => void; title: string; children: ReactNode; variant?: 'modal' | 'drawer'; footer?: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const returnTo = useRef<Element | null>(null)
  const titleId = useId()
  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { returnTo.current = document.activeElement; d.showModal() }
    if (!open && d.open) { d.close(); (returnTo.current as HTMLElement | null)?.focus?.() }
  }, [open])
  if (!open) return <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} />
  const drawer = variant === 'drawer'
  return (
    <dialog ref={ref} aria-labelledby={titleId} onClose={onClose} onCancel={(e) => { e.preventDefault(); onClose() }}
      onClick={(e) => { if (e.target === ref.current) onClose() }}
      className={cx('fixed inset-0 m-0 h-full w-full', drawer ? 'flex justify-end' : 'flex items-end justify-center sm:items-center')}>
      <div className={cx('flex max-h-full flex-col bg-white shadow-xl',
        drawer ? cx('slide-in h-full w-full', wide ? 'sm:max-w-2xl' : 'sm:max-w-lg') : cx('pop-in w-full rounded-t-2xl sm:rounded-card', wide ? 'sm:max-w-2xl' : 'sm:max-w-md'))}
        style={drawer ? undefined : { maxHeight: '92dvh' }}>
        <div className="flex items-center justify-between gap-3 border-b border-silver px-4 py-3">
          <h2 id={titleId} className="text-lg">{title}</h2>
          <IconButton label="Tutup" onClick={onClose}><X className="h-5 w-5" /></IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4 pb-8">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-silver bg-white px-4 py-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>{footer}</div>}
      </div>
    </dialog>
  )
}

export function ConfirmDialog({ open, title, message, confirmLabel, danger, loading, onConfirm, onClose, children }: { open: boolean; title: string; message: ReactNode; confirmLabel: string; danger?: boolean; loading?: boolean; onConfirm: () => void; onClose: () => void; children?: ReactNode }) {
  return (
    <Overlay open={open} onClose={onClose} title={title} footer={<>
      <Button variant="secondary" onClick={onClose}>Batal</Button>
      <Button variant={danger ? 'danger' : 'primary'} loading={loading} onClick={onConfirm}>{confirmLabel}</Button>
    </>}>
      <div className="text-[15px] text-slate2">{message}</div>
      {children}
    </Overlay>
  )
}

/* ------------------------------------------------------------------ Toast */
interface ToastItem { id: number; tone: 'ok' | 'bad' | 'info'; text: string }
const ToastCtx = createContext<{ push: (tone: ToastItem['tone'], text: string) => void } | null>(null)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((tone: ToastItem['tone'], text: string) => {
    const id = Date.now() + Math.random()
    setItems((c) => [...c.slice(-3), { id, tone, text }])
    setTimeout(() => setItems((c) => c.filter((t) => t.id !== id)), tone === 'bad' ? 7000 : 4000)
  }, [])
  const value = useMemo(() => ({ push }), [push])
  return (
    <ToastCtx.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-0 z-[100] flex flex-col items-center gap-2 p-4" style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}>
        {items.map((t) => (
          <div key={t.id} role={t.tone === 'bad' ? 'alert' : 'status'}
            className={cx('pop-in pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-card px-4 py-3 text-sm font-medium shadow-lg',
              t.tone === 'ok' ? 'bg-navy text-white' : t.tone === 'bad' ? 'bg-bad text-white' : 'bg-white text-midnight border border-silver')}>
            {t.tone === 'ok' ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : t.tone === 'bad' ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export function useToast() {
  const v = useContext(ToastCtx)
  if (!v) throw new Error('useToast harus di dalam ToastProvider')
  return v
}

/* ------------------------------------------------------------------ Tabel responsif */
export interface Column<T> { key: string; label: string; render: (row: T) => ReactNode; className?: string; primary?: boolean; hideOnMobile?: boolean; align?: 'right' }
export function DataTable<T extends { id?: string | number }>({ rows, columns, onRowClick, rowKey }: { rows: T[]; columns: Column<T>[]; onRowClick?: (row: T) => void; rowKey?: (row: T) => string }) {
  const key = (r: T, i: number) => (rowKey ? rowKey(r) : String(r.id ?? i))
  return (
    <>
      <div className="scroll-x hidden md:block">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-silver bg-paper/60 text-xs text-steel">
            <tr>{columns.map((c) => <th key={c.key} scope="col" className={cx('px-4 py-2.5 font-semibold', c.align === 'right' && 'text-right')}>{c.label}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-silver/70">
            {rows.map((r, i) => (
              <tr key={key(r, i)} className={cx(onRowClick && 'hover:bg-paper/50')}>
                {columns.map((c, ci) => (
                  <td key={c.key} className={cx('px-4 py-3 align-middle', c.align === 'right' && 'text-right tabular-nums', c.className)}>
                    {onRowClick && ci === 0
                      ? <button type="button" className="text-left font-medium text-navy underline-offset-2 hover:underline" onClick={() => onRowClick(r)}>{c.render(r)}</button>
                      : c.render(r)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="divide-y divide-silver/70 md:hidden">
        {rows.map((r, i) => {
          const primary = columns.find((c) => c.primary) ?? columns[0]
          const rest = columns.filter((c) => c !== primary && !c.hideOnMobile)
          const body = (
            <>
              <div className="font-medium text-midnight">{primary.render(r)}</div>
              <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {rest.map((c) => (<div key={c.key} className="contents"><dt className="text-steel">{c.label}</dt><dd className="min-w-0 text-right tabular-nums">{c.render(r)}</dd></div>))}
              </dl>
            </>
          )
          return (
            <li key={key(r, i)}>
              {onRowClick
                ? <button type="button" onClick={() => onRowClick(r)} className="block w-full px-4 py-3 text-left hover:bg-paper/50">{body}</button>
                : <div className="px-4 py-3">{body}</div>}
            </li>
          )
        })}
      </ul>
    </>
  )
}
