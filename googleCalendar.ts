import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../firebase-applet-config.json';
import { DEFAULT_SERVICE_DURATION_MINUTES } from './constants';
import type { Appointment } from './types';

export const SCOPES = ['https://www.googleapis.com/auth/calendar.events'] as const;

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
for (const scope of SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'select_account' });

// Cache the OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedAccessToken: string | null = null;
let isSigningIn = false;

export function getCachedGoogleCalendarToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentGoogleCalendarUser(): User | null {
  return auth.currentUser;
}

export function clearCachedGoogleCalendarToken(): void {
  cachedAccessToken = null;
}

export function initGoogleCalendarAuth(
  onAuthChange?: (user: User | null, accessToken: string | null) => void,
): () => void {
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
      onAuthChange?.(null, null);
      return;
    }
    if (cachedAccessToken) {
      onAuthChange?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthChange?.(user, null);
    }
  });
}

function mapGoogleAuthError(err: unknown): Error {
  const code =
    typeof err === 'object' && err && 'code' in err ? String((err as { code?: string }).code) : '';
  const rawMsg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
    return new Error('Janela de login do Google fechada antes de concluir.');
  }
  if (code === 'auth/popup-blocked') {
    return new Error(
      'O navegador bloqueou a janela de login do Google. Clique novamente no botão para permitir.',
    );
  }
  if (code === 'auth/unauthorized-domain') {
    return new Error(
      `O domínio "${window.location.hostname}" não está autorizado no Firebase Authentication. Adicione-o em Firebase Console > Authentication > Configurações > Domínios autorizados.`,
    );
  }
  if (code === 'auth/operation-not-allowed') {
    return new Error(
      'O login com Google não está ativado no Firebase Authentication do projeto.',
    );
  }
  if (rawMsg.includes('access_denied') || code === 'auth/oauth-denied') {
    return new Error(
      'Acesso bloqueado pelo Google: o aplicativo está em modo de teste na Tela de Permissão OAuth do Google Cloud Console. Adicione o e-mail em "Usuários de teste" ou publique o app em produção.',
    );
  }
  return err instanceof Error
    ? err
    : new Error('Erro ao autenticar com o Google.');
}

export async function signInWithGoogleAccount(): Promise<{
  user: User;
  accessToken: string | null;
  idToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const idToken = await result.user.getIdToken();
    const accessToken = credential?.accessToken ?? null;
    if (accessToken) {
      cachedAccessToken = accessToken;
    }
    return {
      user: result.user,
      accessToken,
      idToken,
    };
  } catch (err) {
    throw mapGoogleAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function signInWithGoogleCalendar(): Promise<{
  user: User;
  accessToken: string;
  idToken: string;
}> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error(
        'Não foi possível obter a autorização do Google Agenda. Marque a permissão de agenda na tela do Google e tente novamente.',
      );
    }
    const idToken = await result.user.getIdToken();
    cachedAccessToken = credential.accessToken;
    return {
      user: result.user,
      accessToken: cachedAccessToken,
      idToken,
    };
  } catch (err) {
    throw mapGoogleAuthError(err);
  } finally {
    isSigningIn = false;
  }
}

export async function signOutGoogleCalendar(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}

function formatOffsetIsoDateTime(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  const seconds = pad(date.getSeconds());

  const offsetMinutes = -date.getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absOffset = Math.abs(offsetMinutes);
  const offHours = pad(Math.floor(absOffset / 60));
  const offMins = pad(absOffset % 60);

  return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}${sign}${offHours}:${offMins}`;
}

export function buildGoogleCalendarEventPayload(apt: {
  title: string;
  type: string;
  date: string;
  time: string;
  durationMinutes?: number;
  address?: string;
  protocol?: string;
  clientName?: string;
  notes?: string;
  assignedEmployeeNames?: string[];
  status?: string;
}) {
  const [yStr, mStr, dStr] = (apt.date || '').split('-');
  const [hStr, minStr] = (apt.time || '10:00').split(':');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const hour = Number(hStr);
  const minute = Number(minStr);

  const startDate =
    Number.isFinite(year) &&
    Number.isFinite(month) &&
    Number.isFinite(day) &&
    Number.isFinite(hour) &&
    Number.isFinite(minute)
      ? new Date(year, month - 1, day, hour, minute, 0, 0)
      : new Date();

  const duration = Math.max(
    15,
    Math.min(1440, Math.round(apt.durationMinutes || DEFAULT_SERVICE_DURATION_MINUTES)),
  );
  const endDate = new Date(startDate.getTime() + duration * 60_000);
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Sao_Paulo';

  const summary =
    apt.type && apt.type !== apt.title
      ? `${apt.title} (${apt.type})`
      : apt.title || apt.type || 'Compromisso Fabik Reformas';

  const descParts: string[] = [];
  if (apt.type) descParts.push(`Categoria: ${apt.type}`);
  if (apt.clientName) descParts.push(`Contato / Cliente: ${apt.clientName}`);
  if (apt.protocol) descParts.push(`Protocolo: ${apt.protocol}`);
  if (apt.assignedEmployeeNames && apt.assignedEmployeeNames.length > 0) {
    descParts.push(`Equipe: ${apt.assignedEmployeeNames.join(', ')}`);
  }
  if (apt.status) descParts.push(`Status: ${apt.status}`);
  if (apt.notes) descParts.push(`Observações: ${apt.notes}`);
  descParts.push('Agendado pelo Portal Fabik Reformas');

  return {
    summary,
    location: apt.address?.trim() || undefined,
    description: descParts.join('\n'),
    start: {
      dateTime: formatOffsetIsoDateTime(startDate),
      timeZone,
    },
    end: {
      dateTime: formatOffsetIsoDateTime(endDate),
      timeZone,
    },
    reminders: {
      useDefault: true,
    },
  };
}

export async function syncAppointmentWithGoogleCalendar(params: {
  appointment: Appointment;
  accessToken: string;
  existingEventId?: string;
}): Promise<{ eventId: string; htmlLink: string; updated: boolean }> {
  const { appointment, accessToken, existingEventId } = params;
  const payload = buildGoogleCalendarEventPayload(appointment);

  const callApi = async (url: string, method: 'POST' | 'PATCH') => {
    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    if (res.status === 401) {
      cachedAccessToken = null;
      throw new Error(
        'Sua sessão do Google expirou. Clique em "Entrar com Google" e tente novamente.',
      );
    }

    return res;
  };

  if (existingEventId) {
    const patchRes = await callApi(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(
        existingEventId,
      )}`,
      'PATCH',
    );
    if (patchRes.ok) {
      const data = (await patchRes.json()) as { id?: string; htmlLink?: string };
      return {
        eventId: data.id || existingEventId,
        htmlLink: data.htmlLink || 'https://calendar.google.com',
        updated: true,
      };
    }
    if (patchRes.status !== 404 && patchRes.status !== 410) {
      const errBody = (await patchRes.json().catch(() => null)) as
        | { error?: { message?: string } }
        | null;
      throw new Error(
        errBody?.error?.message || 'Não foi possível atualizar o evento no Google Agenda.',
      );
    }
  }

  const createRes = await callApi(
    'https://www.googleapis.com/calendar/v3/calendars/primary/events',
    'POST',
  );
  if (!createRes.ok) {
    const errBody = (await createRes.json().catch(() => null)) as
      | { error?: { message?: string } }
      | null;
    throw new Error(
      errBody?.error?.message || 'Não foi possível criar o evento no Google Agenda.',
    );
  }
  const created = (await createRes.json()) as { id?: string; htmlLink?: string };
  return {
    eventId: created.id || '',
    htmlLink: created.htmlLink || 'https://calendar.google.com',
    updated: false,
  };
}
