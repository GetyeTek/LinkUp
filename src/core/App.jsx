import React, { useState, useEffect, useRef } from 'react';
import { supabase, PlatformProvider } from '@linkup-platform/sdk-core';
import Auth from './Auth.jsx';
// Modules & Sub-Apps
import Home from './Home.jsx';
import Profile from './Profile.jsx';
import ActivityHub from './ActivityHub.jsx';
import { lazy, Suspense } from 'react';
import OnboardingGate from './components/OnboardingGate.jsx';
import UpdatePasswordGate from './components/UpdatePasswordGate.jsx';
import MironChat from './MironChat.jsx';
import MironLiveSession from './components/MironLiveSession.jsx';
import BottomNavigation from './components/BottomNavigation.jsx';
import PremiumUpgradeOverlay from './components/PremiumUpgradeOverlay.jsx';
import SupportAboutOverlay from './components/SupportAboutOverlay.jsx';
import { completeTelegramOidc, extractTelegramOidcCallback, TG_OIDC_CTX_KEY } from './utils/telegramOidc.js';
import { useGlobalSwipe, telemetry, syncDeviceSession, heartbeatDeviceLease, claimDeviceLease, getDeviceId, translations } from '@linkup-platform/sdk-core';

const Discover = lazy(() => import('@linkup/gibi-news'));
const Study = lazy(() => import('@linkup/heaven-academy'));
const Connect = lazy(() => import('@linkup/squad'));

const PW_RECOVERY_LOCK_KEY = 'linkup_pw_recovery_lock';
const PW_RECOVERY_MAX_AGE_MS = 30 * 60 * 1000;

const readInitialRecoveryTokenHash = () => {
  try {
    const params = new URLSearchParams(window.location.search);
    const type = params.get('type');
    const tokenHash = params.get('token_hash');
    if (type === 'recovery' && tokenHash) return tokenHash;
  } catch (e) {}
  return null;
};

const readRecoveryLockState = () => {
  try {
    const raw = localStorage.getItem(PW_RECOVERY_LOCK_KEY);
    if (!raw) return 'none';
    const parsed = JSON.parse(raw);
    if (parsed?.ts && Date.now() - parsed.ts < PW_RECOVERY_MAX_AGE_MS) return 'active';
    return 'expired';
  } catch (e) {
    return 'none';
  }
};

const clearRecoveryUrlParams = () => {
  try {
    const url = new URL(window.location.href);
    let changed = false;
    for (const key of ['token_hash', 'type']) {
      if (url.searchParams.has(key)) {
        url.searchParams.delete(key);
        changed = true;
      }
    }
    if (changed) {
      const nextSearch = url.searchParams.toString();
      const cleanUrl = `${url.origin}${url.pathname}${nextSearch ? `?${nextSearch}` : ''}${url.hash}`;
      window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
    }
  } catch (e) {}
};

const App = () => {
  
  const [session, setSession] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [isProfileLoaded, setIsProfileLoaded] = useState(false);
  const [recoveryTokenHash, setRecoveryTokenHash] = useState(() => readInitialRecoveryTokenHash());
  const [requiresPasswordReset, setRequiresPasswordReset] = useState(() => readRecoveryLockState() === 'active');
  const [activeTab, setActiveTab] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.has('squad') || params.has('sq') || params.has('invite')) ? 'connect' : 'home';
  });
  const [visitedTabs, setVisitedTabs] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const initial = (params.has('squad') || params.has('sq') || params.has('invite')) ? 'connect' : 'home';
    return new Set([initial]);
  });
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [showOfflineBanner, setShowOfflineBanner] = useState(!navigator.onLine);
  const [unreadCount, setUnreadCount] = useState(0);
  const [connectUnreadCount, setConnectUnreadCount] = useState(0);
  const [prefetchedConversations, setPrefetchedConversations] = useState(null);
  const [routePayload, setRoutePayload] = useState(null);
  const [isMironLive, setIsMironLive] = useState(false);
  const [isMironSheetOpen, setIsMironSheetOpen] = useState(true);
  const [mironLiveBook, setMironLiveBook] = useState(null);
  const [mironFromBook, setMironFromBook] = useState(false);
  const [mironFromQuest, setMironFromQuest] = useState(false);
  const [mironRestoreNonce, setMironRestoreNonce] = useState(0);
  const [mironDeepLink, setMironDeepLink] = useState(null);
  const [liveStudySessions, setLiveStudySessions] = useState([]);
  const [liveSessionsLoading, setLiveSessionsLoading] = useState(true);
  const hasActiveLive = liveStudySessions.length > 0;
  const [theme, setThemeState] = useState(localStorage.getItem('linkup_theme') || 'dark');
  const [language, setLanguageState] = useState(localStorage.getItem('linkup_language') || 'en');
  const mironAvatarUrl = "https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/avatars/Miron/20260706_101739.png";

  // Multi-Device & Anti-Sharing Guard States
  const [primaryTransferPrompt, setPrimaryTransferPrompt] = useState(null);
  const [leaseConflict, setLeaseConflict] = useState(null);
  const isDeviceSeatedRef = useRef(false);
  const isSyncingDeviceRef = useRef(false);
  const lastDeviceSyncAtRef = useRef(0);
  const justMarkedReadAtRef = useRef(0);
  const [tgOidcModal, setTgOidcModal] = useState(null);
  const handledTgStateRef = useRef(null);
  const recoveryTokenHashRef = useRef(recoveryTokenHash);
  const requiresPasswordResetRef = useRef(requiresPasswordReset);
  const bootstrapSessionRef = useRef(null);

  useEffect(() => {
    recoveryTokenHashRef.current = recoveryTokenHash;
  }, [recoveryTokenHash]);

  useEffect(() => {
    requiresPasswordResetRef.current = requiresPasswordReset;
  }, [requiresPasswordReset]);

  const setRecoveryLock = () => {
    try {
      localStorage.setItem(PW_RECOVERY_LOCK_KEY, JSON.stringify({ ts: Date.now() }));
    } catch (e) {}
    requiresPasswordResetRef.current = true;
    setRequiresPasswordReset(true);
  };

  const clearRecoveryLock = () => {
    try {
      localStorage.removeItem(PW_RECOVERY_LOCK_KEY);
    } catch (e) {}
    requiresPasswordResetRef.current = false;
    setRequiresPasswordReset(false);
  };

  const handleRecoverySessionVerified = () => {
    setRecoveryLock();
    recoveryTokenHashRef.current = null;
    setRecoveryTokenHash(null);
    clearRecoveryUrlParams();
  };

  const handlePasswordResetComplete = async () => {
    clearRecoveryLock();
    recoveryTokenHashRef.current = null;
    setRecoveryTokenHash(null);
    clearRecoveryUrlParams();
    try {
      const { data: { session: activeSession } } = await supabase.auth.getSession();
      if (activeSession) {
        setSession(activeSession);
        if (bootstrapSessionRef.current) {
          bootstrapSessionRef.current(activeSession);
        }
      }
    } catch (e) {}
  };

  const handlePasswordResetCancel = async () => {
    clearRecoveryLock();
    recoveryTokenHashRef.current = null;
    setRecoveryTokenHash(null);
    clearRecoveryUrlParams();
    if (session) {
      await supabase.auth.signOut();
    }
  };

  const handleDeviceSync = async (forceTransfer = false) => {
      if (!forceTransfer && (isSyncingDeviceRef.current || Date.now() - lastDeviceSyncAtRef.current < 5000)) {
          return;
      }
      isSyncingDeviceRef.current = true;
      try {
          console.groupCollapsed(`🔍 [Diagnostic:DeviceGuard] Syncing Device Session`);
          console.log("Device ID:", getDeviceId());
          console.log("Auth Session User:", session?.user?.id);
          const syncRes = await syncDeviceSession(forceTransfer);
          console.log("Sync Response:", syncRes);
          console.groupEnd();

          lastDeviceSyncAtRef.current = Date.now();
          if (syncRes?.status === 'requires_primary_confirmation') {
              isDeviceSeatedRef.current = false;
              setPrimaryTransferPrompt(syncRes.current_primary_name);
          } else if (syncRes?.status === 'registered' || syncRes?.status === 'active' || syncRes?.status === 'replaced_secondary' || syncRes?.status === 'transferred_primary') {
              isDeviceSeatedRef.current = true;
              setPrimaryTransferPrompt(null);
          }
      } catch (e) {
          console.warn('[DeviceGuard] Seat sync warning:', e.message);
          console.groupEnd();
      } finally {
          isSyncingDeviceRef.current = false;
      }
  };

      // --- VIDEO TOUR STATE ---
      const [isVideoTourActive, setIsVideoTourActive] = useState(false);
      const [isVideoLoading, setIsVideoLoading] = useState(false);
      const [videoError, setVideoError] = useState(false);

      useEffect(() => {
          const handlePlayVideo = () => {
              setIsVideoTourActive(true);
              setIsVideoLoading(true);
          };
          window.addEventListener('tour:play-video', handlePlayVideo);
          return () => window.removeEventListener('tour:play-video', handlePlayVideo);
      }, []);

      useEffect(() => {
          document.documentElement.className = `theme-${theme}`;
      }, [theme]);

      useEffect(() => {
          document.documentElement.lang = language;
          document.body.classList.toggle('lang-am', language === 'am');
      }, [language]);

      const setTheme = async (newTheme) => {
          setThemeState(newTheme);
          localStorage.setItem('linkup_theme', newTheme);
          if (session?.user?.id) {
              await supabase.from('profiles').update({ theme: newTheme }).eq('id', session.user.id);
          }
      };

      const toggleTheme = async () => {
          const next = theme === 'dark' ? 'light' : 'dark';
          setTheme(next);
      };

      const changeLanguage = async (newLang) => {
          setLanguageState(newLang);
          localStorage.setItem('linkup_language', newLang);
          if (session?.user?.id) {
              await supabase.from('profiles').update({ language: newLang }).eq('id', session.user.id);
          }
      };

      const t = (key, sexOrFallback = null, fallback = '') => {
          const lang = language || 'en';
          const dict = translations[lang] || translations['en'] || {};
          let val = dict[key];
          if (val && typeof val === 'object') {
              const userSex = typeof sexOrFallback === 'string' && (sexOrFallback === 'male' || sexOrFallback === 'female') 
                  ? sexOrFallback 
                  : (userProfile?.sex || 'polite');
              return val[userSex] || val['polite'] || val['male'] || fallback || key;
          }
          if (typeof val === 'string') return val;
          if (typeof sexOrFallback === 'string' && sexOrFallback !== 'male' && sexOrFallback !== 'female') return sexOrFallback;
          return fallback || key;
      };

        useEffect(() => {
    const handleOpenLive = (e) => {
      const incomingBook = e?.detail?.book || null;
      const incomingFromBook = Boolean(e?.detail?.fromBook);
      const incomingFromQuest = Boolean(e?.detail?.fromQuest);
      const incomingItem = e?.detail?.item || null;
      setMironFromBook(incomingFromBook);
      setMironFromQuest(incomingFromQuest);
      setMironLiveBook(prevBook => {
        if (incomingBook && prevBook?.id && incomingBook.id === prevBook.id) {
          return prevBook;
        }
        return incomingBook;
      });
      if (incomingItem) {
        setMironDeepLink(incomingItem);
      }
      setIsMironSheetOpen(true);
      setIsMironLive(true);
      setMironRestoreNonce(n => n + 1);
    };
    const handleBookClosed = () => {
      setIsMironSheetOpen(prevOpen => {
        if (!prevOpen) {
          setIsMironLive(false);
          setMironLiveBook(null);
          setMironFromBook(false);
        }
        return prevOpen;
      });
    };
    window.addEventListener('miron:open-live-session', handleOpenLive);
    window.addEventListener('miron:book-reader-closed', handleBookClosed);
    return () => {
      window.removeEventListener('miron:open-live-session', handleOpenLive);
      window.removeEventListener('miron:book-reader-closed', handleBookClosed);
    };
  }, []);

  useEffect(() => {
    setVisitedTabs(prev => {
      if (prev.has(activeTab)) return prev;
      const next = new Set(prev);
      next.add(activeTab);
      return next;
    });
  }, [activeTab]);

  useEffect(() => {
    if (!session?.user?.id) return;
    let isMounted = true;
    let debounceTimer = null;
    let pendingRefresh = false;

    const checkLiveSessions = async () => {
      if (document.visibilityState === 'hidden') {
        pendingRefresh = true;
        return;
      }
      pendingRefresh = false;
      try {
        const { data } = await supabase.rpc('get_live_study_sessions', { req_user_id: session.user.id });
        if (isMounted) {
          setLiveStudySessions(Array.isArray(data) ? data : []);
          setLiveSessionsLoading(false);
        }
      } catch (e) {
        if (isMounted) {
          setLiveStudySessions([]);
          setLiveSessionsLoading(false);
        }
      }
    };
    checkLiveSessions();

    const triggerDebounced = () => {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(checkLiveSessions, 800);
    };

    const handleVisChange = () => {
      if (document.visibilityState === 'visible' && pendingRefresh) {
        checkLiveSessions();
      }
    };
    document.addEventListener('visibilitychange', handleVisChange);

    const liveChannel = supabase.channel('global_live_stage_indicator')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_study_sessions' }, triggerDebounced)
      .subscribe();

    return () => {
      isMounted = false;
      clearTimeout(debounceTimer);
      document.removeEventListener('visibilitychange', handleVisChange);
      supabase.removeChannel(liveChannel);
    };
  }, [session?.user?.id]);

  useEffect(() => {
    const handleOnline = () => { 
        setIsOffline(false); 
        setTimeout(() => setShowOfflineBanner(false), 3000); 
    };
    const handleOffline = () => { 
        setIsOffline(true); 
        setShowOfflineBanner(true); 
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Global Tab Navigation Listener
  useEffect(() => {
    const handleNav = (e) => {
        setActiveTab(e.detail.tab);
        telemetry.switchFeature(e.detail.tab);
        if (e.detail.payload) setRoutePayload(e.detail.payload);
        setIsMironOpen(false);
    };
    window.addEventListener('navigate-tab', handleNav);
    return () => window.removeEventListener('navigate-tab', handleNav);
  }, []);

  // Swipe Engine State Decoupled
  const { handleTouchStart, handleTouchMove, handleTouchEnd } = useGlobalSwipe(activeTab, setActiveTab);
  // Handle Telegram OIDC Callback when already signed in (Verification / Linking)
  useEffect(() => {
    if (isCheckingAuth || !session?.user?.id) return;
    const params = new URLSearchParams(window.location.search);
    const oidcCallback = extractTelegramOidcCallback(params);
    if (!oidcCallback || handledTgStateRef.current === oidcCallback.state) return;

    handledTgStateRef.current = oidcCallback.state;
    const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
    window.history.replaceState({ path: cleanUrl }, '', cleanUrl);

    let savedCtx = null;
    try {
      const rawCtx = sessionStorage.getItem(TG_OIDC_CTX_KEY);
      if (rawCtx) savedCtx = JSON.parse(rawCtx);
      sessionStorage.removeItem(TG_OIDC_CTX_KEY);
    } catch (e) {}

    if (savedCtx?.returnTab) {
      setActiveTab(savedCtx.returnTab);
    }

    if (oidcCallback.error) {
      setTgOidcModal({
        loading: false,
        isSuccess: false,
        title: t('app_tg_cancelled_title', 'Telegram Verification Cancelled'),
        message: oidcCallback.errorDescription || t('app_tg_cancelled_msg', 'You cancelled the Telegram confirmation prompt.')
      });
      return;
    }

    setTgOidcModal({
      loading: true,
      title: t('app_tg_verifying_title', 'Verifying Telegram...'),
      message: t('app_tg_verifying_msg', 'Confirming your identity and syncing your profile.')
    });

    completeTelegramOidc({ code: oidcCallback.code, state: oidcCallback.state })
      .then(async (res) => {
        if (res.mode === 'login') {
          if (res.token_hash) {
            const { error: otpError } = await supabase.auth.verifyOtp({ token_hash: res.token_hash, type: 'magiclink' });
            if (!otpError) {
              setTgOidcModal(null);
              return;
            }
          }
          if (res.action_link) {
            window.location.href = res.action_link;
            return;
          }
        }

        const { data: freshProfile } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', session.user.id)
          .maybeSingle();

        if (freshProfile) {
          setUserProfile(freshProfile);
        }

        setTgOidcModal({
          loading: false,
          isSuccess: true,
          title: t('app_tg_verified_title', 'Telegram Verified!'),
          message: t('app_tg_verified_msg', 'Your Telegram account and phone number are now securely linked to LinkUp.')
        });
      })
      .catch((err) => {
        const msg = err?.message || t('app_tg_failed_title', 'Failed to verify Telegram.');
        let friendlyTitle = t('app_tg_failed_title', 'Verification Failed');
        let friendlyMsg = msg;

        if (msg.includes('PHONE_ALREADY_TAKEN')) {
          friendlyTitle = t('app_tg_phone_taken_title', 'Phone Number Already Linked');
          friendlyMsg = t('app_tg_phone_taken_msg', 'This phone number is already verified on another active LinkUp account and cannot be bound to multiple accounts.');
        } else if (msg.includes('TARGET_ALREADY_LINKED')) {
          friendlyTitle = t('app_tg_target_taken_title', 'Account Already Linked');
          friendlyMsg = t('app_tg_target_taken_msg', 'This web account is already linked to a different Telegram profile.');
        } else if (msg.includes('PHONE_PERMISSION_REQUIRED')) {
          friendlyTitle = t('app_tg_perm_title', 'Phone Permission Needed');
          friendlyMsg = t('app_tg_perm_msg', "Please tap Allow for phone number sharing on Telegram's confirmation screen to complete verification.");
        } else if (msg.startsWith('REAL_ACCOUNT_EXISTS:')) {
          const masked = msg.split('REAL_ACCOUNT_EXISTS:')[1] || '';
          friendlyTitle = t('app_tg_exists_title', 'Account Already Exists');
          friendlyMsg = t('app_tg_exists_msg', 'Your Telegram is already linked to an active account ({email}). Please sign into that account directly to protect your academic records.').replace('{email}', masked);
        }

        setTgOidcModal({
          loading: false,
          isSuccess: false,
          title: friendlyTitle,
          message: friendlyMsg
        });
      });
  }, [isCheckingAuth, session?.user?.id]);

  useEffect(() => {
    // 0. Conduit OAuth Popup Interceptor
    const handleMessage = (e) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'CONDUIT_OAUTH_TOKEN' && e.data.hash) {
        const hashParams = new URLSearchParams(e.data.hash.substring(1));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          if (hashParams.get('type') === 'recovery') {
            setRecoveryLock();
          }
          supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken
          });
        }
      }
    };
    window.addEventListener('message', handleMessage);

    // Legacy fallback for parent window hash (just in case)
    try {
      if (window.IS_CONDUIT_PREVIEW && window.parent && window.parent.location.hash.includes('access_token')) {
        const hashParams = new URLSearchParams(window.parent.location.hash.substring(1));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        const type = hashParams.get('type');
        
        if (accessToken && refreshToken) {
          supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
          
          // Manually intercept the recovery flag since Supabase listener can't see the parent URL
          if (type === 'recovery') {
            setRecoveryLock();
          }
          
          // Clear the hash from the IDE URL bar so it doesn't trigger again on reload
          window.parent.history.replaceState(null, '', window.parent.location.pathname + window.parent.location.search);
        }
      }
    } catch (e) {}

        const fetchProfile = async (userId, retries = 3) => {
          if (!navigator.onLine) {
              setTimeout(() => fetchProfile(userId, retries), 2000);
              return;
          }

          try {
              const { data: { session: currentSession } } = await supabase.auth.getSession();
              const nowSec = Math.floor(Date.now() / 1000);
              const expSec = currentSession?.expires_at || 0;
              const isTokenExpired = expSec > 0 && expSec < nowSec;

              console.group(`🔍 [Diagnostic:Auth] Audit for User: ${userId} (Attempt ${4 - retries}/4)`);
              console.log("1. Local Clock (ISO):", new Date().toISOString(), "Unix:", Date.now());
              console.log("2. Window Origin:", window.location.origin, "Href:", window.location.href);
              console.log("3. Current Session ID:", currentSession?.user?.id);
              console.log("4. User Email:", currentSession?.user?.email);
              console.log("5. JWT Expires At:", expSec ? new Date(expSec * 1000).toISOString() : 'None', `(Expired: ${isTokenExpired})`);
              console.log("6. Bearer Token Snippet:", currentSession?.access_token ? `${currentSession.access_token.slice(0, 16)}...${currentSession.access_token.slice(-12)}` : 'MISSING');

              const profileQuery = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
              
              console.log("7. PostgREST HTTP Status:", profileQuery.status, profileQuery.statusText);
              console.log("8. PostgREST Error:", profileQuery.error);
              console.log("9. PostgREST Data:", profileQuery.data);
              console.groupEnd();

              if (profileQuery.error) {
                  const errorMsg = profileQuery.error.message || '';
                  const isAuthRejection = profileQuery.status === 401 ||
                      profileQuery.error.code === 'PGRST301' ||
                      /jwt|token|unauthorized|expired|invalid/i.test(errorMsg);

                  if (isAuthRejection) {
                      console.warn("[Platform] ⚠️ Auth token expired or rejected. Attempting single refresh...");
                      try {
                          const { data: refreshRes, error: refreshErr } = await supabase.auth.refreshSession();
                          if (!refreshErr && refreshRes?.session) {
                              console.log("[Platform] ✅ Session refreshed successfully. Retrying profile fetch...");
                              return fetchProfile(userId, retries - 1);
                          }
                      } catch (e) {}

                      console.warn("[Platform] 🚪 Session expired and cannot be restored. Ejecting to login screen.");
                      await supabase.auth.signOut();
                      setSession(null);
                      setUserProfile(null);
                      setIsProfileLoaded(false);
                      setIsCheckingAuth(false);
                      return;
                  }

                  if (retries > 0) {
                      console.warn(`[Platform] Transient error fetching profile. Retrying (${retries} left)...`, errorMsg);
                      setTimeout(() => fetchProfile(userId, retries - 1), 2000);
                  } else {
                      console.error("[Platform] Profile fetch retries exhausted. Ejecting to Auth.");
                      await supabase.auth.signOut();
                      setSession(null);
                      setUserProfile(null);
                      setIsProfileLoaded(false);
                      setIsCheckingAuth(false);
                  }
                  return;
              }

              if (profileQuery.data) {
                  setUserProfile(profileQuery.data);
                  if (profileQuery.data.theme && profileQuery.data.theme !== theme) {
                      setTheme(profileQuery.data.theme);
                      localStorage.setItem('linkup_theme', profileQuery.data.theme);
                  }
                  setIsProfileLoaded(true);
              } else if (retries > 0) {
                  if (isTokenExpired || retries === 1) {
                      console.log("[Diagnostic:Auth] 🔄 Refreshing Supabase session before next attempt...");
                      const { error: refreshErr } = await supabase.auth.refreshSession();
                      if (refreshErr) {
                          console.warn("[Platform] Refresh failed. Session invalid, logging out.", refreshErr.message);
                          await supabase.auth.signOut();
                          setSession(null);
                          setUserProfile(null);
                          setIsProfileLoaded(false);
                          setIsCheckingAuth(false);
                          return;
                      }
                  }
                  setTimeout(() => fetchProfile(userId, retries - 1), 1200);
              } else {
                  console.error("🚨 [Platform] User profile not found after retries. Ejecting to Auth.");
                  await supabase.auth.signOut();
                  setSession(null);
                  setUserProfile(null);
                  setIsProfileLoaded(false);
                  setIsCheckingAuth(false);
              }
          } catch (err) {
              console.error("[Platform] Critical fetch error", err);
              if (retries > 0) {
                  setTimeout(() => fetchProfile(userId, retries - 1), 2000);
              } else {
                  await supabase.auth.signOut();
                  setSession(null);
                  setUserProfile(null);
                  setIsProfileLoaded(false);
                  setIsCheckingAuth(false);
              }
          }
        };

    const updateLastSeen = async () => {
      if (document.visibilityState === 'hidden') return;
      const { data: { session } } = await supabase.auth.getSession();
      if (session) {
        await supabase.from('profiles').update({ last_seen_at: new Date().toISOString() }).eq('id', session.user.id);
      }
    };

    const fetchNotificationsCount = async (userId) => {
        const { count } = await supabase.from('notifications')
            .select('*', { count: 'exact', head: true })
            .eq('user_id', userId)
            .eq('is_read', false);
        setUnreadCount(count || 0);
    };

    const fetchInitialConnectUnread = async (userId) => {
        try {
            const { data, error } = await supabase.rpc('get_user_conversations', { req_user_id: userId });
            if (!error && Array.isArray(data)) {
                setPrefetchedConversations(data);
                const total = data.reduce((sum, c) => sum + (Number(c.unread_count) || 0), 0);
                setConnectUnreadCount(total);
            }
        } catch (e) {}
    };

    const resolveReferralStorage = (sessionObj) => {
        const refUsername = localStorage.getItem('linkup_ref');
        if (sessionObj && refUsername) {
            supabase.rpc('register_referral', { referrer_username: refUsername }).then(() => {
                localStorage.removeItem('linkup_ref');
            });
        }
    };

    const checkDailyStreak = (userId) => {
        if (!userId) return;
        try {
            const todayAddis = new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Addis_Ababa' });
            const streakKey = `linkup_streak_${userId}`;
            if (localStorage.getItem(streakKey) === todayAddis) return;
            supabase.rpc('update_user_streak').then(({ error }) => {
                if (!error) {
                    try { localStorage.setItem(streakKey, todayAddis); } catch (e) {}
                } else {
                    console.error("Streak init failed:", error);
                }
            });
        } catch (e) {}
    };

    let bootstrappedUserId = null;

    const runBootstrap = async (activeSession) => {
      if (!activeSession?.user?.id) return;
      if (bootstrappedUserId === activeSession.user.id) return;
      bootstrappedUserId = activeSession.user.id;
      telemetry.init();
      resolveReferralStorage(activeSession);
      checkDailyStreak(activeSession.user.id);
      fetchProfile(activeSession.user.id);
      updateLastSeen();
      fetchNotificationsCount(activeSession.user.id);
      fetchInitialConnectUnread(activeSession.user.id);
      await handleDeviceSync(false);
    };
    bootstrapSessionRef.current = runBootstrap;

    // 1. Check active session on load & sync device seat
    supabase.auth.getSession().then(async ({ data: { session } }) => {
      const lockState = readRecoveryLockState();
      if (lockState === 'expired' && !recoveryTokenHashRef.current) {
        clearRecoveryLock();
        if (session) {
          await supabase.auth.signOut();
          setSession(null);
          setIsCheckingAuth(false);
          return;
        }
      }

      setSession(session);
      if (session && !recoveryTokenHashRef.current && !requiresPasswordResetRef.current) {
        await runBootstrap(session);
      }
      setIsCheckingAuth(false);
    });

    // Sync last seen every 5 minutes only while tab is visible
    const presenceInterval = setInterval(() => {
      updateLastSeen();
    }, 300000);

    // 2. Listen for login/logout events in realtime
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      if (_event === 'PASSWORD_RECOVERY') {
        setRecoveryLock();
        return;
      }
      if (session) {
        if (recoveryTokenHashRef.current || requiresPasswordResetRef.current) {
          return;
        }
        if ((_event === 'INITIAL_SESSION' || _event === 'SIGNED_IN') && bootstrappedUserId === session.user.id) {
          return;
        }
        if (_event === 'TOKEN_REFRESHED') {
          return;
        }
        runBootstrap(session);
      } else {
        bootstrappedUserId = null;
        if (!recoveryTokenHashRef.current) {
          clearRecoveryLock();
        }
        setConnectUnreadCount(0);
        setPrefetchedConversations(null);
        setUserProfile(null);
        setIsProfileLoaded(false);
        isDeviceSeatedRef.current = false;
        setPrimaryTransferPrompt(null);
        setLeaseConflict(null);
      }
    });

    return () => {
      subscription.unsubscribe();
      window.removeEventListener('message', handleMessage);
      clearInterval(presenceInterval);
    };
  }, []);

  // Realtime Notifications & Profile Sync Listener
  useEffect(() => {
      if (!session?.user?.id) return;
      let notifDebounce = null;
      const notifChannel = supabase.channel('global_notifications')
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` }, (payload) => {
            if (!payload.new?.is_read) {
                setUnreadCount(prev => prev + 1);
            }
            if (payload.new?.title) {
                setLiveNotifToast(payload.new);
                if (liveNotifTimerRef.current) clearTimeout(liveNotifTimerRef.current);
                liveNotifTimerRef.current = setTimeout(() => setLiveNotifToast(null), 4500);
            }
        })
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'notifications', filter: `user_id=eq.${session.user.id}` }, () => {
            if (Date.now() - justMarkedReadAtRef.current < 5000) return;
            clearTimeout(notifDebounce);
            notifDebounce = setTimeout(() => {
                supabase.from('notifications').select('*', { count: 'exact', head: true }).eq('user_id', session.user.id).eq('is_read', false)
                    .then(({ count }) => setUnreadCount(count || 0));
            }, 1500);
        })
        .subscribe();

      const profileChannel = supabase.channel(`live_profile_sync_${session.user.id}`)
        .on('postgres_changes', { 
            event: 'UPDATE', 
            schema: 'public', 
            table: 'profiles', 
            filter: `id=eq.${session.user.id}` 
        }, (payload) => {
            setUserProfile(prev => ({ ...prev, ...payload.new }));
        }).subscribe();

      return () => {
          clearTimeout(notifDebounce);
          if (liveNotifTimerRef.current) clearTimeout(liveNotifTimerRef.current);
          supabase.removeChannel(notifChannel);
          supabase.removeChannel(profileChannel);
      };
  }, [session?.user?.id]);

  // Active Device Concurrency & Heartbeat Guardian (Visibility-Aware Anti-Freelord Loop)
  useEffect(() => {
      if (!session?.user?.id) return;

      const runHeartbeat = async () => {
          if (!isDeviceSeatedRef.current || document.visibilityState === 'hidden') return;

          try {
              const res = await heartbeatDeviceLease();
              if (res?.status === 'evicted') {
                  isDeviceSeatedRef.current = false;
                  await supabase.auth.signOut();
              } else if (res?.status === 'lease_conflict') {
                  setLeaseConflict(res.holder_name);
              } else if (res?.status === 'ok') {
                  setLeaseConflict(null);
              }
          } catch (e) {
              // Graceful network fault tolerance
          }
      };

      const handleVisibilityReturn = () => {
          if (document.visibilityState === 'visible') {
              runHeartbeat();
          }
      };

      const timer = setInterval(runHeartbeat, 35000);
      document.addEventListener('visibilitychange', handleVisibilityReturn);
      return () => {
          clearInterval(timer);
          document.removeEventListener('visibilitychange', handleVisibilityReturn);
      };
  }, [session?.user?.id]);

  // 3. BACKGROUND PREFETCHING (The Enterprise Secret)
  // Silently downloads the Micro-Frontend modules into RAM 3 seconds after the user logs in.
  // This eliminates the network delay on slow connections while maintaining architectural separation.
  useEffect(() => {
    if (!session) return;
    
    const prefetchTimer = setTimeout(() => {
      console.log("%c[Platform:Shell] Initiating federated module prefetch sequence...", "color: #888;");
      import('@linkup/gibi-news').catch(() => {});
      import('@linkup/heaven-academy').catch(() => {});
      import('@linkup/squad').catch(() => {});
    }, 3000);
    
    return () => clearTimeout(prefetchTimer);
  }, [session]);

  const [isActivityOpen, setIsActivityOpen] = useState(false);
  const [liveNotifToast, setLiveNotifToast] = useState(null);
  const liveNotifTimerRef = useRef(null);
  const [isPremiumOpen, setIsPremiumOpen] = useState(false);
  const [isSupportOpen, setIsSupportOpen] = useState(false);
  const [isMironOpen, setIsMironOpen] = useState(false);
  const [hasOpenedMiron, setHasOpenedMiron] = useState(false);
  const [mironContext, setMironContext] = useState(null);

  useEffect(() => {
    if (isMironOpen) setHasOpenedMiron(true);
  }, [isMironOpen]);

  useEffect(() => {
    const handleOpenPremium = () => setIsPremiumOpen(true);
    const handleOpenSupport = () => setIsSupportOpen(true);

    window.addEventListener('open-premium-modal', handleOpenPremium);
    window.addEventListener('open-support-modal', handleOpenSupport);

    return () => {
      window.removeEventListener('open-premium-modal', handleOpenPremium);
      window.removeEventListener('open-support-modal', handleOpenSupport);
    };
  }, []);

  useEffect(() => {
    const handleGlobalMironRequest = (e) => {
      const text = e.detail?.text || null;
      const autoSend = e.detail?.autoSend ?? true;
      const preloadedHistory = e.detail?.preloadedHistory || null;
      const title = e.detail?.title || null;
      const courseCode = e.detail?.courseCode || null;
      setMironContext({ text, autoSend, preloadedHistory, title, courseCode, key: Date.now() });
      setIsMironOpen(true);
    };
    window.addEventListener('open-full-miron-chat', handleGlobalMironRequest);
    return () => window.removeEventListener('open-full-miron-chat', handleGlobalMironRequest);
  }, []);

  const handleTabChange = (newTab) => {
    setActiveTab(newTab);
    setIsMironOpen(false);
  };
  
  const Fallback = () => (
    <div style={{ height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#42d7b8', flexDirection: 'column', gap: '1rem' }}>
      <i className="fas fa-circle-notch fa-spin" style={{ fontSize: '2rem' }}></i>
      <div style={{ fontFamily: 'Roboto Mono, monospace', fontSize: '0.9rem', letterSpacing: '2px' }}>{t('app_loading_module', 'LOADING MODULE')}</div>
    </div>
  );

  const renderContent = () => {
    return (
      <>
        {(visitedTabs.has('home') || activeTab === 'home') && (
          <div style={{ display: activeTab === 'home' ? 'flex' : 'none', height: '100%', width: '100%', flexDirection: 'column' }}>
            <Suspense fallback={<Fallback />}><Home /></Suspense>
          </div>
        )}
        {(visitedTabs.has('discover') || activeTab === 'discover') && (
          <div style={{ display: activeTab === 'discover' ? 'flex' : 'none', height: '100%', width: '100%', flexDirection: 'column' }}>
            <Suspense fallback={<Fallback />}><Discover /></Suspense>
          </div>
        )}
        {(visitedTabs.has('study') || activeTab === 'study') && (
          <div style={{ display: activeTab === 'study' ? 'flex' : 'none', height: '100%', width: '100%', flexDirection: 'column' }}>
            <Suspense fallback={<Fallback />}><Study /></Suspense>
          </div>
        )}
        {(visitedTabs.has('connect') || activeTab === 'connect') && (
          <div style={{ display: activeTab === 'connect' ? 'flex' : 'none', height: '100%', width: '100%', flexDirection: 'column' }}>
            <Suspense fallback={<Fallback />}><Connect /></Suspense>
          </div>
        )}
        {(visitedTabs.has('profile') || activeTab === 'profile') && (
          <div style={{ display: activeTab === 'profile' ? 'flex' : 'none', height: '100%', width: '100%', flexDirection: 'column' }}>
            <Suspense fallback={<Fallback />}><Profile /></Suspense>
          </div>
        )}
      </>
    );
  };

  // Password Reset Interceptor (True Verify-on-Submit + Legacy Recovery Lock)
  if (recoveryTokenHash || (requiresPasswordReset && session)) {
    return (
      <UpdatePasswordGate
        tokenHash={recoveryTokenHash}
        language={language}
        onSessionVerified={handleRecoverySessionVerified}
        onComplete={handlePasswordResetComplete}
        onCancel={handlePasswordResetCancel}
      />
    );
  }

  // The Minimalist Auth Gate Loader
  if (isCheckingAuth || (session && !isProfileLoaded)) {
    return (
      <div style={{ height: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--bg-dark)', color: 'var(--accent-teal)', flexDirection: 'column', gap: '1rem' }}>
        <i className="fas fa-circle-notch fa-spin" style={{ fontSize: '2rem' }}></i>
        <div style={{ fontFamily: 'Roboto Mono, monospace', fontSize: '0.9rem', letterSpacing: '2px' }}>{t('app_init', 'INITIALIZING LINKUP')}</div>
      </div>
    );
  }

  // The Auth Gateway Interceptor
  if (!session) {
    return <Auth />;
  }

  const renderTgOidcModal = () => {
    if (!tgOidcModal) return null;
    return (
      <div
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 999999,
          background: 'rgba(0, 0, 0, 0.78)',
          backdropFilter: 'blur(8px)',
          WebkitBackdropFilter: 'blur(8px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '1.5rem'
        }}
        onClick={() => !tgOidcModal.loading && setTgOidcModal(null)}
      >
        <div
          style={{
            background: 'var(--surface-dark, #181920)',
            border: '1px solid var(--border-color, rgba(255, 255, 255, 0.12))',
            borderRadius: '24px',
            width: '100%',
            maxWidth: '380px',
            padding: '1.75rem',
            boxShadow: '0 25px 50px rgba(0, 0, 0, 0.6)',
            textAlign: 'center',
            fontFamily: 'Poppins, sans-serif'
          }}
          onClick={e => e.stopPropagation()}
        >
          <div style={{
            width: '54px',
            height: '54px',
            borderRadius: '16px',
            margin: '0 auto 1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.5rem',
            background: tgOidcModal.loading ? 'rgba(41, 169, 234, 0.14)' : tgOidcModal.isSuccess ? 'rgba(66, 215, 184, 0.15)' : 'rgba(255, 95, 95, 0.15)',
            color: tgOidcModal.loading ? '#29A9EA' : tgOidcModal.isSuccess ? 'var(--accent-teal, #42d7b8)' : '#ff5f5f'
          }}>
            {tgOidcModal.loading ? <i className="fas fa-circle-notch fa-spin"></i> : <i className={`fas ${tgOidcModal.isSuccess ? 'fa-circle-check' : 'fa-circle-exclamation'}`}></i>}
          </div>
          <h3 style={{ margin: '0 0 8px 0', fontSize: '1.15rem', color: '#fff', fontWeight: 700 }}>{tgOidcModal.title}</h3>
          <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.88rem', color: '#bbb', lineHeight: 1.5 }}>{tgOidcModal.message}</p>
          {!tgOidcModal.loading && (
            <button
              onClick={() => setTgOidcModal(null)}
              style={{
                width: '100%',
                padding: '12px',
                borderRadius: '12px',
                border: 'none',
                background: 'var(--accent-teal, #42d7b8)',
                color: '#0c0c0c',
                fontWeight: 700,
                fontSize: '0.92rem',
                cursor: 'pointer',
                fontFamily: 'Poppins, sans-serif'
              }}
            >
              {t('btn_got_it', 'Got It')}
            </button>
          )}
        </div>
      </div>
    );
  };

  // The Onboarding Gatekeeper (Unified name and handle verification)
  if (!userProfile || !userProfile.username) {
    return (
      <>
        <OnboardingGate userProfile={userProfile} sessionUser={session?.user} onComplete={(newUsername, newFullName, newAvatarUrl, extraUpdates = {}) => {
          setUserProfile({ id: session?.user?.id, ...userProfile, ...extraUpdates, username: newUsername, full_name: newFullName, avatar_url: newAvatarUrl });
        }} />
        {renderTgOidcModal()}
      </>
    );
  }

  return (
    <div className="app-container">
      {/* VIDEO TOUR OVERLAY */}
      {isVideoTourActive && (
          <div className="video-tour-overlay">
              {isVideoLoading && (
                  <div className="video-tour-loader">
                      <i className="fas fa-circle-notch fa-spin"></i>
                      <p style={{fontWeight: 600}}>{t('app_loading_tour', 'Loading Tour...')}</p>
                  </div>
              )}
              <button className="video-tour-skip" onClick={() => setIsVideoTourActive(false)}>
                  <i className="fas fa-times" style={{marginRight: '6px'}}></i>{t('app_skip', 'Skip')}
              </button>
              <video 
                  className="video-tour-player"
                  src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/public_assets/LinkUp.mp4"
                  autoPlay
                  playsInline
                  disablePictureInPicture
                  onCanPlay={() => setIsVideoLoading(false)}
                  onEnded={() => setIsVideoTourActive(false)}
                  onError={() => { 
                      setIsVideoTourActive(false); 
                      setVideoError(true);
                  }}
              />
          </div>
      )}

      {/* VIDEO ERROR MODAL */}
      {videoError && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', animation: 'fadeIn 0.2s ease-out' }}>
              <div style={{ background: 'var(--surface-dark)', border: '1px solid var(--border-color)', borderRadius: '20px', width: '100%', maxWidth: '360px', padding: '1.5rem', boxShadow: '0 25px 50px rgba(0,0,0,0.5)' }}>
                  <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: '#ffab40', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <i className="fas fa-exclamation-triangle"></i> {t('app_media_unavail', 'Media Unavailable')}
                  </h3>
                  <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.9rem', color: '#aaa', lineHeight: 1.5 }}>{t('app_tour_error', 'The video tour could not be loaded at this time. Please check your connection or try again later.')}</p>
                  <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <button style={{ padding: '10px 18px', borderRadius: '10px', fontWeight: 600, fontFamily: 'Poppins, sans-serif', cursor: 'pointer', border: 'none', fontSize: '0.9rem', background: 'var(--accent-teal)', color: '#000' }} onClick={() => setVideoError(false)}>{t('common_ok', 'Okay')}</button>
                  </div>
              </div>
          </div>
      )}

      {showOfflineBanner && (
          <div className={`global-offline-banner ${!isOffline ? 'restored' : ''}`}>
              {isOffline ? (
                  <><i className="fas fa-wifi-slash"></i> <span>{t('common_offline', 'Offline. Waiting for network...')}</span></>
              ) : (
                  <><i className="fas fa-wifi" style={{color: '#42d7b8'}}></i> <span style={{color: '#42d7b8'}}>{t('common_connection_restored', 'Connection restored.')}</span></>
              )}
              <button className="close-btn" onClick={() => setShowOfflineBanner(false)}><i className="fas fa-times"></i></button>
          </div>
      )}

      {/* Concurrent Session Active Blocking Barrier */}
      {leaseConflict && (
          <div style={{
              position: 'fixed',
              inset: 0,
              zIndex: 999999,
              background: 'rgba(10, 10, 14, 0.96)',
              backdropFilter: 'blur(16px)',
              WebkitBackdropFilter: 'blur(16px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.5rem',
              textAlign: 'center',
              fontFamily: 'Poppins, sans-serif'
          }}>
              <div style={{
                  background: 'var(--surface-dark)',
                  border: '1px solid rgba(255, 171, 64, 0.4)',
                  borderRadius: '24px',
                  width: '100%',
                  maxWidth: '400px',
                  padding: '2.25rem 1.75rem',
                  boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8), 0 0 30px rgba(255, 171, 64, 0.15)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center'
              }}>
                  <div style={{
                      width: '64px',
                      height: '64px',
                      borderRadius: '50%',
                      background: 'rgba(255, 171, 64, 0.15)',
                      color: '#ffab40',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '1.8rem',
                      marginBottom: '1.25rem',
                      boxShadow: '0 0 20px rgba(255, 171, 64, 0.2)'
                  }}>
                      <i className="fas fa-pause"></i>
                  </div>
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '1.3rem', color: '#fff', fontWeight: 700 }}>
                      {t('device_active_another_title', 'Active on Another Device')}
                  </h3>
                  <p style={{ margin: '0 0 1.75rem 0', fontSize: '0.88rem', color: '#aaa', lineHeight: 1.5 }}>
                      {t('device_active_another_desc', 'Your account is currently active on {device}. To protect your study data and prevent simultaneous account sharing, sessions are single-stream.').replace('{device}', leaseConflict)}
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', width: '100%' }}>
                      <button 
                          onClick={async () => {
                              await claimDeviceLease();
                              setLeaseConflict(null);
                          }}
                          style={{
                              width: '100%',
                              padding: '14px',
                              background: 'var(--accent-teal)',
                              color: '#0c0c0c',
                              border: 'none',
                              borderRadius: '14px',
                              fontSize: '0.92rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              boxShadow: '0 4px 15px rgba(66, 215, 184, 0.3)',
                              fontFamily: 'Poppins, sans-serif'
                          }}
                      >
                          {t('device_resume_here', 'Resume on this Device')}
                      </button>
                      <button 
                          onClick={async () => {
                              setLeaseConflict(null);
                              await supabase.auth.signOut();
                          }}
                          style={{
                              width: '100%',
                              padding: '12px',
                              background: 'transparent',
                              color: '#888',
                              border: '1px solid rgba(255, 255, 255, 0.1)',
                              borderRadius: '14px',
                              fontSize: '0.85rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              fontFamily: 'Poppins, sans-serif'
                          }}
                      >
                          {t('device_sign_out', 'Sign Out')}
                      </button>
                  </div>
              </div>
          </div>
      )}

      {/* Primary Phone Transfer Modal */}
      {primaryTransferPrompt && (
          <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0,0,0,0.8)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}>
              <div style={{ background: 'var(--surface-dark)', border: '1px solid var(--border-color)', borderRadius: '24px', width: '100%', maxWidth: '380px', padding: '1.75rem', boxShadow: '0 25px 50px rgba(0,0,0,0.6)', textAlign: 'center' }}>
                  <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(255, 171, 64, 0.15)', color: '#ffab40', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.8rem', margin: '0 auto 1.25rem' }}>
                      <i className="fas fa-mobile-screen"></i>
                  </div>
                  <h3 style={{ margin: '0 0 8px 0', fontSize: '1.25rem', color: '#fff' }}>
                      {t('device_transfer_title', 'Transfer Primary Phone?')}
                  </h3>
                  <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.88rem', color: '#aaa', lineHeight: 1.5 }}>
                      {t('device_transfer_desc', 'Your primary phone is currently {device}. Setting this phone as your active device will disconnect your old phone.').replace('{device}', primaryTransferPrompt)}
                  </p>
                  <div style={{ display: 'flex', gap: '10px' }}>
                      <button 
                          onClick={async () => {
                              setPrimaryTransferPrompt(null);
                              await supabase.auth.signOut();
                          }}
                          style={{ flex: 1, padding: '12px', background: 'transparent', border: '1px solid rgba(255,255,255,0.2)', borderRadius: '12px', color: '#aaa', fontWeight: 600, cursor: 'pointer' }}
                      >
                          {t('common_cancel', 'Cancel')}
                      </button>
                      <button 
                          onClick={async () => {
                              await handleDeviceSync(true);
                          }}
                          style={{ flex: 1, padding: '12px', background: 'var(--accent-teal)', border: 'none', borderRadius: '12px', color: '#000', fontWeight: 700, cursor: 'pointer' }}
                      >
                          {t('device_switch_phone', 'Switch Phone')}
                      </button>
                  </div>
              </div>
          </div>
      )}
      <PlatformProvider value={{ 
          user: userProfile, 
          sessionUser: session?.user, 
          unreadCount,
          routePayload,
          theme,
          setTheme,
          toggleTheme,
          language,
          changeLanguage,
          t,
          liveStudySessions,
          liveSessionsLoading,
          connectUnreadCount,
          setConnectUnreadCount,
          prefetchedConversations,
          setPrefetchedConversations,
          clearRoutePayload: () => setRoutePayload(null),
          updateUserProfile: (updates) => setUserProfile(prev => ({ ...prev, ...updates })),
          shell: { 
              openActivity: () => setIsActivityOpen(true), 
              openMiron: (text, autoSend = false) => {
                  if (text) {
                      setMironContext({ text, autoSend, key: Date.now() });
                  }
                  setHasOpenedMiron(true);
                  setIsMironOpen(true);
              },
              closeMiron: () => setIsMironOpen(false),
              markNotificationsRead: async () => {
                  justMarkedReadAtRef.current = Date.now();
                  setUnreadCount(0); // Optimistic UI
                  await supabase.from('notifications').update({ is_read: true }).eq('user_id', session?.user?.id).eq('is_read', false);
              }
          } 
      }}>
      <main 
        className="main-content"
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {renderContent()}
      </main>
      {renderTgOidcModal()}
      {liveNotifToast && !isActivityOpen && (
        <div
          onClick={() => {
            setLiveNotifToast(null);
            setIsActivityOpen(true);
          }}
          style={{
            position: 'fixed',
            top: 'max(12px, env(safe-area-inset-top, 12px))',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 99990,
            width: 'min(92vw, 410px)',
            background: 'var(--surface-dark, #161820)',
            border: '1px solid rgba(66, 215, 184, 0.45)',
            borderRadius: '16px',
            padding: '10px 13px',
            display: 'flex',
            alignItems: 'center',
            gap: '11px',
            boxShadow: '0 14px 36px rgba(0, 0, 0, 0.45)',
            cursor: 'pointer',
            animation: 'fadeIn 0.2s ease-out'
          }}
        >
          <div style={{
            width: '36px',
            height: '36px',
            borderRadius: '10px',
            background: 'rgba(66, 215, 184, 0.14)',
            color: 'var(--accent-teal, #42d7b8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
            fontSize: '0.95rem'
          }}>
            <i className={`fa-solid ${liveNotifToast.icon || 'fa-bell'}`}></i>
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary-dark)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {liveNotifToast.title}
            </div>
            {liveNotifToast.description && (
              <div style={{ fontSize: '0.73rem', color: 'var(--text-secondary-dark)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginTop: '1px' }}>
                {liveNotifToast.description}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setLiveNotifToast(null); }}
            style={{ background: 'none', border: 'none', color: 'var(--text-secondary-dark)', padding: '4px', cursor: 'pointer', flexShrink: 0 }}
          >
            <i className="fas fa-times"></i>
          </button>
        </div>
      )}
      {isActivityOpen && <ActivityHub onClose={() => setIsActivityOpen(false)} />}
      {isPremiumOpen && <PremiumUpgradeOverlay isActive={isPremiumOpen} onClose={() => setIsPremiumOpen(false)} />}
      {isSupportOpen && <SupportAboutOverlay isActive={isSupportOpen} onClose={() => setIsSupportOpen(false)} />}
      {hasOpenedMiron && (
        <MironChat 
          isOpen={isMironOpen}
          contextPayload={mironContext}
          onClearContext={() => setMironContext(null)}
          onClose={() => setIsMironOpen(false)} 
        />
      )}

                  {isMironLive && (
                      <MironLiveSession 
                        initialBook={mironLiveBook}
                        fromBook={mironFromBook}
                        fromQuest={mironFromQuest}
                        isSheetOpen={isMironSheetOpen}
                        restoreNonce={mironRestoreNonce}
                        deepLinkItem={mironDeepLink}
                        onConsumeDeepLink={() => setMironDeepLink(null)}
                        onMinimizeToBook={() => setIsMironSheetOpen(false)}
                        onClose={() => {
                          const wasQuest = mironFromQuest;
                          setIsMironLive(false);
                          setIsMironSheetOpen(true);
                          setMironLiveBook(null);
                          setMironFromBook(false);
                          setMironFromQuest(false);
                          setMironDeepLink(null);
                          if (wasQuest) {
                            window.dispatchEvent(new CustomEvent('miron:quest-lesson-closed'));
                          }
                        }} 
                        mironAvatarUrl={mironAvatarUrl} 
                      />
                  )}

                  <BottomNavigation activeTab={activeTab} setActiveTab={handleTabChange} hasActiveLive={hasActiveLive} connectUnreadCount={connectUnreadCount} />
          </PlatformProvider>
        </div>
      );
};

export default App;
