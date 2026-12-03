import { Outlet } from 'react-router-dom'
import SiteHeader from './SiteHeader'
import MobileNav from './MobileNav'

export default function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteHeader />
      <main className="flex-1 pb-24 lg:pb-10">
        <div className="container-page py-6">
          <Outlet />
        </div>
      </main>
      <MobileNav />
    </div>
  )
}
