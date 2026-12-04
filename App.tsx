import React, { useCallback, useEffect, useState } from 'react';
import {
  BadgeDollarSign,
  BarChart3,
  Calendar,
  ClipboardCheck,
  HardHat,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Package,
  Receipt,
  ShieldCheck,
  Star,
  Sun,
  Users,
  UsersRound,
  UserX,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch, restoreSessionUser, setAuthToken } from './api';
import { AgendaView } from './components/AgendaView';
import { CancelledClientsView } from './components/CancelledClientsView';
import { CatalogAndRequestsView } from './components/CatalogAndRequestsView';
import { EmployeesView, type EmployeesSubTab } from './components/EmployeesView';
import { FabikLogo } from './components/FabikLogo';
import { FinancialView } from './components/FinancialView';
import { InspectionsView } from './components/InspectionsView';
import { InteressadosView } from './components/InteressadosView';
import { LoginScreen } from './components/LoginScreen';
import { MaterialsView, type MaterialsSubTab } from './components/MaterialsView';
import { NotificationBell } from './components/NotificationBell';
import { OfflineIndicator } from './components/OfflineIndicator';
import { OverviewView } from './components/OverviewView';
import { PlanView } from './components/PlanView';
import { ProfileView } from './components/ProfileView';
import { ProposalsView } from './components/ProposalsView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { RegistrationsView } from './components/RegistrationsView';
import { ReportsView } from './components/ReportsView';
import { ReviewsView } from './components/ReviewsView';
import { TouchScrollbarRail } from './components/TouchScrollbarRail';
import { DEFAULT_PLAN_PRICING_CONFIG, isInspectionConcluded } from './constants';
import { signOutGoogleCalendar } from './googleCalendar';
import { useTheme } from './hooks/useTheme';
import { preloadMediaRefs } from './mediaStore';
import {
  getAdminRoleDisplayLabel,
  hasAdminAreaAccess,
} from './utils/adminPermissions';
import type { AdminAreaKey, DashboardBootstrap, UserPublic } from './types';

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const ADMIN_NAV: NavItem[] = [
  { id: 'overview', label: 'Painel de Controle', icon: LayoutDashboard },
  { id: 'clients', label: 'Interessados', icon: Users },
  { id: 'agenda', label: 'Agenda', icon: Calendar },
  { id: 'inspections', label: 'Vistorias', icon: ClipboardCheck },
  { id: 'proposals', label: 'Planos', icon: BadgeDollarSign },
  { id: 'requests', label: 'Catálogo & Chamados', icon: Wrench },
  { id: 'materials', label: 'Almoxarifado', icon: Package },
  { id: 'reviews', label: 'Avaliações', icon: Star },
  { id: 'invoices', label: 'Financeiro & Boletos', icon: Receipt },
  { id: 'reports', label: 'Relatórios', icon: BarChart3 },
  { id: 'registrations', label: 'Cadastros', icon: UsersRound },
  { id: 'employees', label: 'Colaboradores', icon: HardHat },
  { id: 'cancelled', label: 'Cancelados', icon: UserX },
  { id: 'profile', label: 'Meu Perfil / Senha', icon: KeyRound },
];

const EMPLOYEE_NAV: NavItem[] = [
  { id: 'overview', label: 'Painel do Funcionário', icon: LayoutDashboard },
  { id: 'agenda', label: 'Agenda de Campo', icon: Calendar },
  { id: 'inspections', label: 'Vistorias Técnicas', icon: ClipboardCheck },
  { id: 'requests', label: 'Catálogo & Chamados', icon: Wrench },
  { id: 'materials', label: 'Almoxarifado', icon: Package },
  { id: 'profile', label: 'Meu Perfil / Senha', icon: KeyRound },
];

const CLIENT_NAV: NavItem[] = [
  { id: 'overview', label: 'Visão Geral', icon: LayoutDashboard },
  { id: 'agenda', label: 'Agenda', icon: Calendar },
  { id: 'inspections', label: 'Minhas Vistorias', icon: ClipboardCheck },
  { id: 'plan', label: 'Meu Plano', icon: ShieldCheck },
  { id: 'requests', label: 'Catálogo & Chamados', icon: Wrench },
  { id: 'reviews', label: 'Avaliações', icon: Star },
  { id: 'invoices', label: 'Meus Boletos', icon: Receipt },
  { id: 'profile', label: 'Meu Perfil / Senha', icon: KeyRound },
];

export default function App() {
  const [sessionUser, setSessionUser] = useState<UserPublic | null>(null);
  const [initializing, setInitializing] = useState(true);
  const [data, setData] = useState<DashboardBootstrap | null>(null);
  const [activeTab, setActiveTab] = useState<string>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [preselectedClientId, setPreselectedClientId] = useState<string | null>(null);
  const [preselectedInspectionId, setPreselectedInspectionId] = useState<string | null>(null);
  const [materialsInitialSubTab, setMaterialsInitialSubTab] =
    useState<MaterialsSubTab>('catalog');
  const [materialsNavSeq, setMaterialsNavSeq] = useState(0);
  const [employeesInitialSubTab, setEmployeesInitialSubTab] =
    useState<EmployeesSubTab>('team');
  const [employeesNavSeq, setEmployeesNavSeq] = useState(0);
  const [requestsInitialSubTab, setRequestsInitialSubTab] = useState<'catalog' | 'requests'>('catalog');
  const [requestsNavSeq, setRequestsNavSeq] = useState(0);
  const [logoutNotice, setLogoutNotice] = useState<string | null>(null);
  const { isDark, setTheme, toggleTheme } = useTheme();

  const hasDataRef = React.useRef(false);
  useEffect(() => {
    hasDataRef.current = Boolean(data);
  }, [data]);

  const fetchBootstrap = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<DashboardBootstrap>('/api/bootstrap');
      setData(res);
      setSessionUser(res.user);
      const mediaRefs: string[] = [];
      if (res.user.idDocumentFront) mediaRefs.push(res.user.idDocumentFront);
      if (res.user.idDocumentBack) mediaRefs.push(res.user.idDocumentBack);
      for (const u of [...(res.users ?? []), ...(res.employees ?? []), ...(res.admins ?? [])]) {
        if (u.idDocumentFront) mediaRefs.push(u.idDocumentFront);
        if (u.idDocumentBack) mediaRefs.push(u.idDocumentBack);
        if (u.identityDirectorSignature?.mode === 'draw' && u.identityDirectorSignature.data) {
          mediaRefs.push(u.identityDirectorSignature.data);
        }
      }
      for (const insp of res.inspections ?? []) {
        for (const room of insp.rooms ?? []) {
          for (const p of room.photos ?? []) mediaRefs.push(p);
          for (const p of room.beforePhotos ?? []) mediaRefs.push(p);
          for (const p of room.afterPhotos ?? []) mediaRefs.push(p);
        }
      }
      for (const req of res.serviceRequests ?? []) {
        for (const m of req.media ?? []) {
          if (m.type === 'image' && m.dataUrl) mediaRefs.push(m.dataUrl);
        }
      }
      for (const rev of res.reviews ?? []) {
        for (const p of rev.photos ?? []) {
          if (p.dataUrl) mediaRefs.push(p.dataUrl);
        }
      }
      if (mediaRefs.length > 0) {
        void preloadMediaRefs(mediaRefs);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const isAuthError =
        msg.includes('Sessão') || msg.includes('autenticada') || msg.includes('inválida');
      if (!hasDataRef.current || isAuthError) {
        setAuthToken(null);
        setSessionUser(null);
        setData(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const restored = await restoreSessionUser();
        if (active && restored) {
          setSessionUser(restored);
        }
      } finally {
        if (active) setInitializing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (sessionUser && !data) {
      void fetchBootstrap();
    }
  }, [sessionUser, data, fetchBootstrap]);

  // Periodically check for 1h30 upcoming appointment notifications every 60s
  useEffect(() => {
    if (!sessionUser) return;
    const timer = setInterval(() => {
      void fetchBootstrap();
    }, 60000);
    return () => clearInterval(timer);
  }, [sessionUser, fetchBootstrap]);

  const handleLoginSuccess = (user: UserPublic) => {
    setSessionUser(user);
    setActiveTab('overview');
    void fetchBootstrap();
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    void signOutGoogleCalendar().catch(() => undefined);
    setAuthToken(null);
    setSessionUser(null);
    setData(null);
    setActiveTab('overview');
  };

  const handleMarkNotificationsRead = async (id?: string) => {
    await apiFetch('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify(id ? { id } : {}),
    });
    await fetchBootstrap();
  };

  const handleAccountCancelled = () => {
    void signOutGoogleCalendar().catch(() => undefined);
    setAuthToken(null);
    setSessionUser(null);
    setData(null);
    setActiveTab('overview');
    setLogoutNotice(
      'Dossiê assinado pelas duas partes baixado! Seu cadastro foi encerrado automaticamente e arquivado com sucesso.',
    );
  };

  if (initializing) {
    return (
      <div className="min-h-screen bg-[#F8FAF9] dark:bg-[#161918] flex flex-col items-center justify-center gap-3 text-sm font-medium text-[#161918] dark:text-[#F8FAF9]">
        <FabikLogo size="lg" />
        <span>Carregando Fabik Reformas...</span>
      </div>
    );
  }

  if (!sessionUser) {
    return (
      <>
        <LoginScreen
          notice={logoutNotice}
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onDismissNotice={() => setLogoutNotice(null)}
          onLoginSuccess={(u) => {
            setLogoutNotice(null);
            handleLoginSuccess(u);
          }}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isAdmin = sessionUser.role === 'admin';
  const isEmployee = sessionUser.role === 'employee';
  const isClient = sessionUser.role === 'client';
  const navItems = isAdmin
    ? ADMIN_NAV.filter(
        (item) =>
          item.id === 'profile' ||
          hasAdminAreaAccess(sessionUser, item.id as AdminAreaKey),
      )
    : isEmployee
      ? EMPLOYEE_NAV
      : CLIENT_NAV;

  const isTabAllowed = (tabId: string): boolean => {
    if (!isAdmin) return true;
    if (tabId === 'profile') return true;
    if (tabId === 'tools') return hasAdminAreaAccess(sessionUser, 'materials');
    return hasAdminAreaAccess(sessionUser, tabId as AdminAreaKey);
  };

  const effectiveActiveTab = isTabAllowed(activeTab)
    ? activeTab
    : (navItems[0]?.id ?? 'profile');
  const currentNav = navItems.find((n) => n.id === effectiveActiveTab) || navItems[0];

  const handleSelectTab = (tabId: string) => {
    if (tabId === 'employee-finance' || tabId === 'materials-finance') {
      if (isAdmin) {
        if (!hasAdminAreaAccess(sessionUser, 'employees')) return;
        setEmployeesInitialSubTab('finance');
        setEmployeesNavSeq((s) => s + 1);
        setActiveTab('employees');
      } else {
        setMaterialsInitialSubTab('catalog');
        setMaterialsNavSeq((s) => s + 1);
        setActiveTab('materials');
      }
    } else if (tabId === 'employees') {
      if (isAdmin && !hasAdminAreaAccess(sessionUser, 'employees')) return;
      setEmployeesInitialSubTab('team');
      setEmployeesNavSeq((s) => s + 1);
      setActiveTab('employees');
    } else if (tabId === 'tools') {
      if (isAdmin && !hasAdminAreaAccess(sessionUser, 'materials')) return;
      setMaterialsInitialSubTab('tools');
      setMaterialsNavSeq((s) => s + 1);
      setActiveTab('materials');
    } else if (tabId === 'materials-notas') {
      if (isAdmin && !hasAdminAreaAccess(sessionUser, 'materials')) return;
      setMaterialsInitialSubTab('notas');
      setMaterialsNavSeq((s) => s + 1);
      setActiveTab('materials');
    } else if (tabId === 'materials') {
      if (isAdmin && !hasAdminAreaAccess(sessionUser, 'materials')) return;
      setMaterialsInitialSubTab('catalog');
      setMaterialsNavSeq((s) => s + 1);
      setActiveTab('materials');
    } else if (tabId === 'requests-open') {
      if (isAdmin && !hasAdminAreaAccess(sessionUser, 'requests')) return;
      setRequestsInitialSubTab('requests');
      setRequestsNavSeq((s) => s + 1);
      setActiveTab('requests');
    } else {
      if (isAdmin && tabId !== 'profile' && !hasAdminAreaAccess(sessionUser, tabId as AdminAreaKey)) {
        return;
      }
      setActiveTab(tabId);
    }
    setMobileMenuOpen(false);
  };

  const pendingReqCount =
    data?.serviceRequests.filter((r) => r.status === 'Solicitado').length ?? 0;
  const awaitingProposalCount =
    data?.inspections.filter(
      (i) =>
        !i.clientOutOfPlan &&
        i.category === 'Vistoria Inicial' &&
        isInspectionConcluded(i) &&
        !i.proposal,
    ).length ?? 0;
  const pendingMaterialsCount =
    (isAdmin
      ? data?.materialExpenses.filter(
          (m) =>
            m.status === 'Aguardando Escolha do Admin' ||
            m.status === 'Aguardando Parcelamento',
        ).length ?? 0
      : 0) +
    (data?.employeeMaterialNotes?.filter(
      (n) =>
        n.status !== 'Cancelada pelo Admin' &&
        ((isAdmin && !n.adminSignature) || (isEmployee && !n.employeeSignature)),
    ).length ?? 0);
  const pendingToolsCount =
    data?.toolNotes?.filter(
      (t) =>
        (t.status === 'Aguardando Assinatura (Retirada)' &&
          ((isAdmin && !t.adminCheckoutSignature) ||
            (isEmployee && !t.employeeCheckoutSignature))) ||
        (t.status === 'Aguardando Assinatura (Devolução)' &&
          ((isAdmin && !t.adminReturnSignature) ||
            (isEmployee && !t.employeeReturnSignature))),
    ).length ?? 0;

  const totalWarehousePending = pendingMaterialsCount + pendingToolsCount;
  const cancelledInProgressCount =
    data?.users.filter(
      (u) =>
        u.role === 'client' &&
        (u.status === 'Cancelamento Solicitado' || Boolean(u.dossierAdminSignature)),
    ).length ?? 0;
  const cancelledRecordsCount =
    (data?.cancellationLogs?.filter((l) => l.targetRole === 'client').length ?? 0) +
    (data?.unregisteredLeads?.filter((l) => l.status === 'Cancelado').length ?? 0) +
    cancelledInProgressCount;

  const clientIdsWithHistory = new Set<string>();
  if (data) {
    for (const i of data.inspections) clientIdsWithHistory.add(i.clientId);
    for (const a of data.appointments) clientIdsWithHistory.add(a.clientId);
    for (const r of data.serviceRequests) clientIdsWithHistory.add(r.clientId);
    for (const inv of data.invoices) clientIdsWithHistory.add(inv.clientId);
    for (const m of data.materialExpenses) clientIdsWithHistory.add(m.clientId);
    for (const n of data.employeeMaterialNotes ?? []) {
      if (n.clientId) clientIdsWithHistory.add(n.clientId);
    }
    for (const rev of data.reviews) clientIdsWithHistory.add(rev.clientId);
    for (const u of data.users) {
      if ((u.contracts?.length ?? 0) > 0 || (u.vaultTransactions?.length ?? 0) > 0) {
        clientIdsWithHistory.add(u.id);
      }
    }
  }

  return (
    <div className="min-h-screen bg-[#F8FAF9] text-[#161918] dark:bg-[#161918] dark:text-[#F8FAF9] flex">
      {/* Sidebar Desktop — Chumbo Escuro (#161918) */}
      <aside className="hidden lg:flex lg:w-64 xl:w-72 lg:flex-col lg:fixed lg:inset-y-0 bg-[#161918] text-[#F8FAF9] border-r border-[#282E2B]">
        <div className="px-5 py-5 border-b border-[#282E2B]">
          <FabikLogo
            size="md"
            showWordmark
            subtitle={
              isAdmin
                ? `${getAdminRoleDisplayLabel(sessionUser)} · Fabik Premium`
                : isEmployee
                  ? 'Equipe Técnica · Fabik Premium'
                  : 'App Exclusivo · Fabik Premium'
            }
          />
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = effectiveActiveTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium transition whitespace-nowrap cursor-pointer border ${
                  active
                    ? 'bg-[#232826] text-[#F8FAF9] border-[#10B981]/55 font-semibold shadow-xs'
                    : 'border-transparent text-[#F8FAF9]/75 hover:bg-[#232826]/70 hover:text-[#F8FAF9]'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${
                      active ? 'text-[#10B981]' : 'text-[#10B981]/80'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {isAdmin &&
                  hasAdminAreaAccess(sessionUser, 'requests') &&
                  item.id === 'requests' &&
                  pendingReqCount > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold font-mono-num border ${
                        active
                          ? 'bg-[#10B981] border-[#10B981] text-[#161918]'
                          : 'bg-[#232826] border-[#10B981]/45 text-[#10B981]'
                      }`}
                    >
                      {pendingReqCount}
                    </span>
                  )}
                {isAdmin &&
                  hasAdminAreaAccess(sessionUser, 'proposals') &&
                  item.id === 'proposals' &&
                  awaitingProposalCount > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold font-mono-num border ${
                        active
                          ? 'bg-[#10B981] border-[#10B981] text-[#161918]'
                          : 'bg-[#232826] border-[#10B981]/45 text-[#10B981]'
                      }`}
                    >
                      {awaitingProposalCount}
                    </span>
                  )}
                {((isAdmin && hasAdminAreaAccess(sessionUser, 'materials')) || isEmployee) &&
                  item.id === 'materials' &&
                  totalWarehousePending > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold font-mono-num border ${
                        active
                          ? 'bg-[#10B981] border-[#10B981] text-[#161918]'
                          : 'bg-[#232826] border-[#10B981]/45 text-[#10B981]'
                      }`}
                    >
                      {totalWarehousePending}
                    </span>
                  )}
                {isAdmin &&
                  hasAdminAreaAccess(sessionUser, 'cancelled') &&
                  item.id === 'cancelled' &&
                  cancelledRecordsCount > 0 && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-bold font-mono-num border ${
                        active
                          ? 'bg-[#10B981] border-[#10B981] text-[#161918]'
                          : cancelledInProgressCount > 0
                            ? 'bg-rose-700 border-rose-500 text-white'
                            : 'bg-[#232826] border-[#10B981]/45 text-[#10B981]'
                      }`}
                    >
                      {cancelledRecordsCount}
                    </span>
                  )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#282E2B] space-y-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#F8FAF9] truncate">
              {sessionUser.name}
            </p>
            <p className="text-[11px] text-[#F8FAF9]/60 truncate">{sessionUser.email}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleLogout()}
            className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#282E2B] bg-[#1D2220] py-2 text-xs font-semibold text-[#F8FAF9] hover:bg-[#262B29] hover:border-[#10B981]/50 transition cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5 text-[#10B981]" />
            <span>Sair do Portal</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar — Chumbo Escuro (#161918) */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/65"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-72 max-w-[85vw] bg-[#161918] text-[#F8FAF9] border-r border-[#282E2B] flex flex-col">
            <div className="flex items-center justify-between px-5 py-4 border-b border-[#282E2B]">
              <FabikLogo size="sm" showWordmark />
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="rounded-lg p-1.5 text-[#F8FAF9]/80 hover:bg-[#262B29] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = effectiveActiveTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center gap-2.5 rounded-lg px-3.5 py-2.5 text-sm font-medium transition cursor-pointer border ${
                      active
                        ? 'bg-[#232826] text-[#F8FAF9] border-[#10B981]/55 font-semibold'
                        : 'border-transparent text-[#F8FAF9]/80 hover:bg-[#232826]/70'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${active ? 'text-[#10B981]' : 'text-[#10B981]/80'}`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <div className="p-4 border-t border-[#282E2B]">
              <button
                type="button"
                onClick={() => void handleLogout()}
                className="w-full flex items-center justify-center gap-2 rounded-lg border border-[#282E2B] bg-[#1D2220] py-2 text-xs font-semibold text-[#F8FAF9] hover:bg-[#262B29] hover:border-[#10B981]/50 cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 text-[#10B981]" />
                <span>Sair</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area — Off-White (#F8FAF9) / Chumbo Escuro (#161918) */}
      <div className="flex-1 lg:pl-64 xl:pl-72 flex flex-col min-w-0">
        {/* Top Bar — Chumbo Escuro (#161918) */}
        <header className="sticky top-0 z-40 h-14 bg-[#161918] text-[#F8FAF9] border-b border-[#282E2B] px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-lg p-2 text-[#F8FAF9] hover:bg-[#262B29] cursor-pointer"
              aria-label="Abrir menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-display text-sm sm:text-base font-bold text-[#F8FAF9] truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              title={isDark ? 'Ativar Modo Claro (Off-White)' : 'Ativar Modo Escuro (Chumbo Escuro)'}
              aria-label={isDark ? 'Ativar Modo Claro' : 'Ativar Modo Escuro'}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#282E2B] bg-[#1D2220] px-2.5 text-xs font-medium text-[#F8FAF9] hover:bg-[#262B29] hover:border-[#10B981]/55 transition cursor-pointer whitespace-nowrap shrink-0"
            >
              {isDark ? (
                <Sun className="h-3.5 w-3.5 text-[#10B981]" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-[#10B981]" />
              )}
              <span>{isDark ? 'Modo Claro' : 'Modo Escuro'}</span>
            </button>
            <PWAInstallButton variant="header" />
            <NotificationBell
              notifications={data?.notifications ?? []}
              onMarkAllRead={handleMarkNotificationsRead}
              onNavigateTab={(tab) => handleSelectTab(tab)}
            />
          </div>
        </header>

        {/* Viewport */}
        <main className="flex-1 bg-[#F8FAF9] dark:bg-[#161918] p-4 pr-8 sm:p-6 sm:pr-9 lg:p-8 lg:pr-10 max-w-7xl w-full mx-auto">
          {!data && loading ? (
            <div className="space-y-4">
              <div className="h-8 w-56 rounded-lg bg-[#E6ECE9] dark:bg-[#262B29] animate-pulse" />
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="h-32 rounded-xl bg-[#E6ECE9] dark:bg-[#262B29] animate-pulse" />
                <div className="h-32 rounded-xl bg-[#E6ECE9] dark:bg-[#262B29] animate-pulse" />
                <div className="h-32 rounded-xl bg-[#E6ECE9] dark:bg-[#262B29] animate-pulse" />
              </div>
            </div>
          ) : (
            data && (
              <>
                {effectiveActiveTab === 'overview' &&
                  (!isAdmin || hasAdminAreaAccess(data.user, 'overview')) && (
                    <OverviewView
                      data={data}
                      onNavigateTab={handleSelectTab}
                      onRefresh={fetchBootstrap}
                      onAccountCancelled={handleAccountCancelled}
                    />
                  )}

                {effectiveActiveTab === 'clients' &&
                  isAdmin &&
                  hasAdminAreaAccess(data.user, 'clients') && (
                    <InteressadosView
                      users={data.users}
                      employees={data.employees}
                      unregisteredLeads={data.unregisteredLeads ?? []}
                      inspections={data.inspections}
                      appointments={data.appointments}
                      cancellationLogs={data.cancellationLogs ?? []}
                      adminName={data.user.name}
                      clientIdsWithHistory={clientIdsWithHistory}
                      onRefresh={fetchBootstrap}
                      onScheduleForClient={(cid) => {
                        setPreselectedClientId(cid);
                        handleSelectTab('agenda');
                      }}
                    />
                  )}

                {effectiveActiveTab === 'employees' &&
                  isAdmin &&
                  hasAdminAreaAccess(data.user, 'employees') && (
                    <EmployeesView
                      employees={data.employees}
                      adminName={data.user.name}
                      currentUser={data.user}
                      toolNotes={data.toolNotes ?? []}
                      employeeMaterialNotes={data.employeeMaterialNotes ?? []}
                      initialSubTab={employeesInitialSubTab}
                      initialSubTabSeq={employeesNavSeq}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'agenda' &&
                  (!isAdmin || hasAdminAreaAccess(data.user, 'agenda')) && (
                    <AgendaView
                      userRole={data.user.role}
                      currentUserId={data.user.id}
                      currentUser={data.user}
                      appointments={data.appointments}
                      users={data.users}
                      employees={data.employees}
                      inspections={data.inspections}
                      employeeMaterialNotes={data.employeeMaterialNotes ?? []}
                      catalog={data.catalog ?? []}
                      preselectedClientId={preselectedClientId}
                      onClearPreselectedClient={() => setPreselectedClientId(null)}
                      onOpenInspection={(inspId) => {
                        setPreselectedInspectionId(inspId);
                        handleSelectTab('inspections');
                      }}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'inspections' &&
                  (!isAdmin || hasAdminAreaAccess(data.user, 'inspections')) && (
                    <InspectionsView
                      userRole={data.user.role}
                      inspections={data.inspections}
                      appointments={data.appointments}
                      materialCatalog={data.materialCatalog ?? []}
                      materialExpenses={data.materialExpenses}
                      employeeMaterialNotes={data.employeeMaterialNotes ?? []}
                      users={data.users}
                      employees={data.employees}
                      currentUser={data.user}
                      planPricingConfig={
                        data.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG
                      }
                      preselectedInspectionId={preselectedInspectionId}
                      onClearPreselectedInspection={() => setPreselectedInspectionId(null)}
                      onRefresh={fetchBootstrap}
                      onGoToPlans={() => handleSelectTab('plan')}
                      onGoToProposals={(inspId) => {
                        setPreselectedInspectionId(inspId);
                        handleSelectTab('proposals');
                      }}
                    />
                  )}

                {effectiveActiveTab === 'proposals' &&
                  isAdmin &&
                  hasAdminAreaAccess(data.user, 'proposals') && (
                    <ProposalsView
                      adminName={data.user.name}
                      inspections={data.inspections}
                      users={data.users}
                      invoices={data.invoices}
                      planPricingConfig={
                        data.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG
                      }
                      preselectedInspectionId={preselectedInspectionId}
                      onClearPreselected={() => setPreselectedInspectionId(null)}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'cancelled' &&
                  isAdmin &&
                  hasAdminAreaAccess(data.user, 'cancelled') && (
                    <CancelledClientsView
                      adminName={data.user.name}
                      users={data.users}
                      unregisteredLeads={data.unregisteredLeads ?? []}
                      cancellationLogs={data.cancellationLogs ?? []}
                      appointments={data.appointments}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'plan' && isClient && (
                  <PlanView
                    user={data.user}
                    inspections={data.inspections}
                    planPricingConfig={
                      data.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG
                    }
                    onRefresh={fetchBootstrap}
                    onGoToInspections={() => handleSelectTab('inspections')}
                    onGoToInvoices={() => handleSelectTab('invoices')}
                  />
                )}

                {effectiveActiveTab === 'requests' &&
                  (!isAdmin || hasAdminAreaAccess(data.user, 'requests')) && (
                    <CatalogAndRequestsView
                      userRole={data.user.role}
                      currentUser={data.user}
                      catalog={data.catalog}
                      serviceRequests={data.serviceRequests}
                      inspections={data.inspections}
                      appointments={data.appointments}
                      reviews={data.reviews}
                      users={data.users}
                      employees={data.employees}
                      planPricingConfig={
                        data.planPricingConfig ?? DEFAULT_PLAN_PRICING_CONFIG
                      }
                      onOpenInspection={(inspId) => {
                        setPreselectedInspectionId(inspId);
                        handleSelectTab('inspections');
                      }}
                      onOpenReviews={() => handleSelectTab('reviews')}
                      onRefresh={fetchBootstrap}
                      initialSubTab={
                        requestsNavSeq > 0
                          ? requestsInitialSubTab
                          : isAdmin && pendingReqCount > 0
                            ? 'requests'
                            : 'catalog'
                      }
                      initialSubTabSeq={requestsNavSeq}
                    />
                  )}

                {(effectiveActiveTab === 'materials' || effectiveActiveTab === 'tools') &&
                  ((isAdmin && hasAdminAreaAccess(data.user, 'materials')) || isEmployee) && (
                    <MaterialsView
                      userRole={data.user.role}
                      currentUser={data.user}
                      employees={data.employees}
                      materialCatalog={data.materialCatalog ?? []}
                      materialCategories={data.materialCategories}
                      materialExpenses={data.materialExpenses}
                      toolCatalog={data.toolCatalog ?? []}
                      toolCategories={data.toolCategories}
                      toolNotes={data.toolNotes ?? []}
                      employeeMaterialNotes={data.employeeMaterialNotes ?? []}
                      serviceRequests={data.serviceRequests}
                      appointments={data.appointments}
                      inspections={data.inspections}
                      users={data.users}
                      invoices={data.invoices}
                      initialSubTab={materialsInitialSubTab}
                      initialSubTabSeq={materialsNavSeq}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'reviews' &&
                  ((isAdmin && hasAdminAreaAccess(data.user, 'reviews')) || isClient) && (
                    <ReviewsView
                      userRole={data.user.role}
                      currentUser={data.user}
                      reviews={data.reviews}
                      serviceRequests={data.serviceRequests}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'invoices' &&
                  ((isAdmin && hasAdminAreaAccess(data.user, 'invoices')) || isClient) && (
                    <FinancialView
                      isAdmin={isAdmin}
                      currentUser={data.user}
                      users={data.users}
                      invoices={data.invoices}
                      materialExpenses={data.materialExpenses}
                      onRefresh={fetchBootstrap}
                    />
                  )}

                {effectiveActiveTab === 'reports' &&
                  isAdmin &&
                  hasAdminAreaAccess(data.user, 'reports') && (
                    <ReportsView data={data} onRefresh={fetchBootstrap} />
                  )}

                {effectiveActiveTab === 'profile' && (
                  <ProfileView
                    user={data.user}
                    isDark={isDark}
                    onSetTheme={setTheme}
                  />
                )}

                {effectiveActiveTab === 'registrations' &&
                  isAdmin &&
                  hasAdminAreaAccess(data.user, 'registrations') && (
                    <RegistrationsView
                      currentUser={data.user}
                      clients={data.users}
                      employees={data.employees}
                      admins={data.admins}
                      clientIdsWithHistory={clientIdsWithHistory}
                      onRefresh={fetchBootstrap}
                    />
                  )}
              </>
            )
          )}
        </main>
      </div>

      <TouchScrollbarRail />
      <OfflineIndicator />
    </div>
  );
}
