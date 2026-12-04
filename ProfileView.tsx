import React, { useState } from 'react';
import { CheckCircle2, KeyRound, Mail, MapPin, Moon, Phone, Sun, User } from 'lucide-react';
import { apiFetch } from '../api';
import {
  getAdminRoleDisplayLabel,
  getAreaActionLabel,
  getAreaLabel,
  getEffectiveAreaActionsForUser,
  isAreaManagerUser,
} from '../utils/adminPermissions';
import type { UserPublic } from '../types';

interface ProfileViewProps {
  user: UserPublic;
  isDark?: boolean;
  onSetTheme?: (mode: 'light' | 'dark') => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  isDark = false,
  onSetTheme,
}) => {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.trim().length < 6) {
      setError('A nova senha deve ter no mínimo 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('A confirmação da nova senha não confere.');
      return;
    }

    setSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Senha atualizada com sucesso. Utilize a nova senha nos próximos acessos.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar senha.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-2xl font-bold text-[#161918] dark:text-[#F8FAF9]">
          Meu Perfil e Alterar Senha
        </h2>
        <p className="mt-1 text-sm text-[#4B5450] dark:text-[#BCC7C2]">
          Consulte seus dados cadastrais, escolha entre Modo Claro ou Modo Escuro e atualize sua senha de acesso.
        </p>
      </div>

      {onSetTheme && (
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#161918] dark:text-[#F8FAF9]">
              Aparência do Aplicativo
            </h3>
            <p className="mt-0.5 text-xs text-[#5C6561] dark:text-[#9CA6A1]">
              Escolha o tema visual de sua preferência. Sua escolha fica salva neste aparelho.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onSetTheme('light')}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                !isDark
                  ? 'bg-[#10B981] text-[#161918] border-[#059669]'
                  : 'bg-[#F8FAF9] dark:bg-[#262B29] text-[#161918] dark:text-[#D5DDD9] border-[#E2E7E4] dark:border-[#353D3A] hover:bg-[#EEF2F0] dark:hover:bg-[#353D3A]'
              }`}
            >
              <Sun className={`h-4 w-4 ${!isDark ? 'text-[#161918]' : 'text-[#10B981]'}`} />
              <span>Modo Claro</span>
            </button>
            <button
              type="button"
              onClick={() => onSetTheme('dark')}
              className={`inline-flex items-center gap-2 rounded-lg border px-3.5 py-2 text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                isDark
                  ? 'bg-[#10B981] text-[#161918] border-[#059669]'
                  : 'bg-[#F8FAF9] dark:bg-[#262B29] text-[#161918] dark:text-[#D5DDD9] border-[#E2E7E4] dark:border-[#353D3A] hover:bg-[#EEF2F0] dark:hover:bg-[#353D3A]'
              }`}
            >
              <Moon className={`h-4 w-4 ${isDark ? 'text-[#161918]' : 'text-[#059669] dark:text-[#10B981]'}`} />
              <span>Modo Escuro</span>
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#161918] dark:bg-[#262B29] text-[#10B981]">
                <User className="h-5 w-5" />
              </div>
              <div>
                <h3 className="font-semibold text-[#161918] dark:text-[#F8FAF9]">{user.name}</h3>
                <p className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">
                  {user.role === 'admin'
                    ? `${getAdminRoleDisplayLabel(user)} · Fabik Premium`
                    : user.status}
                </p>
              </div>
            </div>
          </div>

          <dl className="space-y-3 text-sm">
            <div className="flex items-start gap-2.5">
              <Mail className="mt-0.5 h-4 w-4 shrink-0 text-[#747E7A] dark:text-[#747E7A]" />
              <div>
                <dt className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">E-mail de Acesso</dt>
                <dd className="font-medium text-[#161918] dark:text-[#F8FAF9]">{user.email}</dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#747E7A] dark:text-[#747E7A]" />
              <div>
                <dt className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">WhatsApp</dt>
                <dd className="font-medium text-[#161918] dark:text-[#F8FAF9] font-mono-num">{user.whatsapp}</dd>
              </div>
            </div>

            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#747E7A] dark:text-[#747E7A]" />
              <div>
                <dt className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">Endereço Cadastrado</dt>
                <dd className="font-medium text-[#161918] dark:text-[#F8FAF9]">{user.address}</dd>
              </div>
            </div>

            {user.documentNumber && (
              <div className="pt-2 border-t border-[#EEF2F0] dark:border-[#262B29]">
                <dt className="text-xs text-[#5C6561] dark:text-[#9CA6A1]">{user.documentType ?? 'Documento'}</dt>
                <dd className="font-medium text-[#161918] dark:text-[#F8FAF9] font-mono-num">
                  {user.documentNumber}
                </dd>
              </div>
            )}

            {isAreaManagerUser(user) && (
              <div className="pt-3 border-t border-[#EEF2F0] dark:border-[#262B29] space-y-2 text-xs">
                <div>
                  <dt className="text-[#5C6561] dark:text-[#9CA6A1]">Área de Atuação</dt>
                  <dd className="font-semibold text-[#161918] dark:text-[#F8FAF9]">
                    {user.areaName || 'Área Personalizada'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5C6561] dark:text-[#9CA6A1]">Áreas Liberadas</dt>
                  <dd className="font-medium text-[#222725] dark:text-[#EEF2F0]">
                    {(user.allowedAreas ?? []).length > 0
                      ? (user.allowedAreas ?? []).map(getAreaLabel).join(' · ')
                      : 'Nenhuma'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[#5C6561] dark:text-[#9CA6A1]">Funções Permitidas</dt>
                  <dd className="font-medium text-[#222725] dark:text-[#EEF2F0]">
                    {getEffectiveAreaActionsForUser(user).length > 0
                      ? getEffectiveAreaActionsForUser(user).map(getAreaActionLabel).join(' · ')
                      : 'Somente consulta nas áreas liberadas'}
                  </dd>
                </div>
              </div>
            )}
          </dl>
        </div>

        <form
          onSubmit={handleChangePassword}
          className="rounded-xl border border-[#E2E7E4] dark:border-[#262B29] bg-[#FFFFFF] dark:bg-[#1D2220] p-6 space-y-4"
        >
          <div className="flex items-center gap-2 border-b border-[#EEF2F0] dark:border-[#262B29] pb-4">
            <KeyRound className="h-5 w-5 text-[#161918] dark:text-[#F8FAF9]" />
            <h3 className="font-semibold text-[#161918] dark:text-[#F8FAF9]">Alterar Senha de Acesso</h3>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/35 px-3.5 py-2.5 text-sm text-red-800 dark:text-red-300">
              {error}
            </div>
          )}

          {success && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 dark:border-emerald-800/60 bg-emerald-50 dark:bg-emerald-950/35 px-3.5 py-2.5 text-sm text-emerald-800 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
              Senha Atual
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Digite sua senha atual"
              className="mt-1.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#161918]/20 dark:focus:ring-[#10B981]/25"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
              Nova Senha (mínimo 6 caracteres)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Digite a nova senha"
              className="mt-1.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#161918]/20 dark:focus:ring-[#10B981]/25"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-[#262B29] dark:text-[#D5DDD9]">
              Confirmar Nova Senha
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repita a nova senha"
              className="mt-1.5 w-full rounded-lg border border-[#D4DDD8] dark:border-[#353D3A] px-3.5 py-2.5 text-sm focus:border-[#161918] dark:focus:border-[#10B981] focus:outline-none focus:ring-2 focus:ring-[#161918]/20 dark:focus:ring-[#10B981]/25"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="w-full rounded-lg bg-[#10B981] px-4 py-2.5 text-sm font-bold text-[#161918] hover:text-[#F8FAF9] border border-[#059669] transition hover:bg-[#059669] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Salvando...' : 'Atualizar Senha'}
          </button>
        </form>
      </div>
    </div>
  );
};
