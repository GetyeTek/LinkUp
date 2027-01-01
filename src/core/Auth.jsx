import React, { useState, useEffect } from 'react';
import { supabase } from '@linkup-platform/sdk-core';
import { usePhoneCheck } from './hooks/usePhoneCheck.js';
import { startTelegramOidc, completeTelegramOidc, extractTelegramOidcCallback, TG_OIDC_CTX_KEY } from './utils/telegramOidc.js';
import './Auth.css';

const Auth = () => {
    const [isSignUp, setIsSignUp] = useState(false);
    const [isForgotPassword, setIsForgotPassword] = useState(false);
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [fullName, setFullName] = useState('');
    const [phone, setPhone] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [notice, setNotice] = useState(null); // { title, message, type, actionLabel }
    const [showMoeDisclaimer, setShowMoeDisclaimer] = useState(false);
    const [verifyingToken, setVerifyingToken] = useState(false);
    const [tgLoading, setTgLoading] = useState(false);
    const [referrerSlug, setReferrerSlug] = useState(null);
    const [resendingEmail, setResendingEmail] = useState(false);
    const [resendCooldown, setResendCooldown] = useState(0);

    useEffect(() => {
        if (resendCooldown <= 0) return;
        const timer = setTimeout(() => setResendCooldown(prev => prev - 1), 1000);
        return () => clearTimeout(timer);
    }, [resendCooldown]);

    // Theme & Language State (Synced with localStorage)
    const [theme, setTheme] = useState(() => localStorage.getItem('linkup_theme') || 'dark');
    const [language, setLanguage] = useState(() => localStorage.getItem('linkup_language') || 'en');

    useEffect(() => {
        document.documentElement.className = `theme-${theme}`;
        localStorage.setItem('linkup_theme', theme);
    }, [theme]);

    useEffect(() => {
        document.documentElement.lang = language;
        document.body.classList.toggle('lang-am', language === 'am');
        localStorage.setItem('linkup_language', language);
    }, [language]);

    const isAm = language === 'am';

    const toggleTheme = () => {
        setTheme(prev => prev === 'dark' ? 'light' : 'dark');
    };

    const toggleLanguage = () => {
        setLanguage(prev => prev === 'am' ? 'en' : 'am');
    };

    const { status: phoneStatus } = usePhoneCheck(phone, '');

    // Intercept Telegram Token and Referral Links
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        
        // Handle Referrals (remove only ref param so auth tokens/hashes stay intact)
        const ref = params.get('ref');
        if (ref) {
            setReferrerSlug(ref);
            localStorage.setItem('linkup_ref', ref);
            
            const nextParams = new URLSearchParams(window.location.search);
            nextParams.delete('ref');
            const nextSearch = nextParams.toString();
            const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname + (nextSearch ? `?${nextSearch}` : '') + window.location.hash;
            window.history.replaceState({path: cleanUrl}, '', cleanUrl);
        }

                // Handle Official Telegram OIDC Callback
        const oidcCallback = extractTelegramOidcCallback(params);
        if (oidcCallback) {
            const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
            sessionStorage.removeItem(TG_OIDC_CTX_KEY);

            if (oidcCallback.error) {
                setNotice({
                    title: isAm ? "የTelegram መግቢያ ተቋርጧል" : "Telegram Login Cancelled",
                    message: oidcCallback.errorDescription || (isAm ? "የTelegram ፈቃድ ተሰርዟል። ዝግጁ ሲሆኑ እንደገና 'በTelegram ይግቡ' የሚለውን ይጫኑ።" : "Telegram authorization was cancelled. Tap 'Log in with Telegram' whenever you're ready."),
                    type: "telegram",
                    actionLabel: isAm ? "እሺ" : "Okay"
                });
                return;
            }

            setVerifyingToken(true);
            completeTelegramOidc({ code: oidcCallback.code, state: oidcCallback.state })
                .then(async (data) => {
                    if (data.token_hash) {
                        const { error: otpError } = await supabase.auth.verifyOtp({
                            token_hash: data.token_hash,
                            type: 'magiclink'
                        });
                        if (!otpError) return;
                    }
                    if (data.action_link) {
                        window.location.href = data.action_link;
                        return;
                    }
                    throw new Error("Could not establish session.");
                })
                .catch((err) => {
                    setVerifyingToken(false);
                    const msg = err?.message || "";
                    if (msg.includes('PHONE_ALREADY_TAKEN')) {
                        setNotice({
                            title: isAm ? "ስልክ ቁጥሩ ቀድሞ ተመዝግቧል" : "Phone Number Already Linked",
                            message: isAm ? "ይህ ስልክ ቁጥር ቀድሞውኑ በሌላ አካውንት ተመዝግቧል። እባክዎ በኢሜይልዎ እና በይለፍ ቃልዎ ይግቡ።" : "This phone number is already registered to an existing account. Please sign in with your email and password instead.",
                            type: "exists",
                            actionLabel: isAm ? "እሺ" : "Okay"
                        });
                    } else if (msg.includes('PHONE_PERMISSION_REQUIRED')) {
                        setNotice({
                            title: isAm ? "የስልክ ቁጥር ፈቃድ ያስፈልጋል" : "Phone Sharing Required",
                            message: isAm ? "ማንነትዎን ለማረጋገጥ እባክዎ በTelegram ማረጋገጫ ላይ ስልክ ቁጥርዎን ለማጋራት Allow የሚለውን ይጫኑ።" : "Please allow sharing your phone number on Telegram's confirmation screen so we can verify your student identity.",
                            type: "telegram",
                            actionLabel: isAm ? "እሺ" : "Okay"
                        });
                    } else {
                        setNotice({
                            title: isAm ? "በTelegram መግባት አልተቻለም" : "Telegram Login Failed",
                            message: msg || (isAm ? "የTelegram መግቢያን ማጠናቀቅ አልተቻለም። እባክዎ እንደገና ይሞክሩ።" : "Could not complete Telegram login. Please try again."),
                            type: "error",
                            actionLabel: isAm ? "እሺ" : "Okay"
                        });
                    }
                });
            return;
        }
        // Handle Supabase Email Link Errors (e.g. expired confirmation or password reset link)
        const hashStr = window.location.hash.startsWith('#') ? window.location.hash.substring(1) : window.location.hash;
        const hashParams = new URLSearchParams(hashStr);
        const authError = hashParams.get('error') || params.get('error');
        const authErrorCode = hashParams.get('error_code') || params.get('error_code');
        const authErrorDesc = hashParams.get('error_description') || params.get('error_description');
        if (authError || authErrorCode) {
            const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            window.history.replaceState({ path: cleanUrl }, '', cleanUrl);
            const isExpired = authErrorCode === 'otp_expired' || /expired/i.test(authErrorDesc || '');
            setNotice({
                title: isExpired
                    ? (isAm ? 'ሊንኩ ጊዜው አልፎበታል' : 'Link Expired')
                    : (isAm ? 'ማረጋገጫ አልተሳካም' : 'Invalid Link'),
                message: isExpired
                    ? (isAm
                        ? 'ይህ የኢሜይል ሊንክ ጊዜው አልፎበታል ወይም ቀድሞ ጥቅም ላይ ውሏል። ኢሜይልዎን ለማረጋገጥ ከታች ለመግባት ይሞክሩና አዲስ ሊንክ ይጠይቁ፤ የይለፍ ቃል ለመቀየር "የይለፍ ቃል ረሱ?" የሚለውን ይጫኑ።'
                        : 'This email link has expired or was already used. For email confirmation, try signing in below to request a fresh link. For password reset, tap "Forgot Password?" to get a new one.')
                    : (authErrorDesc
                        ? decodeURIComponent(authErrorDesc.replace(/\+/g, ' '))
                        : (isAm ? 'ይህ የማረጋገጫ ሊንክ ትክክል አይደለም። እባክዎ አዲስ ሊንክ ይጠይቁ።' : 'This verification link is invalid. Please request a new one.')),
                type: 'error',
                actionLabel: isAm ? 'እሺ' : 'Okay'
            });
            return;
        }
// Handle Telegram Token
        const token = params.get('auth_token');
        if (token) {
            // Guard: Never consume single-use token inside Telegram In-App WebView.
            // If consumed inside the WebView, opening in Chrome/Safari will fail because the token is already deleted!
            const isTelegramWebView = navigator.userAgent.includes('Telegram');
            if (isTelegramWebView) {
                return;
            }

            setVerifyingToken(true);
            
            // Clean URL visually so they can safely bookmark/share it later
            const cleanUrl = window.location.protocol + "//" + window.location.host + window.location.pathname;
            window.history.replaceState({path: cleanUrl}, '', cleanUrl);

            // Call Edge Function via secure Gateway
            fetch('https://linkup-gateway.getyeteklu2.workers.dev/functions/v1/telegram-auth', {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json', 
                    'apikey': 'sb_publishable_B9mxFwLJl8WWw_Y9C28LtA_AfKYATEc'
                },
                body: JSON.stringify({ auth_token: token })
            })
            .then(res => res.json())
            .then(data => {
                if (data.action_link) {
                    window.location.href = data.action_link; // Hands off to Supabase magic login redirect
                } else {
                    if (data.error === "PHONE_ALREADY_TAKEN") {
                        setVerifyingToken(false);
                        setNotice({
                            title: "Phone Number Already Linked",
                            message: "This phone number is already registered to an existing account. Please sign in with your email and password instead.",
                            type: "exists",
                            actionLabel: "Okay"
                        });
                    } else {
                        throw new Error(data.error || "Invalid link");
                    }
                }
            })
            .catch(err => {
                setVerifyingToken(false);
                const isPhoneTaken = err.message && (
                    err.message.includes('PHONE_ALREADY_TAKEN') ||
                    err.message.includes('profiles_phone_unique') ||
                    err.message.includes('profiles_phone_key') ||
                    err.message.includes('violates unique constraint')
                );

                if (isPhoneTaken) {
                    setNotice({
                        title: "Phone Number Already Linked",
                        message: "This phone number is already registered to an existing account. Please sign in with your email and password instead.",
                        type: "exists",
                        actionLabel: "Okay"
                    });
                } else {
                    setNotice({ title: "Link Expired", message: err.message, type: "error", actionLabel: "Okay" });
                }
            });
        }
    }, []);

    const getBasePath = () => {
        let path = window.location.origin + window.location.pathname;
        // Fix for Blob URLs generated by the IDE Preview environment
        if (window.location.href.startsWith('blob:')) {
            try { path = window.top.location.origin + window.top.location.pathname; } 
            catch (e) { path = window.location.origin + '/'; }
        }
        return path;
    };

    const handleResendVerification = async (targetEmail) => {
        const cleanEmail = (targetEmail || email).toLowerCase().trim();
        if (!cleanEmail || resendCooldown > 0 || resendingEmail) return;
        setResendingEmail(true);
        setError(null);
        try {
            const { error: resendError } = await supabase.auth.resend({
                type: 'signup',
                email: cleanEmail,
                options: { emailRedirectTo: getBasePath() }
            });
            if (resendError) throw resendError;
            setResendCooldown(60);
            setNotice({
                title: isAm ? 'አዲስ ማረጋገጫ ተልኳል' : 'Verification Link Resent',
                message: isAm
                    ? `አዲስ የማረጋገጫ ሊንክ ወደ ${cleanEmail} ልከናል። እባክዎ የኢሜይል መልዕክት ሳጥንዎን (እና Spam አቃፊዎን) ይመልከቱ።`
                    : `We sent a fresh verification link to ${cleanEmail}. Check your inbox (and spam folder), then return here to sign in.`,
                type: 'success',
                actionLabel: isAm ? 'እሺ' : 'Got it',
                action: 'signin'
            });
        } catch (err) {
            setError(err?.message || (isAm ? 'ማረጋገጫ ሊንክ መላክ አልተቻለም። እባክዎ ቆይተው እንደገና ይሞክሩ።' : 'Could not resend verification email. Please wait a moment and try again.'));
            setNotice(null);
        } finally {
            setResendingEmail(false);
        }
    };

    const handleForgotPassword = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const cleanIdentifier = email.toLowerCase().trim();
            if (!cleanIdentifier.includes('@')) {
                throw new Error(isAm
                    ? 'የይለፍ ቃል ለመቀየር የኢሜይል አድራሻዎ ያስፈልጋል። በTelegram ከተመዘገቡ ከታች ያለውን የTelegram መግቢያ ቁልፍ ይጠቀሙ።'
                    : 'Password recovery requires your account email address. If you registered via Telegram, please use the Telegram login button below.');
            }
            const { error } = await supabase.auth.resetPasswordForEmail(cleanIdentifier, {
                redirectTo: getBasePath()
            });
            if (error) throw error;
            setNotice({
                title: isAm ? 'የይለፍ ቃል ማደሻ ተልኳል' : 'Recovery Link Sent',
                message: isAm
                    ? 'የይለፍ ቃል መቀየሪያውን ሊንክ ለማግኘት የኢሜይል መልዕክት ሳጥንዎን ይመልከቱ። (በGoogle ወይም Telegram ከተመዘገቡ በእነዚያ ቁልፎች ይግቡ።)'
                    : 'Check your email inbox (and spam folder) for the password reset link. If you originally signed up with Google or Telegram, use those buttons instead.',
                type: 'success',
                actionLabel: isAm ? 'ወደ መግቢያ ተመለስ' : 'Back to Sign In'
            });
            setIsForgotPassword(false);
        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleAuth = async () => {
        try {
            setError(null);
            
            // Send OAuth flow back to exactly where the user is (Handles IDE or GitHub subfolders)
            const targetRedirect = getBasePath() + '?conduit_oauth=true';

            const { data, error } = await supabase.auth.signInWithOAuth({
                provider: 'google',
                options: {
                    redirectTo: targetRedirect,
                    skipBrowserRedirect: true
                }
            });
            if (error) throw error;
            
            if (data?.url) {
                // Open as a focused popup window to keep the context linked (window.opener)
                const width = 500;
                const height = 700;
                const left = (window.screen.width / 2) - (width / 2);
                const top = (window.screen.height / 2) - (height / 2);
                const popup = window.open(data.url, 'conduit_oauth', `width=${width},height=${height},left=${left},top=${top}`);
                if (!popup || popup.closed || typeof popup.closed === 'undefined') {
                    setNotice({
                        title: isAm ? 'ፖፕ-አፕ ተዘግቷል' : 'Popup Blocked',
                        message: isAm
                            ? 'ብሮውዘርዎ የGoogle መግቢያ መስኮቱን አግዶታል። እባክዎ ፖፕ-አፕ ፈቅደው እንደገና ይሞክሩ።'
                            : 'Your browser blocked the Google sign-in popup. Please allow popups for this site and tap Google again.',
                        type: 'error',
                        actionLabel: isAm ? 'እሺ' : 'Okay'
                    });
                }
            }
        } catch (err) {
            setError(err.message);
        }
    };

    const handleEmailAuth = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError(null);

        try {
            if (isSignUp) {
                // 1. Pre-check: Does this email already exist?
                const { data: checkData, error: checkError } = await supabase.rpc('check_email_provider', { 
                    req_email: email.toLowerCase().trim() 
                });

                if (!checkError && checkData && checkData[0]?.email_exists) {
                    const provider = checkData[0].provider;
                    if (provider === 'google') {
                        setNotice({
                            title: isAm ? 'በGoogle የተገናኘ' : 'Linked via Google',
                            message: isAm ? 'ይህ ኢሜይል ቀድሞውኑ ከGoogle መለያ ጋር የተገናኘ ነው። እባክዎ ለመግባት የGoogle ቁልፍን ይጠቀሙ።' : 'This email is already associated with a Google account. Please use the Google button to sign in.',
                            type: 'google',
                            actionLabel: isAm ? 'እሺ' : 'Got it'
                        });
                        setLoading(false);
                        return;
                    } else {
                        setNotice({
                            title: isAm ? 'ቀድመው ተመዝግበዋል' : 'Already a Member',
                            message: isAm ? 'በዚህ ኢሜይል የተመዘገበ አካውንት አስቀድሞ አለ። ወደ መግቢያ ገጽ መቀየር ይፈልጋሉ?' : 'An account with this email already exists. Would you like to sign in instead?',
                            type: 'exists',
                            actionLabel: isAm ? 'ወደ መግቢያ ገጽ ቀይር' : 'Switch to Sign In'
                        });
                        setLoading(false);
                        return;
                    }
                }

                // 1b. Phone Uniqueness Pre-Check & Normalization
                let normalizedPhone = phone.replace(/[\s\-()]/g, '');
                if (normalizedPhone) {
                    if (!normalizedPhone.startsWith('+')) {
                        if (normalizedPhone.startsWith('0')) {
                            normalizedPhone = '+251' + normalizedPhone.substring(1);
                        } else {
                            normalizedPhone = '+' + normalizedPhone;
                        }
                    }

                    const { data: phoneCheckData, error: phoneError } = await supabase.rpc('check_phone_link_status', { 
                        req_phone: normalizedPhone 
                    });

                    if (!phoneError && phoneCheckData?.exists) {
                        setNotice({
                            title: isAm ? 'ስልክ ቁጥሩ ቀድሞ ተመዝግቧል' : 'Phone Already Linked',
                            message: phoneCheckData.is_transient 
                                ? (isAm ? 'ይህ ስልክ ቁጥር ቀድሞውኑ በTelegram ተመዝግቧል። እባክዎ ከታች ባለው የTelegram መግቢያ ይግቡ።' : 'This phone number is already registered via Telegram. Please use the Telegram login button below to access your account.')
                                : (isAm ? `ይህ ስልክ ቁጥር ከ(${phoneCheckData.masked_email}) ጋር ተገናኝቷል። እባክዎ በTelegram ወይም በኢሜይልዎ ይግቡ።` : `This phone number is linked to an active account (${phoneCheckData.masked_email}). Please log in using the Telegram button or your email.`),
                            type: 'exists',
                            actionLabel: isAm ? 'እሺ' : 'Got it'
                        });
                        setLoading(false);
                        return;
                    }
                }

                // 2. Fresh Sign Up with Normalized Email, Password Check & Redirect URL
                const cleanSignUpEmail = email.toLowerCase().trim();
                if (password.length < 6) {
                    throw new Error(isAm ? 'የይለፍ ቃሉ ቢያንስ 6 ቁምፊዎች መሆን አለበት።' : 'Password must be at least 6 characters.');
                }
                const { error: signUpError } = await supabase.auth.signUp({
                    email: cleanSignUpEmail,
                    password,
                    options: {
                        emailRedirectTo: getBasePath(),
                        data: { full_name: fullName.trim(), phone: normalizedPhone }
                    }
                });
                if (signUpError) throw signUpError;
                
                setNotice({
                    title: isAm ? 'ማረጋገጫ ተልኳል' : 'Verification Sent',
                    message: isAm ? 'ወደ ኢሜይልዎ ደህንነቱ የተጠበቀ የማረጋገጫ ሊንክ ልከናል። እባክዎ መጀመሪያ ኢሜይልዎን ከፍተው ያረጋግጡ፤ ከዚያ ወደዚህ ተመልሰው በመግባት የትምህርት መገለጫዎን ያዘጋጁ።' : 'We have dispatched a secure verification link to your email. Please verify your account in your inbox first, then return here to sign in and set up your academic profile.',
                    type: 'success',
                    actionLabel: isAm ? 'ወደ መግቢያ ሂድ' : 'Go to Sign In',
                    action: 'signin'
                });
            } else {
                const cleanInput = email.trim();
                const rawClean = cleanInput.replace(/[\s\-()]/g, '');
                const isPhoneCandidate = !cleanInput.includes('@') && /^(?:\+251|251|0)?[79]\d{8}$/.test(rawClean);

                if (isPhoneCandidate) {
                    const phoneRes = await fetch('https://linkup-gateway.getyeteklu2.workers.dev/auth/phone-login', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ phone: cleanInput, password })
                    });

                    const resData = await phoneRes.json();

                    if (!phoneRes.ok) {
                        if (resData.error === 'UNVERIFIED_PHONE') {
                            setNotice({
                                title: isAm ? "በስልክ መግባት ተቆልፏል" : "Phone Login Locked",
                                message: resData.message || (isAm ? "ይህ ስልክ ቁጥር በTelegram አልተረጋገጠም። እባክዎ መጀመሪያ በኢሜይልዎ ይግቡና በTelegram ያረጋግጡ።" : "This phone number is not verified with Telegram. Please sign in with your email address first, then link your phone via our Telegram bot."),
                                type: "exists",
                                actionLabel: isAm ? "እሺ" : "Okay"
                            });
                            return;
                        } else if (resData.error === 'SYNTHETIC_NO_PASSWORD') {
                            setNotice({
                                title: isAm ? "የTelegram አካውንት ተገኝቷል" : "Telegram Account Detected",
                                message: resData.message || (isAm ? "ለዚህ አካውንት ገና የይለፍ ቃል አላዘጋጁም። እባክዎ ከታች 'በTelegram ይግቡ' የሚለውን ይጫኑ።" : "You haven't set a password for this account yet. Please tap 'Log in with Telegram' below."),
                                type: "google",
                                actionLabel: isAm ? "እሺ" : "Okay"
                            });
                            return;
                        } else {
                            throw new Error(resData.message || "Invalid phone number or password.");
                        }
                    }

                    if (resData.access_token && resData.refresh_token) {
                        const { error: sessionError } = await supabase.auth.setSession({
                            access_token: resData.access_token,
                            refresh_token: resData.refresh_token
                        });
                        if (sessionError) throw sessionError;
                    } else {
                        throw new Error("Failed to initialize session.");
                    }
                } else {
                    // Standard Email Sign-In
                    const { error: signInError } = await supabase.auth.signInWithPassword({
                        email: cleanInput.toLowerCase(),
                        password,
                    });
                    if (signInError) throw signInError;
                }
            }
        } catch (err) {
            const errMsg = err?.message || '';
            const isPhoneConflict = errMsg && (
                errMsg.includes('profiles_phone_unique') || 
                errMsg.includes('profiles_phone_key') || 
                errMsg.includes('saving new user') ||
                errMsg.includes('violates unique constraint')
            );
            const isUnconfirmed = /email not confirmed|not confirmed/i.test(errMsg);
            const isInvalidCreds = /invalid login credentials/i.test(errMsg);

            if (isPhoneConflict) {
                setNotice({
                    title: isAm ? 'ስልክ ቁጥሩ ቀድሞ ተመዝግቧል' : 'Phone Already Linked',
                    message: isAm
                        ? 'ይህ ስልክ ቁጥር ቀድሞውኑ ከሌላ አካውንት ጋር ተገናኝቷል። እባክዎ ከታች በTelegram ይግቡ።'
                        : 'This phone number is already verified and linked to another account. Please use the Telegram login button instead.',
                    type: 'exists',
                    actionLabel: isAm ? 'እሺ' : 'Okay'
                });
            } else if (isUnconfirmed) {
                const targetEmail = email.toLowerCase().trim();
                setNotice({
                    title: isAm ? 'ኢሜይል አልተረጋገጠም' : 'Email Not Confirmed',
                    message: isAm
                        ? `ኢሜይልዎ (${targetEmail}) ገና አልተረጋገጠም ወይም የቀድሞው ሊንክ ጊዜው አልፎበታል። አዲስ የማረጋገጫ ሊንክ ለመቀበል ከታች ያለውን ቁልፍ ይጫኑ።`
                        : `Your email (${targetEmail}) hasn't been confirmed yet, or the previous link expired. Tap below to send a fresh verification link.`,
                    type: 'unconfirmed',
                    email: targetEmail,
                    actionLabel: isAm ? 'ዝጋ' : 'Close'
                });
            } else if (isInvalidCreds) {
                setError(isAm
                    ? 'የተሳሳተ ኢሜይል ወይም የይለፍ ቃል። በGoogle ወይም Telegram ከተመዘገቡ ከታች ያሉትን ቁልፎች ይጠቀሙ።'
                    : 'Invalid email or password. If you signed up with Google or Telegram, use those buttons below.');
            } else {
                setError(errMsg);
            }
        } finally {
            setLoading(false);
        }
    };

    // The Escape View Check (Blocks Telegram's isolated In-App Browser)
    const isTelegramWebView = navigator.userAgent.includes('Telegram');
    
    if (isTelegramWebView) {
        return (
            <div className="auth-root" style={{ flexDirection: 'column' }}>
                <div className="ambient-elegant-bg"></div>
                <div className="webview-escape-card">
                    <i className="fab fa-safari" style={{ fontSize: '3rem', color: '#42d7b8', marginBottom: '1rem' }}></i>
                    <h2 style={{ marginBottom: '1rem', color: '#fff', fontSize: '1.4rem' }}>{isAm ? "በብሮውዘር ይክፈቱ" : "Open in Browser"}</h2>
                    <p style={{ color: '#aaa', lineHeight: 1.5, fontSize: '0.9rem' }}>
                        {isAm ? (
                            <>የTelegram ውስጣዊ ብሮውዘር አካውንትዎን በቋሚነት ማስቀመጥ አይችልም። <br/><br/>እባክዎ ከላይ በቀኝ በኩል ያሉትን <strong>ሶስት ነጥቦች (⋮)</strong> ተጭነው <strong>"Open in Chrome"</strong> ወይም <strong>"Open in Safari"</strong> የሚለውን ይምረጡ።</>
                        ) : (
                            <>Telegram's built-in browser cannot save your secure session. <br/><br/>Please tap the <strong>three dots (⋮)</strong> at the top right of your screen and select <strong>"Open in Chrome"</strong> or <strong>"Open in Safari"</strong>.</>
                        )}
                    </p>
                </div>
            </div>
        );
    }

    if (verifyingToken) {
        return (
            <div className="auth-root" style={{ flexDirection: 'column' }}>
                <div className="ambient-elegant-bg"></div>
                <i className="fas fa-circle-notch fa-spin" style={{ fontSize: '2.5rem', color: '#42d7b8', zIndex: 10 }}></i>
                <h2 style={{ zIndex: 10, marginTop: '1rem', fontWeight: 600, color: '#fff' }}>{isAm ? "ግንኙነቱን በማረጋገጥ ላይ..." : "Securing Connection..."}</h2>
            </div>
        );
    }

    return (
        <div className="auth-root">
            <div className="ambient-elegant-bg"></div>



            {notice && (
                <div className="auth-notice-overlay" onClick={() => setNotice(null)}>
                    <div className="auth-notice-card" onClick={e => e.stopPropagation()}>
                        <div className={`notice-icon ${notice.type}`}>
                            {notice.type === 'google' && <i className="fab fa-google"></i>}
                            {notice.type === 'exists' && <i className="fas fa-user-check"></i>}
                            {notice.type === 'success' && <i className="fas fa-paper-plane"></i>}
                            {notice.type === 'telegram' && <i className="fab fa-telegram-plane"></i>}
                            {notice.type === 'error' && <i className="fas fa-exclamation-triangle"></i>}
                            {notice.type === 'unconfirmed' && <i className="fas fa-envelope-open-text"></i>}
                        </div>
                        <h2>{notice.title}</h2>
                        <p>{notice.message}</p>
                        {notice.type === 'unconfirmed' && notice.email && (
                            <button
                                className="notice-btn"
                                disabled={resendingEmail || resendCooldown > 0}
                                onClick={() => handleResendVerification(notice.email)}
                                style={{ marginBottom: '10px' }}
                            >
                                {resendingEmail ? (
                                    <i className="fas fa-circle-notch fa-spin"></i>
                                ) : resendCooldown > 0 ? (
                                    isAm ? `በ${resendCooldown} ሰከንድ ውስጥ እንደገና ላክ` : `Resend in ${resendCooldown}s`
                                ) : (
                                    isAm ? 'የማረጋገጫ ሊንክ እንደገና ላክ' : 'Resend Verification Link'
                                )}
                            </button>
                        )}
                        <button
                            className="notice-btn"
                            style={notice.type === 'unconfirmed' ? { background: 'transparent', border: '1px solid rgba(255,255,255,0.18)', color: '#ccc' } : undefined}
                            onClick={() => {
                                if (notice.type === 'exists' || notice.action === 'signin') {
                                    setIsSignUp(false);
                                }
                                setNotice(null);
                            }}
                        >
                            {notice.actionLabel}
                        </button>
                    </div>
                </div>
            )}

            {showMoeDisclaimer && (
                <div className="moe-disclaimer-overlay" onClick={() => setShowMoeDisclaimer(false)}>
                    <div className="moe-disclaimer-card" onClick={e => e.stopPropagation()}>
                        <header className="moe-disclaimer-header">
                            <div>
                                <span className="moe-doc-ref">LEGAL DISCLOSURE // FDRE-MOE-HEI-2026-DISC</span>
                                <h3>Curriculum Alignment & Institutional Disclosure</h3>
                            </div>
                            <button className="moe-close-icon-btn" onClick={() => setShowMoeDisclaimer(false)} aria-label="Close">
                                <i className="fa-solid fa-xmark"></i>
                            </button>
                        </header>

                        <div className="moe-disclaimer-body">
                            <section className="moe-disc-section">
                                <h4>1. Purpose of Standardized Alignment</h4>
                                <p>
                                    LinkUp has been engineered in accordance with the national Higher Education Modular Curriculum framework established for undergraduate freshman studies across Ethiopian universities (including Addis Ababa University, Jimma, Bahir Dar, Hawassa, Mekelle, Arba Minch, and sister public higher education institutions).
                                </p>
                                <p>
                                    All pedagogical indexing, textbook chapters, section numbering schemas, and course codes (such as ANTH 1012, BIOL 1012, CHEM 1012, ECON 1011, EMTE 1012, FLEN 1011, GEES 1011, GLTR 2012, HIST 1012, INCL 1012, LOCT 1011, MATH 1011, MATH 1012, MCIE 1012, MGMT 1012, and PSYC 1011) strictly mirror the competency benchmarks and syllabus learning objectives prescribed in official national course modules.
                                </p>
                            </section>

                            <section className="moe-disc-section">
                                <h4>2. Institutional Archival & Pedagogical Integrity</h4>
                                <p>
                                    Our historical examination pavilion, active recall flashcard systems, and automated reading aids operate under rigorous archival methodologies. Past examination questions are indexed strictly for academic review, cognitive reinforcement, and self-testing preparation to advance university scholarship.
                                </p>
                            </section>

                            <section className="moe-disc-section legal-warning-box">
                                <div className="warning-heading">
                                    <i className="fa-solid fa-shield-halved"></i>
                                    <span>STATUTORY NOTICE OF NON-AFFILIATION</span>
                                </div>
                                <p>
                                    LinkUp is an independent educational platform developed by students, for students. LinkUp is <strong>NOT</strong> affiliated with, associated with, authorized by, sponsored by, endorsed by, or in any way officially connected with the <strong>Ministry of Education (MoE) of the Federal Democratic Republic of Ethiopia</strong>, or any of its subordinate directorates, regional educational bureaus, or statutory commissions.
                                </p>
                                <p>
                                    The inclusion of the Ministry of Education seal and course identifiers is for nominative academic alignment, curriculum verification, and contextual identification purposes only. The Ministry of Education does not oversee, approve, audit, or assume liability for the operations, software services, user discussions, or digital materials provided on this platform.
                                </p>
                            </section>

                            <section className="moe-disc-section">
                                <h4>4. Intellectual Property & Educational Attribution</h4>
                                <p>
                                    All official course syllabus titles, departmental module outlines, and statutory academic guidelines referenced within the platform remain the intellectual and administrative property of their respective governing authorities. LinkUp maintains an independent educational infrastructure designed solely to promote collaborative university learning.
                                </p>
                            </section>
                        </div>

                        <footer className="moe-disclaimer-footer">
                            <span className="moe-footer-note">Reviewed for Compliance • Academic Year 2026/27</span>
                            <button className="moe-acknowledge-btn" onClick={() => setShowMoeDisclaimer(false)}>
                                Close & Return
                            </button>
                        </footer>
                    </div>
                </div>
            )}
            
            {referrerSlug && (
                <div className="welcome-banner-ref">
                    <div className="ref-avatar-icon"><i className="fas fa-gift"></i></div>
                    <div className="ref-content">
                        <h3>👋 You've been invited by @{referrerSlug}!</h3>
                        <p>Complete your registration to claim your free +100 Credits welcome boost!</p>
                    </div>
                </div>
            )}

            <div className="auth-portal-frame">
                {/* Top Utility Controls (Language & Theme) Pinned to Card Header */}
                <div className="auth-top-bar">
                    <button 
                        type="button" 
                        className="auth-util-btn icon-only" 
                        onClick={toggleTheme} 
                        title={theme === 'dark' ? "Switch to Light Mode" : "Switch to Dark Mode"}
                        aria-label="Toggle Theme"
                    >
                        <i className={`fa-solid ${theme === 'dark' ? 'fa-sun' : 'fa-moon'}`}></i>
                    </button>
                    <button 
                        type="button" 
                        className="auth-util-btn lang-toggle" 
                        onClick={toggleLanguage} 
                        title="Change Display Language"
                    >
                        <span className="auth-lang-flag">{isAm ? '🇬🇧' : '🇪🇹'}</span>
                        <span className="auth-lang-label">{isAm ? 'English' : 'አማርኛ'}</span>
                    </button>
                </div>

                <div className="auth-card">
                    <header className="auth-header">
                        <div className="auth-brand-row">
                            <div className="auth-header-crest">
                                <img 
                                    src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/public_assets/linkup_logo.png" 
                                    alt="LinkUp"
                                    onError={(e) => { e.target.style.display = 'none'; }}
                                />
                            </div>
                            <h1 className="auth-title">
                                {isForgotPassword ? (isAm ? 'የይለፍ ቃል ቀይር' : 'Reset Password') : (
                                    <span className="linkup-wordmark">
                                        Link<span className="wordmark-cap-letter">
                                            <i className="fa-solid fa-graduation-cap wordmark-cap"></i>
                                            Up
                                        </span>
                                    </span>
                                )}
                            </h1>
                        </div>
                        <p className="auth-subtitle">
                            {isForgotPassword 
                                ? (isAm ? 'የይለፍ ቃል ማደሻ ሊንክ ለመቀበል ኢሜይልዎን ያስገቡ።' : 'Enter your email to receive a recovery link.') 
                                : isSignUp ? (isAm ? 'የትምህርት መገለጫዎን መረጃዎች ያዘጋጁ' : 'Set up your academic profile credentials') 
                                           : (isAm ? 'የትምህርት መጻሕፍትን እና ፈተናዎችን ለማግኘት ይግቡ' : 'Sign in to access your courses and exams')}
                        </p>
                    </header>

                    {/* Tab-based Auth Selector */}
                    {!isForgotPassword && (
                        <div className="auth-tab-switch">
                            <button 
                                type="button" 
                                className={`auth-tab-btn ${!isSignUp ? 'active' : ''}`}
                                onClick={() => { setIsSignUp(false); setError(null); }}
                            >
                                <i className="fa-solid fa-arrow-right-to-bracket"></i>
                                <span>{isAm ? 'ግባ' : 'Sign In'}</span>
                            </button>
                            <button 
                                type="button" 
                                className={`auth-tab-btn ${isSignUp ? 'active' : ''}`}
                                onClick={() => { setIsSignUp(true); setError(null); }}
                            >
                                <i className="fa-solid fa-user-plus"></i>
                                <span>{isAm ? 'አዲስ ተማሪ' : 'New Student'}</span>
                            </button>
                        </div>
                    )}

                {error && <div className="auth-error">{error}</div>}

                <form onSubmit={isForgotPassword ? handleForgotPassword : handleEmailAuth}>
                    {!isForgotPassword && (
                        <div className={`input-group dynamic-field ${isSignUp ? 'is-visible' : ''}`}>
                            <input 
                                type="text" 
                                className="auth-input" 
                                placeholder={isAm ? "ሙሉ ስም" : "Full Name"} 
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                required={isSignUp}
                            />
                            <i className="fas fa-user input-icon"></i>
                        </div>
                    )}

                    <div className="input-group">
                        <input 
                            type={isSignUp || isForgotPassword ? "email" : "text"} 
                            className="auth-input" 
                            placeholder={isSignUp ? (isAm ? "የኢሜይል አድራሻ" : "Email address") : (isForgotPassword ? (isAm ? "የማረጋገጫ ኢሜይል አድራሻ" : "Email address for recovery") : (isAm ? "ኢሜይል ወይም ስልክ (ለምሳሌ 09...)" : "Email or Phone (e.g. 09...)"))} 
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                        />
                        <i className={`fas ${isSignUp || isForgotPassword || email.includes('@') ? "fa-envelope" : "fa-user-tag"} input-icon`}></i>
                    </div>

                    {isSignUp && !isForgotPassword && (
                        <>
                            <div className="input-group">
                                <input 
                                    type="tel" 
                                    className="auth-input" 
                                    placeholder={isAm ? "ስልክ (ለምሳሌ 0912...)" : "Phone (e.g. 0912...)"} 
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    required
                                    style={phoneStatus === 'taken' || phoneStatus === 'invalid' ? { borderColor: '#ff5f5f' } : (phoneStatus === 'available' ? { borderColor: 'var(--accent-teal)' } : {})}
                                />
                                <i className="fas fa-phone input-icon" style={phoneStatus === 'taken' || phoneStatus === 'invalid' ? { color: '#ff5f5f' } : (phoneStatus === 'available' ? { color: 'var(--accent-teal)' } : {})}></i>
                                {phone !== '' && phoneStatus !== 'idle' && (
                                    <div style={{marginTop: '6px', fontSize: '0.75rem', fontWeight: 500, color: (phoneStatus === 'taken' || phoneStatus === 'invalid') ? '#ff5f5f' : 'var(--accent-teal)', display: 'flex', alignItems: 'center', gap: '6px', paddingLeft: '4px'}}>
                                        {phoneStatus === 'checking' && <><i className="fas fa-circle-notch fa-spin"></i> {isAm ? 'ይዘቱን በማረጋገጥ ላይ...' : 'Checking availability...'}</>}
                                        {phoneStatus === 'invalid' && <><i className="fas fa-exclamation-circle"></i> {isAm ? 'ትክክለኛ የኢትዮጵያ ስልክ ቁጥር ያስገቡ።' : 'Enter a valid Ethiopian phone number.'}</>}
                                        {phoneStatus === 'taken' && <><i className="fas fa-times-circle"></i> {isAm ? 'ይህ ስልክ ቁጥር ቀድሞ ተመዝግቧል።' : 'This phone number is already registered.'}</>}
                                        {phoneStatus === 'error' && <><i className="fas fa-exclamation-triangle"></i> {isAm ? 'የኔትወርክ ችግር።' : 'Connection error.'}</>}
                                        {phoneStatus === 'available' && <><i className="fas fa-check-circle"></i> {isAm ? 'ስልክ ቁጥሩ ዝግጁ ነው።' : 'Phone number available.'}</>}
                                    </div>
                                )}
                            </div>
                            <div className="commitment-note">
                                <i className="fas fa-shield-halved"></i>
                                <p><strong>{isAm ? 'ደህንነቱ የተጠበቀ መለያ፦' : 'Secure Identity:'}</strong> {isAm ? 'እባክዎ ትክክለኛ ስልክ ቁጥር ያስገቡ። ለሽልማት፣ ለመለያ ማግኛ እና ለግቢ ግሩፖች ይጠቅማል።' : 'Please provide an accurate number. It is used for rewards, account recovery, and regional study groups.'}</p>
                            </div>
                        </>
                    )}

                    {!isForgotPassword && (
                        <>
                            <div className="input-group">
                                <input 
                                    type="password" 
                                    className="auth-input" 
                                    placeholder={isAm ? "የይለፍ ቃል" : "Password"} 
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    required
                                />
                                <i className="fas fa-lock input-icon"></i>
                            </div>
                            {!isSignUp && (
                                <div style={{ textAlign: 'right', marginBottom: '1rem' }}>
                                    <button type="button" style={{ background: 'none', border: 'none', color: '#888', fontSize: '0.8rem', cursor: 'pointer', fontFamily: 'Poppins', fontWeight: '500' }} onClick={() => setIsForgotPassword(true)}>
                                        {isAm ? 'የይለፍ ቃል ረሱ?' : 'Forgot Password?'}
                                    </button>
                                </div>
                            )}
                        </>
                    )}

                    <button type="submit" className="auth-submit-btn" disabled={loading || (isSignUp && !isForgotPassword && (phoneStatus === 'taken' || phoneStatus === 'invalid' || phoneStatus === 'checking'))}>
                        {loading ? <i className="fas fa-circle-notch fa-spin"></i> : (isForgotPassword ? (isAm ? 'ሊንክ ላክ' : 'Send Link') : isSignUp ? (isAm ? 'ይመዝገቡ' : 'Sign Up') : (isAm ? 'ይግቡ' : 'Sign In'))}
                    </button>
                </form>

                {!isForgotPassword ? (
                    <>
                        <div className="auth-divider">
                            <span>{isAm ? 'ወይም በዚህ ይቀጥሉ' : 'Or continue with'}</span>
                        </div>

                        <button className="google-btn" onClick={handleGoogleAuth} type="button">
                            <svg className="google-icon" viewBox="0 0 24 24">
                                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                            </svg>
                            Google
                        </button>

                        <button className="telegram-btn" type="button" disabled={tgLoading} onClick={async () => {
                            setTgLoading(true);
                            setError(null);
                            try {
                                await startTelegramOidc({ mode: 'login' });
                            } catch (err) {
                                setTgLoading(false);
                                if (err?.message === 'PREVIEW_UNSUPPORTED') {
                                    setNotice({
                                        title: "Live Domain Required",
                                        message: "Telegram login requires a registered HTTPS domain (or localhost) and cannot run inside an IDE preview frame. Open your live LinkUp URL to test it.",
                                        type: "telegram",
                                        actionLabel: "Got it"
                                    });
                                } else {
                                    setError(err?.message || "Could not start Telegram login.");
                                }
                            }
                        }}>
                            {tgLoading ? <i className="fas fa-circle-notch fa-spin"></i> : <i className="fab fa-telegram"></i>} {isAm ? 'በTelegram ይግቡ' : 'Log in with Telegram'}
                        </button>
                    </>
                ) : (
                    <div className="auth-footer">
                        <button type="button" onClick={() => setIsForgotPassword(false)}>
                            <i className="fas fa-arrow-left"></i> {isAm ? 'ወደ መግቢያ ተመለስ' : 'Back to Sign In'}
                        </button>
                    </div>
                )}

                {/* The Academic Consortium & Engine Network */}
                <div className="ecosystem-container">
                    <div className="ecosystem-consortium-grid">
                        {/* 1. Independent Curriculum Alignment */}
                        <div className="consortium-card moe-card" onClick={() => setShowMoeDisclaimer(true)} title="Tap to read curriculum alignment disclosure">
                            <div className="consortium-medallion silver-ring">
                                <img 
                                    src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/public_assets/moe_logo.png" 
                                    alt="Ministry of Education" 
                                    onError={(e) => { 
                                        e.target.style.display = 'none'; 
                                        if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex'; 
                                    }}
                                />
                                <div className="consortium-icon silver-icon" style={{ display: 'none' }}>
                                    <i className="fa-solid fa-landmark"></i>
                                </div>
                            </div>
                            <span className="consortium-label moe-label">
                                MoE Aligned <i className="fa-solid fa-circle-info"></i>
                            </span>
                        </div>

                        {/* 2. Platform Technology & Content Engines (Underline Bridge) */}
                        <div className="consortium-engines-wrapper">
                            <div className="engines-row">
                                <div className="consortium-card">
                                    <div className="consortium-medallion">
                                        <img 
                                            src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/public_assets/heaven_logo.png" 
                                            alt="Heaven Academy" 
                                            onError={(e) => { 
                                                e.target.style.display = 'none'; 
                                                if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex'; 
                                            }}
                                        />
                                        <div className="consortium-icon" style={{ display: 'none' }}>
                                            <i className="fa-solid fa-graduation-cap"></i>
                                        </div>
                                    </div>
                                    <span className="consortium-label">Exam Vault</span>
                                </div>

                                <div className="consortium-card">
                                    <div className="consortium-medallion">
                                        <img 
                                            src="https://linkup-gateway.getyeteklu2.workers.dev/storage/v1/object/public/public_assets/gibinews_logo.png" 
                                            alt="Gibi News" 
                                            onError={(e) => { 
                                                e.target.style.display = 'none'; 
                                                if (e.target.nextSibling) e.target.nextSibling.style.display = 'flex'; 
                                            }}
                                        />
                                        <div className="consortium-icon" style={{ display: 'none' }}>
                                            <i className="fa-solid fa-satellite-dish"></i>
                                        </div>
                                    </div>
                                    <span className="consortium-label">Campus Wire</span>
                                </div>

                                <div className="consortium-card">
                                    <div className="consortium-medallion">
                                        <div className="consortium-icon">
                                            <i className="fa-solid fa-users"></i>
                                        </div>
                                    </div>
                                    <span className="consortium-label">Squad Graph</span>
                                </div>
                            </div>

                            <div className="engines-underline-bridge">
                                <span className="bridge-line"></span>
                                <span className="bridge-text">POWERED BY</span>
                                <span className="bridge-line"></span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    </div>
    );
};

export default Auth;