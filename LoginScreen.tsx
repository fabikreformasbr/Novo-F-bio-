import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crown,
  Eye,
  EyeOff,
  HardHat,
  Headphones,
  Lock,
  Mail,
  MessageCircle,
  Moon,
  Phone,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { apiFetch, setAuthToken } from '../api';
import { SUPPORT_WHATSAPP_NUMBER, toWhatsappBusinessHref } from '../constants';
import { signInWithGoogleAccount, signOutGoogleCalendar } from '../googleCalendar';
import type { AdminLevel, UserPublic, UserRole } from '../types';
import { FabikLogo } from './FabikLogo';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface LoginScreenProps {
  onLoginSuccess: (user: UserPublic) => void;
  notice?: string | null;
  onDismissNotice?: () => void;
  isDark?: boolean;
  onToggleTheme?: () => void;
}

const ROLE_OPTIONS: Array<{
  role: UserRole;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    role: 'admin',
    label: 'Acessar como Administrador',
    subtitle: 'Controle total: equipe, clientes, agenda, vistorias, planos e financeiro.',
    icon: ShieldCheck,
  },
  {
    role: 'employee',
    label: 'Acessar como Colaborador',
    subtitle: 'Atendimento em campo: agenda técnica, execução de serviços e vistorias.',
    icon: HardHat,
  },
  {
    role: 'client',
    label: 'Acesso para Cliente',
    subtitle: 'Acompanhe agendamentos, assine vistorias, solicite chamados e veja boletos.',
    icon: UserCheck,
  },
];

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  notice,
  onDismissNotice,
  isDark = false,
  onToggleTheme,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('admin');
  const [adminSubOptionsOpen, setAdminSubOptionsOpen] = useState(false);
  const [selectedAdminLevel, setSelectedAdminLevel] = useState<AdminLevel | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const activeRoleMeta =
    ROLE_OPTIONS.find((item) => item.role === selectedRole) ?? ROLE_OPTIONS[0];

  const submitLabel =
    selectedRole === 'admin' && selectedAdminLevel === 'master'
      ? 'Acessar como Diretor'
      : selectedRole === 'admin' && selectedAdminLevel === 'standard'
        ? 'Acessar como Gestor de Área'
        : activeRoleMeta.label;

  const handleRoleClick = (role: UserRole) => {
    setError(null);
    if (role === 'admin') {
      if (selectedRole === 'admin' && adminSubOptionsOpen) {
        setAdminSubOptionsOpen(false);
        setSelectedAdminLevel(null);
      } else {
        setSelectedRole('admin');
        setAdminSubOptionsOpen(true);
      }
      return;
    }
    setSelectedRole(role);
    setAdminSubOptionsOpen(false);
    setSelectedAdminLevel(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await apiFetch<{ token: string; user: UserPublic }>(
        '/api/auth/login',
        {
          method: 'POST',
          body: JSON.stringify({
            email,
            password,
            expectedRole: selectedRole,
            expectedAdminLevel: selectedRole === 'admin' ? selectedAdminLevel : null,
          }),
        },
      );
      setAuthToken(result.token);
      onLoginSuccess(result.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao autenticar.');
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setGoogleLoading(true);
    try {
      const googleAuth = await signInWithGoogleAccount();
      try {
        const result = await apiFetch<{ token: string; user: UserPublic }>(
          '/api/auth/google-login',
          {
            method: 'POST',
            body: JSON.stringify({ idToken: googleAuth.idToken }),
          },
        );
        setAuthToken(result.token);
        onLoginSuccess(result.user);
      } catch (verifyErr) {
        await signOutGoogleCalendar().catch(() => undefined);
        throw verifyErr;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Falha ao autenticar com o Google.',
      );
    } finally {
      setGoogleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAF9] dark:bg-[#161918] text-[#161918] dark:text-[#F8FAF9] flex flex-col lg:flex-row">
      {/* Painel Institucional Chumbo Escuro (#161918) */}
      <div className="bg-[#161918] text-[#F8FAF9] border-b lg:border-b-0 lg:border-r border-[#282E2B] lg:w-5/12 xl:w-1/2 p-8 lg:p-14 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <FabikLogo
              size="lg"
              showWordmark
              subtitle="App Exclusivo · Assinantes Fabik Premium"
            />
            <div className="flex items-center gap-2 shrink-0">
              {onToggleTheme && (
                <button
                  type="button"
                  onClick={onToggleTheme}
                  title={isDark ? 'Ativar Modo Claro' : 'Ativar Modo Escuro'}
                  aria-label={isDark ? 'Ativar Modo Claro' : 'Ativar Modo Escuro'}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#282E2B] bg-[#1D2220] px-2.5 text-xs font-medium text-[#F8FAF9] hover:bg-[#262B29] hover:border-[#10B981]/55 transition cursor-pointer whitespace-nowrap"
                >
                  {isDark ? (
                    <Sun className="h-3.5 w-3.5 text-[#10B981]" />
                  ) : (
                    <Moon className="h-3.5 w-3.5 text-[#10B981]" />
                  )}
                  <span>{isDark ? 'Modo Claro' : 'Modo Escuro'}</span>
                </button>
              )}
              <PWAInstallButton variant="header" />
            </div>
          </div>

          <div className="mt-10 lg:mt-16 max-w-lg">
            <div className="inline-flex items-center gap-2.5 text-[11px] font-semibold tracking-wider text-[#10B981] pb-1.5 border-b border-[#10B981]/45">
              <span>Exclusivo para Assinantes</span>
            </div>
            <h1 className="mt-4 font-display text-3xl lg:text-4xl font-bold tracking-tight text-[#F8FAF9] leading-tight [text-wrap:balance]">
              Bem-vindo ao jeito inteligente de ser dono com o plano Fabik Premium.
            </h1>
            <p className="mt-4 text-base text-[#F8FAF9]/75 leading-relaxed">
              Chega de correr atrás de orçamentos de última hora ou lidar com imprevistos no
              seu imóvel. Aqui, assinantes da Fabik Reformas contam com cuidado contínuo,
              equipe técnica especializada e controle total pelo aplicativo.
            </p>
          </div>
        </div>

        <div className="mt-10 pt-8 border-t border-[#282E2B] grid grid-cols-1 sm:grid-cols-3 gap-6 text-sm">
          <div>
            <p className="font-semibold text-[#10B981]">Prevenção que Valoriza</p>
            <p className="mt-1 text-[#F8FAF9]/75">
              Vistorias técnicas detalhadas por cômodo e acompanhamento preventivo para evitar gastos inesperados.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#10B981]">Atendimento Prioritário</p>
            <p className="mt-1 text-[#F8FAF9]/75">
              Chamados normais e emergências em elétrica, hidráulica, climatização, pintura e reparos gerais na palma da mão.
            </p>
          </div>
          <div>
            <p className="font-semibold text-[#10B981]">Plus Cashback & Controle</p>
            <p className="mt-1 text-[#F8FAF9]/75">
              Saldo de cashback que abate direto nos materiais, além de agenda integrada, assinatura digital e faturas transparentes.
            </p>
          </div>
        </div>
      </div>

      {/* Área de Login — Off-White (#F8FAF9) / Chumbo Escuro (#161918) */}
      <div className="flex-1 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-[#F8FAF9] dark:bg-[#161918]">
        <div className="w-full max-w-md space-y-6">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
              Entrar no Portal
            </h2>
            <p className="mt-1 text-sm text-[#5C6561] dark:text-[#9CA6A1]">
              Selecione o perfil de acesso e informe seu e-mail e senha cadastrados.
            </p>
          </div>

          {/* Seletor dos 3 perfis de acesso */}
          <div className="space-y-2" role="tablist" aria-label="Tipo de acesso">
            {ROLE_OPTIONS.map((opt) => {
              const Icon = opt.icon;
              const active = selectedRole === opt.role;
              const showAdminSubOptions =
                opt.role === 'admin' && active && adminSubOptionsOpen;
              return (
                <div key={opt.role} className="space-y-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={active}
                    aria-expanded={opt.role === 'admin' ? showAdminSubOptions : undefined}
                    onClick={() => handleRoleClick(opt.role)}
                    className={`w-full flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition cursor-pointer ${
                      active
                        ? 'border-[#10B981] bg-[#161918] text-[#F8FAF9] dark:bg-[#232826] shadow-xs'
                        : 'border-[#E2E7E4] bg-white text-[#161918] hover:bg-[#EEF2F0] dark:border-[#282E2B] dark:bg-[#1D2220] dark:text-[#F8FAF9] dark:hover:bg-[#262B29]'
                    }`}
                  >
                    <div
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${
                        active
                          ? 'bg-[#10B981] border-[#10B981] text-[#161918]'
                          : 'bg-[#EEF2F0] border-[#D4DDD8] text-[#059669] dark:bg-[#262B29] dark:border-[#353D3A] dark:text-[#10B981]'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold leading-tight">{opt.label}</p>
                      <p
                        className={`mt-0.5 text-xs leading-snug ${
                          active
                            ? 'text-[#F8FAF9]/75'
                            : 'text-[#5C6561] dark:text-[#9CA6A1]'
                        }`}
                      >
                        {opt.subtitle}
                      </p>
                    </div>
                    {opt.role === 'admin' && (
                      <span
                        className={`shrink-0 ${
                          active ? 'text-[#10B981]' : 'text-[#747E7A]'
                        }`}
                      >
                        {showAdminSubOptions ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </span>
                    )}
                  </button>

                  {showAdminSubOptions && (
                    <div className="rounded-xl border border-[#E2E7E4] dark:border-[#282E2B] bg-[#EEF2F0]/80 dark:bg-[#1D2220] p-2.5 space-y-2">
                      <p className="px-0.5 text-[11px] font-semibold tracking-wide text-[#047857] dark:text-[#10B981]">
                        Selecione a opção de Administrador
                      </p>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAdminLevel('master');
                            setError(null);
                          }}
                          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition cursor-pointer ${
                            selectedAdminLevel === 'master'
                              ? 'border-[#10B981] bg-[#161918] text-[#F8FAF9] dark:bg-[#262B29] shadow-xs'
                              : 'border-[#E2E7E4] bg-white text-[#161918] hover:border-[#10B981]/50 dark:border-[#282E2B] dark:bg-[#161918] dark:text-[#F8FAF9] dark:hover:border-[#10B981]/50'
                          }`}
                        >
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              selectedAdminLevel === 'master'
                                ? 'bg-[#10B981] text-[#161918]'
                                : 'bg-[#EEF2F0] text-[#059669] dark:bg-[#262B29] dark:text-[#10B981]'
                            }`}
                          >
                            <Crown className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold leading-tight">Diretor</p>
                            <p
                              className={`text-[10px] leading-tight mt-0.5 ${
                                selectedAdminLevel === 'master'
                                  ? 'text-[#F8FAF9]/75'
                                  : 'text-[#5C6561] dark:text-[#9CA6A1]'
                              }`}
                            >
                              Controle geral
                            </p>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAdminLevel('standard');
                            setError(null);
                          }}
                          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-left transition cursor-pointer ${
                            selectedAdminLevel === 'standard'
                              ? 'border-[#10B981] bg-[#161918] text-[#F8FAF9] dark:bg-[#262B29] shadow-xs'
                              : 'border-[#E2E7E4] bg-white text-[#161918] hover:border-[#10B981]/50 dark:border-[#282E2B] dark:bg-[#161918] dark:text-[#F8FAF9] dark:hover:border-[#10B981]/50'
                          }`}
                        >
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              selectedAdminLevel === 'standard'
                                ? 'bg-[#10B981] text-[#161918]'
                                : 'bg-[#EEF2F0] text-[#059669] dark:bg-[#262B29] dark:text-[#10B981]'
                            }`}
                          >
                            <ShieldCheck className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-xs font-bold leading-tight">Gestor de Área</p>
                            <p
                              className={`text-[10px] leading-tight mt-0.5 ${
                                selectedAdminLevel === 'standard'
                                  ? 'text-[#F8FAF9]/75'
                                  : 'text-[#5C6561] dark:text-[#9CA6A1]'
                              }`}
                            >
                              Gestão setorial
                            </p>
                          </div>
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {notice && (
            <div
              role="status"
              className="flex items-start justify-between gap-2.5 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-3 text-sm text-emerald-900 dark:text-emerald-200"
            >
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#059669] dark:text-[#10B981]" />
                <span>{notice}</span>
              </div>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="text-emerald-700 dark:text-emerald-300 hover:text-emerald-950 cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-sm font-medium text-[#232826] dark:text-[#D5DDD9]"
              >
                E-mail cadastrado
              </label>
              <div className="relative mt-1.5">
                <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#059669] dark:text-[#10B981]" />
                <input
                  id="login-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="seu@email.com"
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] py-2.5 pl-10 pr-3.5 text-sm text-[#161918] dark:text-[#F8FAF9] placeholder:text-[#747E7A] focus:border-[#10B981] dark:focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/25"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-sm font-medium text-[#232826] dark:text-[#D5DDD9]"
              >
                Senha
              </label>
              <div className="relative mt-1.5">
                <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#059669] dark:text-[#10B981]" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full rounded-lg border border-[#D4DDD8] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] py-2.5 pl-10 pr-10 text-sm text-[#161918] dark:text-[#F8FAF9] placeholder:text-[#747E7A] focus:border-[#10B981] dark:focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#10B981]/25"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#747E7A] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
                  aria-label="Alternar visibilidade da senha"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading || googleLoading}
              className="w-full rounded-lg bg-[#10B981] hover:bg-[#059669] px-4 py-3 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] shadow-xs transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? 'Entrando...' : submitLabel}
            </button>
          </form>

          <div className="space-y-2.5">
            <div className="relative flex items-center py-0.5">
              <div className="grow border-t border-[#E2E7E4] dark:border-[#282E2B]" />
              <span className="mx-3 text-[11px] font-semibold uppercase tracking-wider text-[#747E7A]">
                ou
              </span>
              <div className="grow border-t border-[#E2E7E4] dark:border-[#282E2B]" />
            </div>

            <GoogleSignInButton
              fullWidth
              disabled={loading || googleLoading}
              label={googleLoading ? 'Validando conta Google...' : 'Entrar com Google'}
              onClick={() => void handleGoogleLogin()}
            />

            <p className="text-center text-[11px] text-[#5C6561] dark:text-[#9CA6A1] leading-relaxed">
              Somente e-mails já cadastrados pelo Administrador podem entrar com o Google (já conecta seu Google Agenda automaticamente).
            </p>
          </div>

          <div className="pt-2 space-y-3">
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] px-4 py-2.5 text-sm font-semibold text-[#161918] dark:text-[#F8FAF9] transition hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
            >
              <Headphones className="h-4 w-4 text-[#059669] dark:text-[#10B981]" />
              <span>Suporte Fabik Reformas</span>
            </button>

            <p className="text-center text-xs text-[#5C6561] dark:text-[#9CA6A1] leading-relaxed">
              Se você esqueceu a senha, entre em contato no suporte da{' '}
              <strong className="text-[#161918] dark:text-[#F8FAF9]">Fabik Reformas</strong> no número{' '}
              <strong className="font-mono-num text-[#047857] dark:text-[#10B981]">31 98294-7285</strong>.
            </p>
          </div>
        </div>
      </div>

      {supportOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setSupportOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E2E7E4] dark:border-[#282E2B] bg-white dark:bg-[#1D2220] p-6 shadow-xl space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#E2E7E4] dark:border-[#282E2B] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#161918] border border-[#10B981]/50 text-[#10B981]">
                  <Headphones className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-bold text-[#161918] dark:text-[#F8FAF9]">
                    Suporte Fabik Reformas
                  </h3>
                  <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                    Canais oficiais de atendimento
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="rounded-lg p-1.5 text-[#747E7A] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] hover:text-[#161918] dark:hover:text-[#F8FAF9] cursor-pointer"
                aria-label="Fechar suporte"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 text-sm">
              <a
                href="mailto:fabikreformas@gmail.com"
                className="flex items-center gap-3 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5 hover:bg-[#EEF2F0] dark:hover:bg-[#353D3A] transition"
              >
                <Mail className="h-4 w-4 text-[#059669] dark:text-[#10B981] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">E-mail</p>
                  <p className="font-medium text-[#161918] dark:text-[#F8FAF9] truncate">
                    fabikreformas@gmail.com
                  </p>
                </div>
              </a>

              <a
                href="tel:+5531988384631"
                className="flex items-center gap-3 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5 hover:bg-[#EEF2F0] dark:hover:bg-[#353D3A] transition"
              >
                <Phone className="h-4 w-4 text-[#059669] dark:text-[#10B981] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">Telefone</p>
                  <p className="font-mono-num font-semibold text-[#161918] dark:text-[#F8FAF9]">
                    (31) 98838-4631
                  </p>
                </div>
              </a>

              <div className="flex items-center gap-3 rounded-lg border border-[#E2E7E4] dark:border-[#282E2B] bg-[#F8FAF9] dark:bg-[#262B29] px-3.5 py-2.5">
                <Building2 className="h-4 w-4 text-[#059669] dark:text-[#10B981] shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-[#5C6561] dark:text-[#9CA6A1]">
                    CNPJ da Empresa
                  </p>
                  <p className="font-mono-num font-semibold text-[#161918] dark:text-[#F8FAF9]">
                    53.849.339/0001-23
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-2 border-t border-[#E2E7E4] dark:border-[#282E2B]">
              <a
                href={toWhatsappBusinessHref(
                  SUPPORT_WHATSAPP_NUMBER,
                  'Olá! Preciso de suporte para acessar o Portal Fabik Premium.',
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#10B981] hover:bg-[#059669] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] transition"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Chamar no WhatsApp Business</span>
              </a>
              <button
                type="button"
                onClick={() => setSupportOpen(false)}
                className="rounded-lg border border-[#D4DDD8] dark:border-[#282E2B] px-4 py-2.5 text-sm font-semibold text-[#232826] dark:text-[#F8FAF9] hover:bg-[#EEF2F0] dark:hover:bg-[#262B29] cursor-pointer"
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
