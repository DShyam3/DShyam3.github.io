import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef, ReactNode } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { setClientTelemetryAuth } from '@/integrations/supabase/api-usage-fetch';
import { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { flushPublicQueryPersistence } from '@/lib/query-cache-persistence';
import { endReadSession } from '@/integrations/supabase/write-tracking-fetch';
import { resetLoads } from '@/lib/load-metrics';
import { forgetAll } from '@/lib/remember';
import { toast } from 'sonner';
import { askAgain } from '@/lib/ask-again';
import { mfaStepRequired } from '@/lib/auth-aal';

interface AuthContextType {
    isAdmin: boolean;
    confirmedAdmin: boolean;
    isAuthLoading: boolean;
    ownerId: string | null;
    /** Whether the database has said who this is. Until it has, `isAdmin` false does not mean a visitor. */
    ownerCheck: 'answered' | 'retrying' | 'failed';
    /** Asks again, after `failed`. */
    recheckOwner: () => void;
    /** True while a password-only session waits for its authenticator code. */
    mfaRequired: boolean;
    /** 'needs-code': the password was right, but a second factor is still to be presented. */
    login: (password: string) => Promise<'signed-in' | 'needs-code' | 'failed'>;
    /** False for a wrong code or any error; success arrives through the auth listener. */
    verifyCode: (code: string) => Promise<boolean>;
    /** False when the sign-out failed and the session is still stored. */
    logout: () => Promise<boolean>;
    session: Session | null;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// The address the password box signs in as, and nothing more.
//
// This site has one password field rather than an email and a password, so the
// client has to supply an address to `signInWithPassword`. It is a convenience,
// not a permission: administrator identity lives in `public.admin_users` and is
// decided by `public.is_admin()`. Pointing this at a test account (see
// `.env.example`) is how a local stack signs in as one. No fallback: a fork
// without this set signs in as no one rather than as the original owner.
const LOGIN_EMAIL = import.meta.env.VITE_ADMIN_EMAIL;

// A hung `is_admin` call would otherwise hold every protected route on its
// loading state until the browser gave up on the request.
const ADMIN_CHECK_TIMEOUT_MS = 8000;
/** How long to wait before each further try, when there is no earlier answer to keep. */
const ADMIN_CHECK_WAITS_MS = [1000, 4000];

// The database's last yes, kept on this device so an offline reload still
// renders the owner's Watchlist controls: with no network the saved session
// can be neither refreshed nor asked. Like the answer it stands for, it only
// decides what renders -- an edit made offline waits in offline-edits.ts
// until a real session sends it, and the database checks it then. It grants
// nothing the stored session does not already: it is cleared on every
// SIGNED_OUT, which is also when that session leaves storage, and whenever
// the database answers no. It names the user it was given for: another
// user's session never inherits it.
const OFFLINE_ADMIN_KEY = 'admin-answer';
const storedAdmin = () => {
    try {
        return localStorage.getItem(OFFLINE_ADMIN_KEY);
    } catch {
        return null;
    }
};
const storeAdmin = (userId: string | null) => {
    try {
        if (userId) localStorage.setItem(OFFLINE_ADMIN_KEY, userId);
        else localStorage.removeItem(OFFLINE_ADMIN_KEY);
    } catch {
        // Storage refused (private mode, quota): an offline reload shows the visitor's page.
    }
};
/** With no user to name (an expired session offline), the stored session is the one it was given for. */
const offlineAdmin = (userId?: string) => {
    if (navigator.onLine) return false;
    const held = storedAdmin();
    return held !== null && (userId === undefined || held === userId);
};

export const AuthProvider = ({ children }: { children: ReactNode }) => {
    const queryClient = useQueryClient();
    const [verifiedOwner, setVerifiedOwner] = useState<string | null>(() => offlineAdmin() ? storedAdmin() : null);
    const [confirmedAdmin, setConfirmedAdmin] = useState(false);
    const [isAuthLoading, setIsAuthLoading] = useState(true);
    const [session, setSession] = useState<Session | null>(null);
    const ownerId = session && session.user.id !== verifiedOwner ? null : verifiedOwner;
    const isAdmin = ownerId !== null;
    const [mfaRequired, setMfaRequired] = useState(false);
    const [ownerCheck, setOwnerCheck] = useState<AuthContextType['ownerCheck']>('answered');
    const recheck = useRef(() => {});
    const recheckOwner = useCallback(() => recheck.current(), []);

    useEffect(() => {
        // Ask the database rather than compare the email ourselves. The client
        // used to test the session's address against a literal, which was a
        // second copy of the rule `is_admin()` enforces -- and a copy that
        // could drift, showing admin controls to someone every write would
        // then be refused for. One source of truth, queried.
        let generation = 0;
        // The last answer the database gave, and for whom. Every token
        // refresh re-asks; one dropped request on a refresh used to take the
        // admin controls away mid-session.
        let lastAnswer: { userId: string; admin: boolean } | null = null;
        let wasAdmin = false;

        const resolveAdmin = async (session: Session | null) => {
            const current = ++generation;
            if (!session) {
                lastAnswer = null;
                // Offline, an expired session is reported as none until it can be refreshed.
                return { current, admin: offlineAdmin(), answered: true };
            }
            const userId = session.user.id;
            // The answer to keep if asking fails; without one, there is nothing to show but "could not check".
            const held = () => lastAnswer?.userId === userId ? lastAnswer.admin : offlineAdmin(userId) || null;
            const answer = await askAgain(
                () => supabase.rpc('is_admin').abortSignal(AbortSignal.timeout(ADMIN_CHECK_TIMEOUT_MS)),
                ADMIN_CHECK_WAITS_MS,
                () => current === generation && held() === null,
                (message) => {
                    console.error('Could not resolve admin status:', message);
                    if (current !== generation || held() !== null) return;
                    // Public pages carry on as for a visitor; the owner's pages wait (NotOwner).
                    setOwnerCheck('retrying');
                    setIsAuthLoading(false);
                },
            );
            if (!answer) {
                // A failure is not a grant. The same user keeps the answer
                // they already had; anyone else is denied. Either way this
                // only decides what renders -- the database refuses the write
                // regardless of what the UI shows.
                return { current, admin: held() ?? false, answered: held() !== null };
            }
            if (current !== generation) return { current, admin: false, answered: false };
            lastAnswer = { userId, admin: answer.data === true };
            storeAdmin(lastAnswer.admin ? userId : null);
            return { current, admin: lastAnswer.admin, answered: true };
        };

        // INITIAL_SESSION resolves the saved session before protected routes
        // decide whether to redirect. One subscription also avoids a stale
        // getSession response overwriting a newer sign-in or sign-out event.
        const {
            data: { subscription },
        } = supabase.auth.onAuthStateChange((event, session) => {
            // The query cache lives for the tab (`gcTime: Infinity`), so rows
            // read as admin would otherwise outlast the session that could
            // read them. Covers expiry as well as the sign-out button.
            if (event === 'SIGNED_OUT') {
                setVerifiedOwner(null);
                setConfirmedAdmin(false);
                wasAdmin = false;
                endReadSession();
                resetLoads();
                forgetAll();
                queryClient.clear();
                storeAdmin(null);
                // Immediately overwrite IndexedDB so rating-derived Discover
                // pages (`discovery-source` / `discovery-person`) never outlast sign-out.
                void flushPublicQueryPersistence(queryClient, { force: true });
            }
            setSession(session);
            // Read off the session itself, never by calling back into
            // `supabase.auth` from this callback, which can deadlock.
            setMfaRequired(mfaStepRequired(session));
            const settle = ({ current, admin, answered }: Awaited<ReturnType<typeof resolveAdmin>>) => {
                // A sign-out that lands while an earlier check is still in
                // flight must win. Without this the resolved older answer
                // could restore admin state after the session had gone.
                if (current !== generation) return;
                setConfirmedAdmin(!!session && lastAnswer?.userId === session.user.id && lastAnswer.admin);
                setVerifiedOwner(admin ? session?.user.id ?? storedAdmin() : null);
                // Umami's own switch: the address of a draft is its title, and the owner is no visitor. It stays on this
                // device after signing out.
                if (admin) try { localStorage.setItem('umami.disabled', '1'); } catch { /* Storage is off. */ }
                // A list read before signing in has no drafts in it.
                if (admin && !wasAdmin) void queryClient.invalidateQueries({ queryKey: ['thoughts'] });
                wasAdmin = admin;
                setOwnerCheck(answered ? 'answered' : 'failed');
                if (!answered) {
                    toast.error('Could not check that this is you', {
                        id: 'owner-check',
                        description: 'You are still signed in, but your own controls are hidden.',
                        action: { label: 'Try again', onClick: () => recheck.current() },
                    });
                }
                setIsAuthLoading(false);
            };
            recheck.current = () => {
                setOwnerCheck('retrying');
                void resolveAdmin(session).then(settle);
            };
            void resolveAdmin(session).then(settle);
        });

        return () => subscription.unsubscribe();
    }, [queryClient]);

    const login = useCallback(async (password: string): Promise<'signed-in' | 'needs-code' | 'failed'> => {
        if (!LOGIN_EMAIL) {
            console.error('Login failed: sign-in is not configured (VITE_ADMIN_EMAIL is unset).');
            return 'failed';
        }
        try {
            const { data, error } = await supabase.auth.signInWithPassword({
                email: LOGIN_EMAIL,
                password: password,
            });

            if (error) {
                console.error('Login failed:', error.message);
                return 'failed';
            }
            // A right password is only the first step once a factor exists.
            // Asked of the returned session, as the listener does, so the page
            // can move to the code step without waiting on a render.
            return mfaStepRequired(data.session) ? 'needs-code' : 'signed-in';
        } catch (error) {
            console.error('Login error:', error);
            return 'failed';
        }
    }, []);

    const verifyCode = useCallback(async (code: string): Promise<boolean> => {
        try {
            const { data: factors, error: listError } = await supabase.auth.mfa.listFactors();
            if (listError) {
                console.error('Could not list authentication factors:', listError.message);
                return false;
            }
            const factor = factors.totp[0];
            if (!factor) {
                // The stored session still lists a factor the server no
                // longer has -- the recovery path deletes the row from SQL.
                // A refresh fetches the current user, and the listener then
                // drops the code step rather than refusing every code.
                console.error('Code check failed: no verified authenticator is enrolled.');
                await supabase.auth.refreshSession();
                return false;
            }
            const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code });
            if (error) {
                console.error('Code check failed:', error.message);
                return false;
            }
            // Admin state is deliberately not set here. A verified code makes
            // auth-js emit a session with an aal2 token, and the listener
            // above asks `is_admin` about that one.
            return true;
        } catch (error) {
            console.error('Code check error:', error);
            return false;
        }
    }, []);

    const logout = useCallback(async (): Promise<boolean> => {
        const { error } = await supabase.auth.signOut();
        if (error) {
            console.error('Sign-out failed:', error.message);
            // If the session was already removed locally despite the server error, clear state
            const { data } = await supabase.auth.getSession();
            if (!data.session) {
                forgetAll();
                setVerifiedOwner(null);
                setSession(null);
                setMfaRequired(false);
                return true;
            }
            return false;
        }
        setVerifiedOwner(null);
        setSession(null);
        setMfaRequired(false);
        return true;
    }, []);

    useEffect(() => {
        // Wait for the first admin answer: telemetry holds page-start counts until then.
        if (isAuthLoading) return;
        setClientTelemetryAuth(isAdmin, session?.access_token ?? null);
    }, [isAdmin, isAuthLoading, session?.access_token]);

    const value = useMemo(
        () => ({ isAdmin, confirmedAdmin, isAuthLoading, ownerId, ownerCheck, recheckOwner, mfaRequired, login, verifyCode, logout, session }),
        [isAdmin, confirmedAdmin, isAuthLoading, ownerId, ownerCheck, recheckOwner, mfaRequired, login, verifyCode, logout, session],
    );

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
