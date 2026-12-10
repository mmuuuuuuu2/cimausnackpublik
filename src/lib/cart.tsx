import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export interface CartLine {
  variant_id: string
  product_id: string
  slug: string
  name: string
  variant_name: string
  image: string | null
  qty: number
}

interface CartState {
  lines: CartLine[]
  count: number
  add: (line: CartLine) => void
  setQty: (variantId: string, qty: number) => void
  remove: (variantId: string) => void
  replace: (oldVariantId: string, next: CartLine) => void
  clear: () => void
}

const KEY = 'cimau.cart.v1'
const Ctx = createContext<CartState | null>(null)

function read(): CartLine[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(raw) ? raw.filter((l) => l && typeof l.variant_id === 'string' && Number.isInteger(l.qty) && l.qty > 0) : []
  } catch { return [] }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [lines, setLines] = useState<CartLine[]>(read)

  useEffect(() => {
    try { localStorage.setItem(KEY, JSON.stringify(lines)) } catch { /* penyimpanan penuh atau diblokir */ }
  }, [lines])

  const add = useCallback((line: CartLine) => setLines((cur) => {
    const i = cur.findIndex((l) => l.variant_id === line.variant_id)
    if (i < 0) return [...cur, line]
    const next = [...cur]
    next[i] = { ...next[i], qty: Math.min(next[i].qty + line.qty, 9999) }
    return next
  }), [])
  const setQty = useCallback((id: string, qty: number) => setLines((cur) => cur.map((l) => l.variant_id === id ? { ...l, qty: Math.max(1, Math.min(qty, 9999)) } : l)), [])
  const remove = useCallback((id: string) => setLines((cur) => cur.filter((l) => l.variant_id !== id)), [])
  const replace = useCallback((oldId: string, next: CartLine) => setLines((cur) => {
    const without = cur.filter((l) => l.variant_id !== oldId)
    const i = without.findIndex((l) => l.variant_id === next.variant_id)
    if (i >= 0) { without[i] = { ...without[i], qty: without[i].qty + next.qty }; return without }
    const pos = cur.findIndex((l) => l.variant_id === oldId)
    without.splice(Math.max(pos, 0), 0, next)
    return without
  }), [])
  const clear = useCallback(() => setLines([]), [])

  const value = useMemo(() => ({ lines, count: lines.reduce((s, l) => s + l.qty, 0), add, setQty, remove, replace, clear }), [lines, add, setQty, remove, replace, clear])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useCart() {
  const v = useContext(Ctx)
  if (!v) throw new Error('useCart harus di dalam CartProvider')
  return v
}

/** Pesanan yang dibuat dari perangkat ini, agar pelanggan mudah membuka lagi halaman pelacakan. */
export interface SavedOrder { order_no: string; token: string; at: string }
const OKEY = 'cimau.orders.v1'
export function readSavedOrders(): SavedOrder[] {
  try { const r = JSON.parse(localStorage.getItem(OKEY) ?? '[]'); return Array.isArray(r) ? r : [] } catch { return [] }
}
export function saveOrder(o: SavedOrder) {
  try { localStorage.setItem(OKEY, JSON.stringify([o, ...readSavedOrders().filter((x) => x.token !== o.token)].slice(0, 20))) } catch { /* abaikan */ }
}
