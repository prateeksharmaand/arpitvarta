import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar, { roleLabel } from './Sidebar';
import { ThemeToggle } from './Brand';
import { useAuth } from '../context/AuthContext';

export default function Layout() {
  const { admin } = useAuth();
  return (
    <div className="flex min-h-screen bg-background">
      <Sidebar />
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 sticky top-0 z-30 flex items-center justify-between px-8 bg-card/95 backdrop-blur border-b border-border">
          <p className="font-semibold text-text-primary">CounselA Admin</p>
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <span className="badge-brand">{roleLabel(admin)}</span>
          </div>
        </header>
        <main className="flex-1 overflow-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
