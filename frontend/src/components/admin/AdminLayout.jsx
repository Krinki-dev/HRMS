import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '../../store/authStore';
import { getTenantDomain } from '../../utils/tenantDomain';
import ThemeToggle from '../ThemeToggle';
import './AdminLayout.css';
import {
  LayoutDashboard,
  Users,
  BarChart2,
  CreditCard,
  Globe,
  TrendingUp,
  Megaphone,
  Settings,
  FileCheck,
  ScrollText,
  Activity,
  Layers,
  Fingerprint,
  Building2,
  LogOut,
  PlusCircle,
} from 'lucide-react';

const NAV_ITEMS = [
  { path: '/admin/dashboard',  icon: LayoutDashboard,  label: 'Dashboard'          },
  { path: '/admin/clients',    icon: Users,             label: 'Clients'            },
  { path: '/admin/plans',      icon: BarChart2,         label: 'Plans (Analytics)'  },
  { path: '/admin/pricing',    icon: CreditCard,        label: 'Pricing & Plans'    },
  { path: '/admin/domains',    icon: Globe,             label: 'Domains'            },
  { path: '/admin/analytics',  icon: TrendingUp,        label: 'Analytics'          },
  { path: '/admin/marketing',  icon: Megaphone,         label: 'Marketing'          },
  { path: '/admin/documents',  icon: FileCheck,         label: 'Document Review'    },
  { path: '/admin/audit-logs', icon: ScrollText,        label: 'Audit Log'           },
  { path: '/admin/provisioning', icon: Activity,          label: 'Provisioning Queue'  },
  { path: '/admin/identity-mapping', icon: Fingerprint, label: 'Identity Mapping' },
  { path: '/admin/module-capabilities', icon: Layers, label: 'Module Capabilities' },
  { path: '/admin/settings',   icon: Settings,          label: 'Settings'           },
];

function buildCompanyPortalUrl(user) {
  const subdomain = user?.subdomain;
  if (!subdomain) return null;

  const domain = getTenantDomain();
  const protocol = window.location.protocol || 'https:';

  if (domain.isLocalhost || domain.hostname.endsWith('.localhost') || domain.hostname.endsWith('.127.0.0.1')) {
    return `${window.location.origin}/login?devmode=${encodeURIComponent(subdomain)}`;
  }

  if (domain.isPreviewHost) {
    return `${window.location.origin}/login?devmode=${encodeURIComponent(subdomain)}`;
  }

  return `${protocol}//${subdomain}.syntern.in/login`;
}

export default function AdminLayout() {
  const { user, logout } = useAuthStore();
  const navigate = useNavigate();
  const location = useLocation();
  const companyPortalUrl = buildCompanyPortalUrl(user);
  const currentNav = location.pathname === '/admin' ? NAV_ITEMS[0] : NAV_ITEMS.find((item) => location.pathname === item.path || (item.path !== '/admin/dashboard' && location.pathname.startsWith(`${item.path}/`)));
  const pageTitle = currentNav?.label || 'Dashboard';

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  const displayName   = user?.name   ?? user?.email ?? 'Super Admin';
  const displayDomain = user?.domain ?? 'syntern.in';
  const initials      = displayName.split(' ').map(w => w[0]).slice(0, 2).join('').toUpperCase();

  return (
    <div className="admin-layout">
      {/* ── Sidebar ─────────────────────────────── */}
      <aside className="admin-sidebar">
        <div className="sidebar-brand">
          <div className="brand-icon">S</div>
          <div>
            <div className="brand-company">Syntern HRMS</div>
            <div className="brand-role">Super Admin</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          {NAV_ITEMS.map(({ path, icon: Icon, label }) => (
            <NavLink
              key={path}
              to={path}
              className={({ isActive }) => `nav-btn${isActive || (path === '/admin/dashboard' && location.pathname === '/admin') ? ' active' : ''}`}
            >
              <Icon size={18} className="nav-icon" />
              <span>{label}</span>
            </NavLink>
          ))}

          <div className="nav-divider" />

          <a
            href={companyPortalUrl || '#'}
            target="_blank"
            rel="noopener noreferrer"
            className={`nav-btn${!companyPortalUrl ? ' disabled' : ''}`}
            title={companyPortalUrl ? `Open HR portal for ${user.subdomain}` : 'No company linked'}
          >
            <Building2 size={18} className="nav-icon" />
            <span>My Company HR</span>
          </a>
        </nav>

        <div className="sidebar-user">
          <div className="user-avatar">{initials}</div>
          <div>
            <div className="user-name">{displayName}</div>
            <div className="user-domain">{displayDomain}</div>
          </div>
        </div>
      </aside>

      {/* ── Main area ───────────────────────────── */}
      <div className="admin-main">
        <header className="admin-topbar">
          <div className="topbar-title-group">
            <div className="topbar-title">{pageTitle}</div>
            <div className="topbar-sub">Syntern platform administration</div>
          </div>

          <div className="topbar-actions">
            <span className="topbar-domain">{displayDomain}</span>

            <NavLink to="/admin/clients/new" className="btn-primary">
              <PlusCircle size={16} />
              New client
            </NavLink>

            <ThemeToggle />

            <button className="btn-logout" onClick={handleLogout} aria-label="Logout">
              <LogOut size={16} />
              Logout
            </button>
          </div>
        </header>

        <main className="admin-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
