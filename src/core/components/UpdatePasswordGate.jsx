import React, { useState, useRef } from 'react';
import { supabase } from '@linkup-platform/sdk-core';

const UpdatePasswordGate = ({
  tokenHash = null,
  language = null,
  onSessionVerified = null,
  onComplete,
  onCancel
}) => {
  const activeLang = language || localStorage.getItem('linkup_language') || 'en';
  const isAm = activeLang === 'am';

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState(null);
  const [linkInvalid, setLinkInvalid] = useState(false);
  const [success, setSuccess] = useState(false);
  const otpVerifiedRef = useRef(!tokenHash);

  const handleUpdate = async (e) => {
    if (e) e.preventDefault();
    setErrorMsg(null);

    if (password.length < 6) {
      setErrorMsg(isAm ? 'የይለፍ ቃሉ ቢያንስ 6 ቁምፊዎች መሆን አለበት።' : 'Password must be at least 6 characters.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMsg(isAm ? 'ያስገቧቸው የይለፍ ቃሎች አይመሳሰሉም።' : 'Passwords do not match.');
      return;
    }

    setLoading(true);

    try {
      // True Verify-on-Submit: only verify & consume the recovery token when the user submits
      if (tokenHash && !otpVerifiedRef.current) {
        const { error: otpError } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'recovery'
        });

        if (otpError) {
          setLinkInvalid(true);
          setErrorMsg(
            isAm
              ? 'ይህ የይለፍ ቃል ማደሻ ሊንክ ጊዜው አልፎበታል ወይም ቀድሞ ጥቅም ላይ ውሏል። እባክዎ አዲስ ሊንክ ይጠይቁ።'
              : 'This password reset link has expired or was already used. Please request a fresh link.'
          );
          setLoading(false);
          return;
        }

        otpVerifiedRef.current = true;
        if (onSessionVerified) onSessionVerified();
      }

      const { error: updateError } = await supabase.auth.updateUser({ password });

      if (updateError) {
        setErrorMsg(updateError.message || (isAm ? 'የይለፍ ቃል መቀየር አልተቻለም።' : 'Could not update password. Please try again.'));
        setLoading(false);
        return;
      }

      setSuccess(true);
      setLoading(false);
      setTimeout(() => {
        onComplete();
      }, 900);
    } catch (err) {
      setErrorMsg(err?.message || (isAm ? 'ያልተጠበቀ ችግር ተፈጥሯል። እባክዎ እንደገና ይሞክሩ።' : 'Something went wrong. Please try again.'));
      setLoading(false);
    }
  };

  return (
    <div className="onboarding-overlay">
      <div className="ambient-elegant-bg"></div>
      <div className="onboarding-card">
        <div
          style={{
            width: '54px',
            height: '54px',
            borderRadius: '16px',
            margin: '0 auto 1rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.4rem',
            background: linkInvalid
              ? 'rgba(255, 95, 95, 0.14)'
              : success
              ? 'rgba(66, 215, 184, 0.18)'
              : 'rgba(66, 215, 184, 0.12)',
            color: linkInvalid ? '#ff5f5f' : 'var(--accent-teal, #42d7b8)'
          }}
        >
          <i className={`fas ${linkInvalid ? 'fa-link-slash' : success ? 'fa-circle-check' : 'fa-key'}`}></i>
        </div>

        <h2 className="onboarding-title">
          {linkInvalid
            ? (isAm ? 'ሊንኩ ጊዜው አልፎበታል' : 'Link Expired')
            : success
            ? (isAm ? 'የይለፍ ቃል ተቀይሯል!' : 'Password Updated!')
            : (isAm ? 'አዲስ የይለፍ ቃል ያዘጋጁ' : 'Set a New Password')}
        </h2>
        <p className="onboarding-subtitle">
          {linkInvalid
            ? (isAm ? 'ደህንነትዎን ለመጠበቅ ወደ መግቢያ ተመልሰው አዲስ የማደሻ ሊንክ ይጠይቁ።' : 'Return to Sign In and request a new recovery link.')
            : success
            ? (isAm ? 'ወደ LinkUp በማስገባት ላይ...' : 'Signing you into LinkUp...')
            : (isAm ? 'ለአካውንትዎ አዲስ እና ጠንካራ የይለፍ ቃል ያስገቡ።' : 'Choose a strong new password for your account.')}
        </p>

        {errorMsg && (
          <div className="onboarding-error-alert" style={{ marginTop: '1rem', marginBottom: '0.5rem' }}>
            <i className="fas fa-circle-exclamation" style={{ marginRight: '6px' }}></i>
            {errorMsg}
          </div>
        )}

        {!linkInvalid && !success && (
          <form className="onboarding-form" style={{ marginTop: '1rem' }} onSubmit={handleUpdate}>
            <div className="input-group-sm">
              <label>{isAm ? 'አዲስ የይለፍ ቃል' : 'New Password'}</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  placeholder={isAm ? 'ቢያንስ 6 ቁምፊዎች' : 'Min. 6 characters'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  disabled={loading}
                  style={{ width: '100%', paddingRight: '42px', boxSizing: 'border-box' }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(p => !p)}
                  tabIndex={-1}
                  aria-label="Toggle password visibility"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#888',
                    cursor: 'pointer',
                    padding: '4px'
                  }}
                >
                  <i className={`fas ${showPassword ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>

            <div className="input-group-sm">
              <label>{isAm ? 'የይለፍ ቃል ያረጋግጡ' : 'Confirm Password'}</label>
              <div style={{ position: 'relative' }}>
                <input
                  type={showConfirm ? 'text' : 'password'}
                  placeholder={isAm ? 'የይለፍ ቃሉን በድጋሚ ያስገቡ' : 'Repeat new password'}
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  disabled={loading}
                  style={{ width: '100%', paddingRight: '42px', boxSizing: 'border-box' }}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(p => !p)}
                  tabIndex={-1}
                  aria-label="Toggle confirm password visibility"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#888',
                    cursor: 'pointer',
                    padding: '4px'
                  }}
                >
                  <i className={`fas ${showConfirm ? 'fa-eye-slash' : 'fa-eye'}`}></i>
                </button>
              </div>
            </div>

            <button
              type="submit"
              className="onboarding-submit-btn"
              disabled={loading || !password || !confirmPassword}
            >
              {loading ? <i className="fas fa-circle-notch fa-spin"></i> : (isAm ? 'የይለፍ ቃል ቀይር' : 'Update Password')}
            </button>
          </form>
        )}

        {!success && onCancel && (
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            style={{
              width: '100%',
              marginTop: '12px',
              padding: '11px',
              borderRadius: '12px',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              background: 'transparent',
              color: '#aaa',
              fontSize: '0.86rem',
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'Poppins, sans-serif'
            }}
          >
            {linkInvalid
              ? (isAm ? 'ወደ መግቢያ ተመለስ' : 'Back to Sign In')
              : otpVerifiedRef.current
              ? (isAm ? 'ሰርዝና ውጣ' : 'Cancel & Sign Out')
              : (isAm ? 'ሰርዝ እና ወደ መግቢያ ተመለስ' : 'Cancel & Back to Sign In')}
          </button>
        )}
      </div>
    </div>
  );
};

export default UpdatePasswordGate;