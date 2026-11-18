import { initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/spreadsheets',
];

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);

function createGoogleProvider(): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  SCOPES.forEach((scope) => provider.addScope(scope));
  provider.setCustomParameters({
    prompt: 'select_account',
  });
  return provider;
}

const REDIRECT_PENDING_KEY = 'empmc_auth_redirect_pending';
const REDIRECT_RETURN_TAB_KEY = 'empmc_auth_return_tab';

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let pendingSignIn: Promise<{ user: User; accessToken: string }> | null = null;

export function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function consumeAuthReturnTab(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const pending = sessionStorage.getItem(REDIRECT_PENDING_KEY);
    const tab = sessionStorage.getItem(REDIRECT_RETURN_TAB_KEY);
    if (pending === '1' && tab) {
      sessionStorage.removeItem(REDIRECT_RETURN_TAB_KEY);
      return tab;
    }
    return null;
  } catch {
    return null;
  }
}

export class GoogleAuthCancelledError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.name = 'GoogleAuthCancelledError';
    this.code = code;
  }
}

function formatFirebaseAuthError(error: unknown, elapsedMs?: number): Error {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code || '')
      : '';
  const message = error instanceof Error ? error.message : String(error || '');

  if (code === 'auth/popup-closed-by-user' || message.includes('auth/popup-closed-by-user')) {
    if (typeof elapsedMs === 'number' && elapsedMs < 1500) {
      return new GoogleAuthCancelledError(
        'A janela de login do Google foi fechada automaticamente pelo navegador ou pela pré-visualização antes de carregar. Verifique bloqueadores de pop-up/extensões ou abra o aplicativo em uma nova aba.',
        'auth/popup-closed-by-user'
      );
    }
    return new GoogleAuthCancelledError(
      'Login não concluído: a janela do Google foi fechada antes de finalizar. Ao entrar, conclua todas as etapas (inclusive "Avançado > Acessar" se aparecer aviso de app em teste).',
      'auth/popup-closed-by-user'
    );
  }
  if (code === 'auth/popup-blocked' || message.includes('auth/popup-blocked')) {
    return new GoogleAuthCancelledError(
      'O navegador bloqueou o pop-up de login do Google. Libere pop-ups para este endereço ou use o login na mesma aba.',
      'auth/popup-blocked'
    );
  }
  if (
    code === 'auth/cancelled-popup-request' ||
    message.includes('auth/cancelled-popup-request')
  ) {
    return new GoogleAuthCancelledError(
      'Solicitação de login substituída. Aguarde e clique novamente em "Sign in with Google".',
      'auth/cancelled-popup-request'
    );
  }
  if (code === 'auth/unauthorized-domain' || message.includes('auth/unauthorized-domain')) {
    return new Error(
      'Este domínio não está autorizado nas configurações de autenticação do projeto.'
    );
  }
  if (
    code === 'auth/network-request-failed' ||
    message.includes('auth/network-request-failed')
  ) {
    return new Error(
      'Falha de rede ao conectar com o Google. Verifique sua conexão e tente novamente.'
    );
  }
  return error instanceof Error ? error : new Error('Falha ao conectar conta Google.');
}

export function initAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void,
  onAuthError?: (err: Error) => void
) {
  let wasRedirectPending = false;
  try {
    wasRedirectPending = sessionStorage.getItem(REDIRECT_PENDING_KEY) === '1';
    if (wasRedirectPending) {
      sessionStorage.removeItem(REDIRECT_PENDING_KEY);
    }
  } catch {
    wasRedirectPending = false;
  }

  getRedirectResult(auth)
    .then((result) => {
      if (!result) {
        if (wasRedirectPending) {
          onAuthError?.(
            new Error(
              'O login na mesma aba foi bloqueado pelo armazenamento entre domínios do navegador. Tente novamente pelo pop-up (liberando pop-ups para este endereço) ou habilite cookies de terceiros temporariamente.'
            )
          );
        }
        return;
      }
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (credential?.accessToken) {
        cachedAccessToken = credential.accessToken;
        onAuthSuccess?.(result.user, cachedAccessToken);
      } else if (wasRedirectPending) {
        onAuthError?.(
          new Error(
            'Não foi possível obter o token de acesso após o redirecionamento. Tente autenticar via pop-up.'
          )
        );
      }
    })
    .catch((err) => {
      onAuthError?.(formatFirebaseAuthError(err));
    });

  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
}

export async function googleSignIn(): Promise<{ user: User; accessToken: string }> {
  if (pendingSignIn) return pendingSignIn;

  pendingSignIn = (async () => {
    const startedAt = Date.now();
    try {
      isSigningIn = true;
      const provider = createGoogleProvider();
      const result = await signInWithPopup(auth, provider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      if (!credential?.accessToken) {
        throw new Error('Não foi possível obter o token de acesso do Google.');
      }
      cachedAccessToken = credential.accessToken;
      return { user: result.user, accessToken: cachedAccessToken };
    } catch (error) {
      throw formatFirebaseAuthError(error, Date.now() - startedAt);
    } finally {
      isSigningIn = false;
      pendingSignIn = null;
    }
  })();

  return pendingSignIn;
}

export async function googleSignInWithRedirect(): Promise<void> {
  if (isRunningInIframe()) {
    throw new Error(
      'O redirecionamento direto não funciona dentro de quadros incorporados. Abra o aplicativo em uma nova aba primeiro.'
    );
  }
  try {
    sessionStorage.setItem(REDIRECT_PENDING_KEY, '1');
    sessionStorage.setItem(REDIRECT_RETURN_TAB_KEY, 'workspace');
  } catch {
    // ignore storage errors
  }
  const provider = createGoogleProvider();
  await signInWithRedirect(auth, provider);
}

export async function getAccessToken(): Promise<string | null> {
  return cachedAccessToken;
}

export async function logout(): Promise<void> {
  cachedAccessToken = null;
  await auth.signOut();
}
