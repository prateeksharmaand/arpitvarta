import { Outlet } from 'react-router-dom'
import WebsiteHeader from './WebsiteHeader'
import WebsiteFooter from './WebsiteFooter'
import ProNav from './ProNav'
import MobileNav from './MobileNav'

export default function AppLayout() {
  return (
    <div className="min-h-screen flex flex-col">
      <WebsiteHeader />
      <ProNav />
      <main className="flex-1">
        <div className="container-page py-6">
          <Outlet />
        </div>
      </main>
      <div className="pb-20 lg:pb-0">
        <WebsiteFooter />
      </div>
      <MobileNav />
    </div>
  )
}
