import { useState } from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  FileCog,
  FilePlus2,
  FolderTree,
  HelpCircle,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  ScrollText,
  Search,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { cn, formatDateTime } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ChangePasswordDialog } from './ChangePasswordDialog';

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const {
    user,
    signOut,
    notifications,
    unreadCount,
    markNotificationRead,
    markAllNotificationsRead,
  } = useAuth();
  const navigate = useNavigate();

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [headerSearch, setHeaderSearch] = useState('');
  const [pwDialogOpen, setPwDialogOpen] = useState(false);

  if (!user) return null;

  const baseLevelItems: NavItem[] = [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/level/1', label: 'Level 1', icon: Layers },
    { to: '/level/2', label: 'Level 2', icon: Layers },
    { to: '/level/3', label: 'Level 3', icon: Layers },
    { to: '/level/4', label: 'Level 4', icon: Layers },
  ];

  const navItems: NavItem[] = [...baseLevelItems];

  if (user.role === 'hod') {
    navItems.push(
      { to: '/requests', label: 'My Requests', icon: ClipboardList },
      { to: '/requests/new', label: 'New Request', icon: FilePlus2 },
    );
  }

  if (user.role === 'admin') {
    navItems.push(
      { to: '/admin/requests?tab=pending', label: 'Pending Requests', icon: ClipboardCheck },
      { to: '/admin/requests?tab=all', label: 'All Requests', icon: ClipboardList },
      { to: '/admin/documents', label: 'Manage Documents', icon: FileCog },
      { to: '/admin/hierarchy', label: 'Hierarchy Settings', icon: FolderTree },
      { to: '/admin/logins', label: 'Logins', icon: Users },
      { to: '/admin/audit-log', label: 'Audit Log', icon: ScrollText },
    );
  }

  navItems.push({ to: '/help', label: 'Help & Support', icon: HelpCircle });

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = headerSearch.trim();
    if (!q) {
      navigate('/search');
      return;
    }
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const handleNotificationClick = async (n: (typeof notifications)[number]) => {
    if (!n.is_read) {
      await markNotificationRead(n.id);
    }
    if (n.request_id) {
      if (user.role === 'admin') {
        navigate(`/admin/requests?requestId=${n.request_id}`);
      } else if (user.role === 'hod') {
        navigate(`/requests?requestId=${n.request_id}`);
      }
    }
  };

  const renderNavLinks = (isMobile = false) => (
    <nav className="flex-1 space-y-1 px-2.5 py-3 overflow-y-auto">
      {navItems.map((item) => {
        const Icon = item.icon;
        return (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            onClick={() => isMobile && setMobileOpen(false)}
            className={({ isActive }) => {
              // Special handling for query param routes (/admin/requests?tab=pending vs all)
              const currentUrl = window.location.pathname + window.location.search;
              const active = item.to.includes('?') ? currentUrl === item.to : isActive;
              return cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-[#5D5394] text-white shadow-xs'
                  : 'text-[#3A3A3C] hover:bg-[#EDEBF5] hover:text-[#5D5394]',
                sidebarCollapsed && !isMobile && 'justify-center px-2',
              );
            }}
            title={sidebarCollapsed && !isMobile ? item.label : undefined}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {(!sidebarCollapsed || isMobile) && <span className="truncate">{item.label}</span>}
          </NavLink>
        );
      })}
    </nav>
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F4F8]">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-16 border-b border-[#E4E2EC] bg-white px-3 sm:px-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            className="lg:hidden inline-flex items-center justify-center rounded-lg p-2 text-[#3A3A3C] hover:bg-[#EDEBF5] hover:text-[#5D5394] cursor-pointer"
            aria-label="Open navigation menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <NavLink to="/" className="flex items-center gap-3 min-w-0">
            <img
              src="/assets/optimim-logo.png"
              alt="Optimim Global"
              className="h-9 w-auto object-contain shrink-0"
            />
            <div className="hidden sm:block min-w-0">
              <p className="text-sm font-semibold text-[#3A3A3C] truncate leading-tight">
                Optimim Global Document Management Portal
              </p>
              <p className="text-[11px] text-[#6B6B70] truncate">
                A Vasantha Joint Venture
              </p>
            </div>
          </NavLink>
        </div>

        {/* Global Search in Header */}
        <form onSubmit={handleGlobalSearch} className="hidden md:flex flex-1 max-w-md mx-2">
          <div className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
            <Input
              value={headerSearch}
              onChange={(e) => setHeaderSearch(e.target.value)}
              placeholder="Search accessible documents by name, number, or keyword..."
              className="pl-9 pr-3 bg-[#F5F4F8] border-[#E4E2EC] focus:bg-white"
            />
          </div>
        </form>

        {/* Right Controls: Role Pill, Notifications, Profile */}
        <div className="flex items-center gap-2 shrink-0">
          <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full bg-[#EDEBF5] border border-[#DCD6EC] px-3 py-1 text-xs font-medium text-[#5D5394]">
            <UserCheck className="h-3.5 w-3.5" />
            {user.display_label}
          </span>

          {/* Notification Bell */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="relative rounded-full hover:bg-[#EDEBF5]"
                aria-label="Notifications"
              >
                <Bell className="h-4.5 w-4.5 text-[#3A3A3C]" />
                {unreadCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#5D5394] px-1 text-[10px] font-semibold text-white">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-80 p-0">
              <div className="flex items-center justify-between border-b border-[#F1F1F3] px-3.5 py-2.5">
                <span className="text-xs font-semibold text-[#3A3A3C]">Notifications</span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="text-[11px] font-medium text-[#5D5394] hover:underline cursor-pointer"
                  >
                    Mark all read
                  </button>
                )}
              </div>
              <div className="max-h-72 overflow-y-auto divide-y divide-[#F1F1F3]">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-xs text-[#6B6B70]">
                    No notifications yet.
                  </div>
                ) : (
                  notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => handleNotificationClick(n)}
                      className={cn(
                        'w-full text-left px-3.5 py-2.5 transition-colors hover:bg-[#F5F4F8] cursor-pointer',
                        !n.is_read && 'bg-[#EDEBF5]/45',
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[#3A3A3C]">{n.title}</p>
                        {!n.is_read && (
                          <span className="mt-1 h-2 w-2 rounded-full bg-[#5D5394] shrink-0" />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-[#55555A] line-clamp-2">{n.message}</p>
                      <p className="mt-1 text-[10px] text-[#8E8E95]">{formatDateTime(n.created_at)}</p>
                    </button>
                  ))
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          {/* Profile Menu */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 rounded-full border-[#DCD9E6] px-3"
              >
                <span className="max-w-[110px] truncate text-xs font-medium">{user.username}</span>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <div className="px-2.5 py-2">
                <p className="text-xs font-semibold text-[#3A3A3C]">{user.display_label}</p>
                <p className="text-[11px] text-[#6B6B70]">Login: {user.username}</p>
              </div>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => setPwDialogOpen(true)}>
                <KeyRound className="h-4 w-4" />
                Change Password
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={signOut} className="text-red-600 hover:text-red-700 hover:bg-red-50">
                <LogOut className="h-4 w-4" />
                Logout
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>

      {/* Mobile Search Bar */}
      <div className="md:hidden border-b border-[#E4E2EC] bg-white px-3 py-2">
        <form onSubmit={handleGlobalSearch} className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E95]" />
          <Input
            value={headerSearch}
            onChange={(e) => setHeaderSearch(e.target.value)}
            placeholder="Search documents..."
            className="pl-9 bg-[#F5F4F8]"
          />
        </form>
      </div>

      <div className="flex flex-1 min-h-0">
        {/* Desktop Collapsible Sidebar */}
        <aside
          className={cn(
            'hidden lg:flex flex-col border-r border-[#E4E2EC] bg-white transition-all duration-200 shrink-0',
            sidebarCollapsed ? 'w-16' : 'w-60',
          )}
        >
          {renderNavLinks(false)}
          <div className="border-t border-[#F1F1F3] p-2.5 space-y-1">
            <button
              type="button"
              onClick={signOut}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-[#3A3A3C] hover:bg-red-50 hover:text-red-700 transition-colors cursor-pointer',
                sidebarCollapsed && 'justify-center px-2',
              )}
              title={sidebarCollapsed ? 'Logout' : undefined}
            >
              <LogOut className="h-4 w-4 shrink-0" />
              {!sidebarCollapsed && <span>Logout</span>}
            </button>
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              className={cn(
                'flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs text-[#6B6B70] hover:bg-[#F5F4F8] transition-colors cursor-pointer',
                sidebarCollapsed && 'justify-center px-2',
              )}
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {sidebarCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <>
                  <ChevronLeft className="h-4 w-4" />
                  <span>Collapse Menu</span>
                </>
              )}
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-[#3A3A3C]/40"
              onClick={() => setMobileOpen(false)}
            />
            <div className="relative z-10 w-68 max-w-[80vw] bg-white h-full flex flex-col border-r border-[#E4E2EC] shadow-xl">
              <div className="flex items-center justify-between border-b border-[#F1F1F3] px-4 py-3">
                <img src="/assets/optimim-logo.png" alt="Optimim Global" className="h-8 w-auto" />
                <button
                  type="button"
                  onClick={() => setMobileOpen(false)}
                  className="rounded-lg p-1.5 text-[#6B6B70] hover:bg-[#F5F4F8]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="px-4 py-2 bg-[#F5F4F8] border-b border-[#E4E2EC]">
                <p className="text-xs font-semibold text-[#5D5394]">{user.display_label}</p>
              </div>
              {renderNavLinks(true)}
              <div className="border-t border-[#F1F1F3] p-3">
                <Button variant="outline" className="w-full justify-start text-red-600" onClick={signOut}>
                  <LogOut className="h-4 w-4" />
                  Logout
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Main Content */}
        <main className="flex-1 min-w-0 p-4 sm:p-6">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>

      <ChangePasswordDialog open={pwDialogOpen} onOpenChange={setPwDialogOpen} />
    </div>
  );
}
