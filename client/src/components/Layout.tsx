import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CalendarCheck,
  GraduationCap,
  IndianRupee,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Settings,
  Users
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  roles: Array<'owner' | 'admin' | 'teacher'>;
}

const NAV_ITEMS: NavItem[] = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ['owner', 'admin', 'teacher'] },
  { to: '/fees', label: 'Fees & Dues', icon: IndianRupee, roles: ['owner', 'admin'] },
  { to: '/attendance', label: 'Attendance', icon: CalendarCheck, roles: ['owner', 'admin', 'teacher'] },
  { to: '/students', label: 'Students', icon: Users, roles: ['owner', 'admin'] },
  { to: '/batches', label: 'Batches', icon: Layers, roles: ['owner', 'admin'] },
  { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle, roles: ['owner', 'admin'] },
  { to: '/settings', label: 'Settings', icon: Settings, roles: ['owner', 'admin'] }
];

export function Layout({ children }: { children: React.ReactNode }) {
  const { user, institute, planInfo, writeAccess, logout } = useAuth();
  const navigate = useNavigate();

  const visibleNav = NAV_ITEMS.filter((item) => user && item.roles.includes(user.role));
  const mobileNav = visibleNav.slice(0, 5);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 md:flex-col md:fixed md:inset-y-0 bg-slate-900 text-white no-print">
        <div className="p-5 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
              <GraduationCap className="h-5 w-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-sm truncate">{institute?.name || 'VidyaDesk'}</div>
              <div className="text-xs text-slate-400 truncate">
                {planInfo?.name || 'Standard'} • {institute?.city || 'India'}
              </div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.to === '/'}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-medium truncate">{user?.name}</div>
              <div className="text-xs text-slate-400 uppercase tracking-wider">{user?.role}</div>
            </div>
            <button
              onClick={handleLogout}
              title="Logout"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 md:pl-64 flex flex-col min-h-screen pb-20 md:pb-6">
        {/* Mobile Header */}
        <header className="md:hidden sticky top-0 z-30 bg-blue-900 text-white px-4 py-3 flex items-center justify-between shadow-sm no-print">
          <div className="flex items-center gap-2 min-w-0">
            <GraduationCap className="h-5 w-5 text-blue-300 shrink-0" />
            <div className="min-w-0">
              <div className="font-semibold text-sm truncate">{institute?.name}</div>
              <div className="text-[11px] text-blue-200 uppercase">
                {user?.name} ({user?.role})
              </div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="px-2.5 py-1.5 rounded-md bg-blue-800 text-xs font-medium flex items-center gap-1"
          >
            <LogOut className="h-3.5 w-3.5" />
            Exit
          </button>
        </header>

        {/* Read-only / Trial expired banner */}
        {!writeAccess.allowed && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-amber-900 text-sm flex items-center justify-between gap-3 no-print">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>{writeAccess.reason}</span>
            </div>
            {user?.role === 'owner' && (
              <button
                onClick={() => navigate('/settings')}
                className="px-3 py-1 bg-amber-600 text-white rounded-md text-xs font-semibold shrink-0"
              >
                Upgrade Plan
              </button>
            )}
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 flex justify-around py-1.5 px-1 shadow-lg no-print">
        {mobileNav.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center py-1 px-2 rounded-lg text-[11px] font-medium min-w-[60px] ${
                  isActive ? 'text-blue-700 bg-blue-50' : 'text-slate-500'
                }`
              }
            >
              <Icon className="h-5 w-5 mb-0.5" />
              <span className="truncate">{item.label.split(' ')[0]}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
}
