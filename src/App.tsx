import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { isConfigured } from '@/lib/supabase'
import { SetupScreen } from '@/components/layout/SetupScreen'
import { CustomerLayout } from '@/components/layout/CustomerLayout'
import { AdminLayout } from '@/components/layout/AdminLayout'
import { Spinner } from '@/components/ui'

const Login = lazy(() => import('@/pages/admin/Login'))
const NotFound = lazy(() => import('@/pages/shop/NotFound'))
const Catalog = lazy(() => import('@/pages/shop/Catalog'))
const ProductDetail = lazy(() => import('@/pages/shop/ProductDetail'))
const Cart = lazy(() => import('@/pages/shop/Cart'))
const Checkout = lazy(() => import('@/pages/shop/Checkout'))
const Tracking = lazy(() => import('@/pages/shop/Tracking'))
const FindOrder = lazy(() => import('@/pages/shop/FindOrder'))
const Policies = lazy(() => import('@/pages/shop/Policies'))
const Contact = lazy(() => import('@/pages/shop/Contact'))

const adminPages = {
  dashboard: lazy(() => import('@/pages/admin/Dashboard')),
  produk: lazy(() => import('@/pages/admin/Products')),
  kategori: lazy(() => import('@/pages/admin/Categories')),
  pesanan: lazy(() => import('@/pages/admin/Orders')),
  transaksi: lazy(() => import('@/pages/admin/Transactions')),
  stok: lazy(() => import('@/pages/admin/Stock')),
  produksi: lazy(() => import('@/pages/admin/Production')),
  supplier: lazy(() => import('@/pages/admin/Suppliers')),
  pembelian: lazy(() => import('@/pages/admin/Purchases')),
  customer: lazy(() => import('@/pages/admin/Customers')),
  pengiriman: lazy(() => import('@/pages/admin/Shipping')),
  komplain: lazy(() => import('@/pages/admin/Complaints')),
  keuangan: lazy(() => import('@/pages/admin/Finance')),
  laporan: lazy(() => import('@/pages/admin/Reports')),
  konten: lazy(() => import('@/pages/admin/Content')),
  pengaturan: lazy(() => import('@/pages/admin/Settings')),
}

export function App() {
  if (!isConfigured) return <SetupScreen />
  return (
    <Suspense fallback={<div className="grid min-h-[60dvh] place-items-center"><Spinner label="Memuat halaman" /></div>}>
      <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<Navigate to="dashboard" replace />} />
          {Object.entries(adminPages).map(([key, Page]) => <Route key={key} path={key} element={<Page />} />)}
          <Route path="*" element={<NotFound admin />} />
        </Route>
        <Route element={<CustomerLayout />}>
          <Route path="/katalog" element={<Catalog />} />
          <Route path="/produk/:slug" element={<ProductDetail />} />
          <Route path="/keranjang" element={<Cart />} />
          <Route path="/checkout" element={<Checkout />} />
          <Route path="/pesanan" element={<FindOrder />} />
          <Route path="/pesanan/:token" element={<Tracking />} />
          <Route path="/kebijakan" element={<Policies />} />
          <Route path="/kontak" element={<Contact />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
