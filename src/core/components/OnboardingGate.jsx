import React, { useState, useEffect } from 'react';
import { supabase, translateText, normalizeCourseKey, formatCourseCodeLabel, MAX_ENROLLED_COURSES } from '@linkup-platform/sdk-core';
import AvatarCropperModal from './AvatarCropperModal.jsx';
import ProfileAvatarPicker from './ProfileAvatarPicker.jsx';
import UsernameField from './UsernameField.jsx';
import { useUsernameCheck } from '../hooks/useUsernameCheck.js';
import { usePhoneCheck } from '../hooks/usePhoneCheck.js';
import { startTelegramOidc } from '../utils/telegramOidc.js';
import './OnboardingGate.css';

const OnboardingGate = ({ userProfile, sessionUser, onComplete }) => {
    const t = (key, fb) => translateText(null, key, fb);
    // Phase 1 State (Identity)
    const [phase, setPhase] = useState(1);
    const [sureName, setSureName] = useState('');
    const [fatherName, setFatherName] = useState('');
    const [username, setUsername] = useState('');
    const [phone, setPhone] = useState('');
    const [sex, setSex] = useState(userProfile?.sex || sessionUser?.user_metadata?.sex || '');
    const status = useUsernameCheck(username, '');
    const { status: phoneStatus, meta: phoneMeta } = usePhoneCheck(phone, userProfile?.phone || '');
    const [loading, setLoading] = useState(false);
    const [claimError, setClaimError] = useState(null);
    const [initialized, setInitialized] = useState(false);
    const [selectedFile, setSelectedFile] = useState(null);
    const [croppedAvatar, setCroppedAvatar] = useState(null);
    const [syncedAvatar, setSyncedAvatar] = useState(null);

    const [localTelegramVerified, setLocalTelegramVerified] = useState(false);
    const [isLinking, setIsLinking] = useState(false);

    useEffect(() => {
        setLocalTelegramVerified(!!((userProfile?.registered_with_telegram || sessionUser?.user_metadata?.registered_with_telegram) && (userProfile?.phone || sessionUser?.user_metadata?.phone)));
    }, [userProfile, sessionUser]);
    // Sync phone/name/avatar when verified via Telegram OIDC return and restore draft inputs
    useEffect(() => {
        if (userProfile?.registered_with_telegram && userProfile?.phone) {
            setPhone(userProfile.phone);
            setLocalTelegramVerified(true);
            if (userProfile.avatar_url) {
                setSyncedAvatar(userProfile.avatar_url);
            }
        }
    }, [userProfile?.registered_with_telegram, userProfile?.phone, userProfile?.avatar_url]);

    useEffect(() => {
        try {
            const rawDraft = sessionStorage.getItem('linkup_onboarding_draft');
            if (rawDraft) {
                const draft = JSON.parse(rawDraft);
                sessionStorage.removeItem('linkup_onboarding_draft');
                if (draft.sureName) setSureName(draft.sureName);
                if (draft.fatherName) setFatherName(draft.fatherName);
                if (draft.username) setUsername(draft.username);
                if (draft.sex) setSex(draft.sex);
            }
        } catch (e) {}
    }, []);

    // Realtime Listener for Auto-Magic Migration
    useEffect(() => {
        const targetId = userProfile?.id || sessionUser?.id;
        if (!targetId) return;

        const channel = supabase.channel('onboarding_profile_sync')
            .on('postgres_changes', { 
                event: 'UPDATE', 
                schema: 'public', 
                table: 'profiles', 
                filter: `id=eq.${targetId}` 
            }, (payload) => {
                const updatedProfile = payload.new;
                if (updatedProfile.registered_with_telegram && updatedProfile.phone) {
                    setPhone(updatedProfile.phone);
                    setLocalTelegramVerified(true);
                    
                    // Instantly reflect enriched Telegram data grabbed by the worker
                    if (updatedProfile.avatar_url) {
                        setSyncedAvatar(updatedProfile.avatar_url);
                    }
                    if (updatedProfile.full_name && updatedProfile.full_name !== 'New Scholar') {
                        const parts = updatedProfile.full_name.trim().split(' ');
                        setSureName(parts[0] || '');
                        setFatherName(parts.slice(1).join(' ') || '');
                    }
                }
            })
            .subscribe();

        return () => supabase.removeChannel(channel);
    }, [userProfile?.id, sessionUser?.id]);
  
    // Phase 2 State (Academic Wizard)
    const [stepIndex, setStepIndex] = useState(0);
    const [universities, setUniversities] = useState([]);
    const [availableCourses, setAvailableCourses] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(true);
    const [courseLimitNotice, setCourseLimitNotice] = useState(false);
    const [academicData, setAcademicData] = useState({
        university_id: '',
        program: '',
        department: '',
        stream: '',
        target_department: '',
        year: '',
        enrolled_courses: []
    });
  
    useEffect(() => {
        const fetchUnis = async () => {
            const { data } = await supabase.from('universities').select('id, name').order('name');
            if (data) setUniversities(data);
        };
        const fetchCourses = async () => {
            setLoadingCourses(true);
            try {
                const { data } = await supabase
                    .from('books')
                    .select('course_code, title, friendly_name, icon')
                    .eq('is_published', true)
                    .order('title', { ascending: true });
                if (Array.isArray(data)) {
                    const seen = new Set();
                    const list = [];
                    data.forEach(b => {
                        const key = normalizeCourseKey(b.course_code);
                        if (!key || seen.has(key)) return;
                        seen.add(key);
                        list.push({
                            key,
                            codeLabel: formatCourseCodeLabel(b.course_code),
                            name: b.friendly_name || (b.title || '').replace(/^General\s+/i, '') || key,
                            icon: b.icon || 'fa-book-open'
                        });
                    });
                    list.sort((a, b) => a.name.localeCompare(b.name));
                    setAvailableCourses(list);
                }
            } catch (e) {}
            setLoadingCourses(false);
        };
        fetchUnis();
        fetchCourses();
    }, []);
  
    useEffect(() => {
      if (initialized) return;
      
      const initialFullName = userProfile?.full_name || sessionUser?.user_metadata?.full_name || sessionUser?.user_metadata?.name || '';
      const parts = initialFullName.trim().split(' ');
      
      let defaultSure = '';
      let defaultFather = '';
      
      if (parts.length > 0 && parts[0]) {
        defaultSure = parts[0];
        if (parts.length > 1) {
          defaultFather = parts.slice(1).join(' ');
        }
      }
      
          setSureName(defaultSure);
    setFatherName(defaultFather);
    setPhone(userProfile?.phone || sessionUser?.user_metadata?.phone || '');

    setInitialized(true); // Lock instantly to prevent React 18 Strict Mode double-firing

    const resolveUsernameSuggestion = async () => {
        const tgUsername = userProfile?.telegram_username || sessionUser?.user_metadata?.telegram_username;
        
        if (tgUsername) {
            // Normalize Telegram's handle to match platform regex requirements
            let base = tgUsername.toLowerCase().replace(/[^a-z0-9_]/g, '_').substring(0, 20);
            while (base.startsWith('_')) base = base.substring(1);
            if (base.length > 0 && base.length < 3) base = base.padEnd(3, 'x');
            
            // Check direct availability
            const { data: isAvailable } = await supabase.rpc('check_username_available', { req_username: base });
            if (isAvailable) {
                setUsername(base);
                return;
            }
            
            // Group and User naming collision resolution algorithm
            let counter = 1;
            while (true) {
                const suffix = counter.toString();
                const candidate = base.substring(0, 20 - suffix.length) + suffix;
                
                const { data: checkNext } = await supabase.rpc('check_username_available', { req_username: candidate });
                if (checkNext) {
                    setUsername(candidate);
                    break;
                }
                counter++;
                if (counter > 100) break; // Infinite loop block
            }
        } else {
            // Standard fallback suggestion
            let baseForUsername = initialFullName || sessionUser?.email?.split('@')[0] || '';
            let suggestion = baseForUsername.toLowerCase().replace(/[^a-z0-9_]/g, '_').substring(0, 20);
            while(suggestion.startsWith('_')) suggestion = suggestion.substring(1);
            if (suggestion.length > 0 && suggestion.length < 3) suggestion = suggestion.padEnd(3, 'x');
            
            if (suggestion) {
                setUsername(suggestion);
            }
        }
    };

    resolveUsernameSuggestion();
  }, [userProfile, sessionUser, initialized]);
  
    useEffect(() => {
      if (username) {
          const cleanUsername = username.toLowerCase().trim();
          if (username !== cleanUsername) setUsername(cleanUsername);
      }
    }, [username]);
  
    const getWizardSteps = () => {
        const base = ['intro', 'university', 'program', 'department'];
        if (!academicData.department) return base;
        if (academicData.department === 'Freshman') {
            return [...base, 'stream', 'target_department', 'courses', 'finish'];
        } else {
            return [...base, 'year', 'courses', 'finish'];
        }
    };
  
    const wizardSteps = getWizardSteps();
    const currentWizardId = wizardSteps[stepIndex];
  
    const handleNextPhase = () => {
        if (status !== 'available' || sureName.trim().length < 2 || !sex || (!localTelegramVerified && phoneStatus !== 'available')) {
            if (!sex) {
                setClaimError("Please select your gender/sex to personalize your academic experience.");
                return;
            }
            if (!localTelegramVerified && phoneStatus !== 'available' && phone.length > 0) {
                setClaimError("Please provide a valid and available phone number.");
            }
            return;
        }
        setClaimError(null);
        setPhase(2);
    };
  
    const handleFinalSubmit = async () => {
        setLoading(true);
        setClaimError(null);
        
        const finalFullName = fatherName.trim() ? `${sureName.trim()} ${fatherName.trim()}` : sureName.trim();
        let finalAvatarUrl = userProfile?.avatar_url || sessionUser?.user_metadata?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(finalFullName)}&background=1e1e1e&color=42d7b8&size=256`;
        
        try {
            const targetId = userProfile?.id || sessionUser?.id;
            if (croppedAvatar?.blob) {
                const arrayBuffer = await croppedAvatar.blob.arrayBuffer();
                const filePath = `${targetId}/avatar_${Date.now()}.png`;
                const { error: uploadError } = await supabase.storage
                    .from('avatars')
                    .upload(filePath, arrayBuffer, { contentType: 'image/png', upsert: true });
                
                if (uploadError) throw uploadError;
                const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
                finalAvatarUrl = publicUrl;
            }
  
            let normalizedPhone = phone.replace(/[\s\-()]/g, '');
            if (normalizedPhone && !normalizedPhone.startsWith('+')) {
                if (normalizedPhone.startsWith('0')) {
                    normalizedPhone = '+251' + normalizedPhone.substring(1);
                } else {
                    normalizedPhone = '+' + normalizedPhone;
                }
            }

            const normalizedEnrolled = Array.isArray(academicData.enrolled_courses)
                ? Array.from(new Set(academicData.enrolled_courses.map(normalizeCourseKey).filter(Boolean)))
                : [];

            const updatePayload = {
                username: username,
                full_name: finalFullName,
                avatar_url: finalAvatarUrl,
                phone: normalizedPhone || null,
                sex: sex || null,
                university_id: academicData.university_id || null,
                program: academicData.program || null,
                department: academicData.department || null,
                year: academicData.year || null,
                freshman_stream: academicData.stream || null,
                target_department: academicData.target_department || null,
                enrolled_courses: normalizedEnrolled.length > 0 ? normalizedEnrolled : null
            };
  
            const { error } = await supabase.from('profiles').update(updatePayload).eq('id', targetId);
            if (error) throw error;
            
            onComplete(username, finalFullName, finalAvatarUrl, updatePayload);
        } catch (err) {
            console.error("Profile update failed:", err);
            const errMsg = err?.message || "Failed to save profile. Please try again.";
            const isIdentityConflict = /profiles_phone|username|unique constraint|duplicate key/i.test(errMsg);
            setClaimError(isIdentityConflict && /phone/i.test(errMsg)
                ? "This phone number is already linked to another account. Please update it or verify via Telegram."
                : errMsg);
            setLoading(false);
            if (isIdentityConflict) {
                setPhase(1);
            }
        }
    };
  
    const displayAvatar = croppedAvatar?.url || syncedAvatar || userProfile?.avatar_url || sessionUser?.user_metadata?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(sureName || 'Scholar')}&background=1e1e1e&color=42d7b8&size=256`;
    const displayFullName = `${sureName} ${fatherName}`.trim() || 'Scholar';
  
    const advanceWizard = () => setStepIndex(p => Math.min(p + 1, wizardSteps.length - 1));
    const backWizard = () => {
        if (stepIndex === 0) setPhase(1);
        else setStepIndex(p => Math.max(p - 1, 0));
    };
    const selectDataAndAdvance = (key, value) => {
        setAcademicData(p => ({ ...p, [key]: value }));
        setTimeout(advanceWizard, 250);
    };
  
    const DEPARTMENTS = ['Freshman', 'Computer Science', 'Software Engineering', 'Management', 'Economics', 'Electrical Engineering', 'Mechanical Engineering', 'Health', 'Other'];
    const YEARS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
  
    return (
      <div className="onboarding-overlay">
        {selectedFile && (
            <AvatarCropperModal 
                imageFile={selectedFile} 
                onCancel={() => setSelectedFile(null)} 
                onSave={(blob) => {
                    const url = URL.createObjectURL(blob);
                    setCroppedAvatar({ blob, url });
                    setSelectedFile(null);
                }}
            />
        )}
        
        <div className="ambient-elegant-bg"></div>
  
        {phase === 1 && (
            <div className="onboarding-card">
              <h2 className="onboarding-title">{t('onboarding_set_up_profile', 'Set up your profile')}</h2>
              <p className="onboarding-subtitle">{t('onboarding_review_details', 'Review your details and secure your unique handle.')}</p>
  
              <ProfileAvatarPicker 
                  displayAvatar={displayAvatar}
                  displayFullName={displayFullName}
                  username={username}
                  onFileSelect={setSelectedFile}
                  disabled={loading}
              />
  
              <div className="onboarding-form">
                <div className="input-row">
                  <div className="input-group-sm">
                    <label>{t('auth_sure_name', 'Sure Name')}</label>
                    <input type="text" placeholder={t('onb_first_name_ph', 'First name')} value={sureName} onChange={e => setSureName(e.target.value)} disabled={loading} />
                  </div>
                  <div className="input-group-sm">
                    <label>{t('auth_father_name', 'Father Name')} <span className="optional-tag">({t('common_optional', 'Opt')})</span></label>
                    <input type="text" placeholder={t('onb_last_name_ph', 'Last name')} value={fatherName} onChange={e => setFatherName(e.target.value)} disabled={loading} />
                  </div>
                </div>
  
                                <UsernameField 
                    username={username}
                    setUsername={setUsername}
                    status={status}
                    disabled={loading}
                />

                <div className="input-group-sm">
                    <label>{t('auth_gender', 'Gender / ጾታ')}</label>
                    <div className="sex-selector-row">
                        <button
                            type="button"
                            className={`sex-card ${sex === 'male' ? 'active' : ''}`}
                            onClick={() => setSex('male')}
                            disabled={loading}
                        >
                            <span className="sex-icon">👨</span>
                            <div className="sex-labels">
                                <span className="sex-primary">ወንድ</span>
                                <span className="sex-sub">Male</span>
                            </div>
                        </button>
                        <button
                            type="button"
                            className={`sex-card ${sex === 'female' ? 'active' : ''}`}
                            onClick={() => setSex('female')}
                            disabled={loading}
                        >
                            <span className="sex-icon">👩</span>
                            <div className="sex-labels">
                                <span className="sex-primary">ሴት</span>
                                <span className="sex-sub">Female</span>
                            </div>
                        </button>
                    </div>
                </div>

                <div className="input-group-sm">
                  <label>{t('editor_phone_number', 'Phone Number')}</label>
                  <div className={`handle-input-wrapper status-${localTelegramVerified ? 'available' : phoneStatus}`}>
                    <span className="handle-prefix" style={{fontSize: '0.9rem'}}><i className="fas fa-phone"></i></span>
                    <input 
                      type="tel" 
                      placeholder={t('onb_phone_ph', '09... or +251...')}
                      value={phone}
                      onChange={e => setPhone(e.target.value)}
                      disabled={loading || localTelegramVerified}
                    />
                    <div className="handle-status-icon">
                      {localTelegramVerified ? (
                        <i className="fas fa-lock" style={{color: 'var(--accent-teal)'}}></i>
                      ) : (
                        phoneStatus === 'checking' ? <i className="fas fa-circle-notch fa-spin"></i> :
                        phoneStatus === 'available' ? <i className="fas fa-check"></i> :
                        phoneStatus === 'taken' ? <i className="fas fa-times"></i> :
                        phoneStatus === 'invalid' ? <i className="fas fa-exclamation"></i> : null
                      )}
                    </div>
                  </div>
                  
                  {!localTelegramVerified && phoneStatus === 'taken' ? (
                      <div className="commitment-note" style={{ marginTop: '10px', marginBottom: '0', background: 'rgba(255, 95, 95, 0.05)', borderColor: 'rgba(255, 95, 95, 0.2)' }}>
                          <i className="fas fa-exclamation-circle" style={{color: '#ff5f5f'}}></i>
                          <div style={{ flex: 1 }}>
                              <p style={{ color: '#ff5f5f', fontWeight: 600, fontSize: '0.8rem', marginBottom: '4px' }}>Phone Already Linked</p>
                              
                              {phoneMeta?.is_transient ? (
                                  <>
                                      <p style={{ color: '#ccc', marginBottom: '10px' }}>This number is associated with a temporary guest profile. Verify ownership via Telegram to securely merge your records.</p>
                                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                                          <button 
                                              onClick={(e) => { e.preventDefault(); supabase.auth.signOut(); }}
                                              style={{ padding: '8px 12px', borderRadius: '8px', background: 'transparent', border: '1px solid rgba(255,255,255,0.1)', color: '#aaa', fontSize: '0.8rem', cursor: 'pointer', flex: '1 1 auto' }}
                                          >
                                              Sign Out
                                          </button>
                                          <button 
                                              onClick={async (e) => {
                                                  e.preventDefault();
                                                  setIsLinking(true);
                                                  setClaimError(null);
                                                  try {
                                                      sessionStorage.setItem('linkup_onboarding_draft', JSON.stringify({
                                                          sureName,
                                                          fatherName,
                                                          username,
                                                          sex
                                                      }));
                                                      await startTelegramOidc({ mode: 'link' });
                                                  } catch (err) {
                                                      setIsLinking(false);
                                                      setClaimError(err.message === 'PREVIEW_UNSUPPORTED'
                                                          ? "Telegram verification requires a live HTTPS domain or localhost."
                                                          : err.message);
                                                  }
                                              }}
                                              disabled={isLinking}
                                              style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(41, 169, 234, 0.1)', color: '#29A9EA', border: '1px solid rgba(41, 169, 234, 0.3)', fontSize: '0.8rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px', flex: '2 1 auto' }}
                                          >
                                              {isLinking ? <i className="fas fa-circle-notch fa-spin"></i> : <><i className="fab fa-telegram"></i> Verify via Telegram</>}
                                          </button>
                                      </div>
                                  </>
                              ) : (
                                  <>
                                      <p style={{ color: '#ccc', marginBottom: '10px' }}>
                                          This phone number is linked to an active account with the email <strong>{phoneMeta?.masked_email}</strong>. 
                                          To protect your academic progress, these sessions cannot be merged.
                                      </p>
                                      <p style={{ color: '#aaa', fontSize: '0.75rem', marginBottom: '12px' }}>
                                          If you want to use this email instead, please sign into your original account, go to Account & Registry, and update your email address there.
                                      </p>
                                      <div style={{ display: 'flex', gap: '8px' }}>
                                          <button 
                                              onClick={(e) => { e.preventDefault(); supabase.auth.signOut(); }}
                                              style={{ padding: '8px 12px', borderRadius: '8px', background: 'rgba(255, 255, 255, 0.1)', color: 'white', border: 'none', fontSize: '0.8rem', cursor: 'pointer', width: '100%', fontWeight: 600 }}
                                          >
                                              Sign Out to Switch Accounts
                                          </button>
                                      </div>
                                  </>
                              )}
                          </div>
                      </div>
                  ) : (
                      <>
                          {!localTelegramVerified && phoneStatus !== 'idle' && (
                              <div className="handle-hint" style={{marginTop: '4px', fontSize: '0.75rem', fontWeight: 500, color: phoneStatus === 'invalid' ? '#ff5f5f' : 'var(--accent-teal)', paddingLeft: '4px'}}>
                                  {phoneStatus === 'invalid' && t('editor_phone_invalid', 'Enter a valid Ethiopian phone number (e.g. 09... or +251...).')}
                                  {phoneStatus === 'error' && t('usr_error', 'Connection error. Try again.')}
                                  {phoneStatus === 'available' && t('editor_phone_avail', 'Looks great! Phone number is available.')}
                              </div>
                          )}
                          <div className="commitment-note" style={{marginTop: '10px', marginBottom: '0'}}>
                              <i className={localTelegramVerified ? "fas fa-shield-halved" : "fas fa-circle-info"}></i>
                              <p>
                                {localTelegramVerified ? (
                                  <span>{t('onb_phone_locked_note', 'Verified and locked via Telegram login.')}</span>
                                ) : (
                                  <span dangerouslySetInnerHTML={{ __html: t('onb_phone_rewards_note', 'Used for <strong>rewards</strong> and secure account access.') }} />
                                )}
                              </p>
                          </div>
                      </>
                  )}
                </div>
  
                {phase === 1 && claimError && <div className="onboarding-error-alert">{claimError}</div>}
  
                <button className="onboarding-submit-btn" disabled={status !== 'available' || sureName.trim().length < 2 || (!localTelegramVerified && phoneStatus !== 'available')} onClick={handleNextPhase}>
                  {t('common_continue', 'Continue')} <i className="fas fa-arrow-right" style={{marginLeft: '8px'}}></i>
                </button>
              </div>
            </div>
        )}
  
        {phase === 2 && (
            <div className={`onboarding-card ${currentWizardId === 'courses' ? 'is-wide-step' : ''}`}>
                <div className="wizard-progress-bar">
                    <div className="wizard-progress-fill" style={{ width: `${(stepIndex / (wizardSteps.length - 1)) * 100}%` }}></div>
                </div>
  
                {currentWizardId === 'intro' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onb_curate_title', 'Curate Your Space')}</h2>
                        <p className="onboarding-subtitle" style={{marginTop:'1rem'}}>{t('onb_curate_sub', 'To personalize your study materials, exams, and Miron AI tutor, we need a few details about your academic journey.')}</p>
                        <div style={{textAlign:'center', marginTop:'2rem', marginBottom: '1rem'}}>
                            <i className="fas fa-graduation-cap" style={{fontSize:'5rem', color:'var(--accent-teal)', filter: 'drop-shadow(0 0 20px rgba(66, 215, 184, 0.3))'}}></i>
                        </div>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard}>{t('onb_lets_go', "Let's Go")}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'university' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onboarding_select_university', 'Select University')}</h2>
                        <p className="onboarding-subtitle">{t('onboarding_where_studying', 'Where are you studying?')}</p>
                        <select 
                            className="wizard-select" 
                            value={academicData.university_id} 
                            onChange={e => setAcademicData(p => ({...p, university_id: e.target.value}))}
                        >
                            <option value="" disabled>{t('onb_choose_uni', 'Choose your university...')}</option>
                            {universities.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                        </select>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard} disabled={!academicData.university_id}>{t('common_next', 'Next')}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'program' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onboarding_program_type', 'Program Type')}</h2>
                        <div className="wizard-options-grid single-col">
                            {['Regular', 'Extension'].map(o => (
                                <div key={o} className={`wizard-option-card ${academicData.program === o ? 'active' : ''}`} onClick={() => selectDataAndAdvance('program', o)}>{o}</div>
                            ))}
                        </div>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard} disabled={!academicData.program}>{t('common_next', 'Next')}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'department' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onboarding_department', 'Department')}</h2>
                        <div className="wizard-options-grid">
                            {DEPARTMENTS.map(o => (
                                <div key={o} className={`wizard-option-card ${academicData.department === o ? 'active' : ''}`} onClick={() => selectDataAndAdvance('department', o)}>{o}</div>
                            ))}
                        </div>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard} disabled={!academicData.department}>{t('common_next', 'Next')}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'stream' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onboarding_freshman_stream', 'Freshman Stream')}</h2>
                        <div className="wizard-options-grid single-col">
                            {['Natural Science', 'Social Science'].map(o => (
                                <div key={o} className={`wizard-option-card ${academicData.stream === o ? 'active' : ''}`} onClick={() => selectDataAndAdvance('stream', o)}>{o}</div>
                            ))}
                        </div>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard} disabled={!academicData.stream}>{t('common_next', 'Next')}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'target_department' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onboarding_target_department', 'Target Department')}</h2>
                        <p className="onboarding-subtitle">{t('onb_target_dept_sub', 'What do you want to join next year?')}</p>
                        <div className="wizard-options-grid">
                            {DEPARTMENTS.filter(d => d !== 'Freshman').map(o => (
                                <div key={o} className={`wizard-option-card ${academicData.target_department === o ? 'active' : ''}`} onClick={() => selectDataAndAdvance('target_department', o)}>{o}</div>
                            ))}
                        </div>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard} disabled={!academicData.target_department}>{t('common_next', 'Next')}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'year' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onboarding_current_year', 'Current Year')}</h2>
                        <div className="wizard-options-grid">
                            {YEARS.map(o => (
                                <div key={o} className={`wizard-option-card ${academicData.year === o ? 'active' : ''}`} onClick={() => selectDataAndAdvance('year', o)}>{o}</div>
                            ))}
                        </div>
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={advanceWizard} disabled={!academicData.year}>{t('common_next', 'Next')}</button>
                        </div>
                    </div>
                )}
  
                {currentWizardId === 'courses' && (
                    <div className="wizard-step">
                        <h2 className="onboarding-title">{t('onb_courses_title', 'Your Courses This Semester')}</h2>
                        <p className="onboarding-subtitle">{t('onb_courses_sub', 'Pick the courses you are taking so we keep your app focused and clutter-free.')}</p>
                        {academicData.enrolled_courses.length > 0 && (
                            <div className="wizard-courses-count-pill">
                                <i className="fas fa-check-circle"></i>
                                <span>
                                    {t('courses_limit_counter', '{count} / {max} selected')
                                        .replace('{count}', String(academicData.enrolled_courses.length))
                                        .replace('{max}', String(MAX_ENROLLED_COURSES))}
                                </span>
                            </div>
                        )}
                        {courseLimitNotice && (
                            <div className="onboarding-error-alert" style={{ marginTop: '0.5rem', padding: '8px 10px', fontSize: '0.76rem' }}>
                                {t('courses_limit_reached', 'You can select up to {max} courses per semester.').replace('{max}', String(MAX_ENROLLED_COURSES))}
                            </div>
                        )}
                        {loadingCourses ? (
                            <div className="wizard-courses-loading">
                                <i className="fas fa-circle-notch fa-spin"></i>
                                <span>{t('onb_courses_loading', 'Loading courses...')}</span>
                            </div>
                        ) : availableCourses.length === 0 ? (
                            <p className="onboarding-subtitle" style={{ marginTop: '1.25rem' }}>
                                {t('onb_courses_empty', 'No courses available right now. You can pick them later in Settings.')}
                            </p>
                        ) : (
                            <div className="wizard-courses-grid">
                                {availableCourses.map(course => {
                                    const isPicked = academicData.enrolled_courses.includes(course.key);
                                    return (
                                        <button
                                            key={course.key}
                                            type="button"
                                            className={`wizard-course-chip ${isPicked ? 'active' : ''}`}
                                            onClick={() => {
                                                setAcademicData(prev => {
                                                    const exists = prev.enrolled_courses.includes(course.key);
                                                    if (!exists && prev.enrolled_courses.length >= MAX_ENROLLED_COURSES) {
                                                        setCourseLimitNotice(true);
                                                        setTimeout(() => setCourseLimitNotice(false), 2600);
                                                        return prev;
                                                    }
                                                    setCourseLimitNotice(false);
                                                    const next = exists
                                                        ? prev.enrolled_courses.filter(k => k !== course.key)
                                                        : [...prev.enrolled_courses, course.key].sort();
                                                    return { ...prev, enrolled_courses: next };
                                                });
                                            }}
                                        >
                                            <div className="wcc-left">
                                                <i className={`fa-solid ${course.icon} wcc-icon`}></i>
                                                <div className="wcc-text">
                                                    <span className="wcc-name">{course.name}</span>
                                                    <span className="wcc-code">{course.codeLabel}</span>
                                                </div>
                                            </div>
                                            <span className="wcc-check">
                                                <i className={`fas ${isPicked ? 'fa-check' : 'fa-plus'}`}></i>
                                            </span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                        <button
                            type="button"
                            className="wizard-idk-btn"
                            onClick={() => {
                                setAcademicData(prev => ({ ...prev, enrolled_courses: [] }));
                                advanceWizard();
                            }}
                        >
                            {t('onb_courses_idk', "I don't know yet")}
                        </button>
                        <div className="wizard-nav-row" style={{ marginTop: '0.75rem' }}>
                            <button className="btn-wizard-back" onClick={backWizard}><i className="fas fa-arrow-left"></i></button>
                            <button
                                className="btn-wizard-next"
                                onClick={advanceWizard}
                                disabled={availableCourses.length > 0 && academicData.enrolled_courses.length === 0}
                            >
                                {t('common_next', 'Next')}
                            </button>
                        </div>
                    </div>
                )}
                {currentWizardId === 'finish' && (
                    <div className="wizard-step">
                        <div className="wizard-finish-state">
                            {academicData.department === 'Freshman' ? (
                                <>
                                    <i className="fas fa-rocket wizard-finish-icon"></i>
                                    <h2 className="onboarding-title">{t('onboarding_all_set', "You're all set!")}</h2>
                                    <p>{t('onb_ready_freshman', 'Miron has prepared your Freshman {stream} resources. Your academic hub is ready.').replace('{stream}', academicData.stream || '')}</p>
                                </>
                            ) : (
                                <>
                                    <i className="fas fa-compass wizard-finish-icon" style={{color: '#ffab40', filter: 'drop-shadow(0 0 15px rgba(255, 171, 64, 0.4))'}}></i>
                                    <h2 className="onboarding-title">{t('onb_welcome_title', 'Welcome to LinkUp!')}</h2>
                                    <p dangerouslySetInnerHTML={{ __html: t('onb_ready_dept', 'Curated resources for <strong>{dept}</strong> are currently in development.<br/><br/>In the meantime, you have full access to Global Chat, Personal Notes, and Miron AI.').replace('{dept}', academicData.department || '') }} />
                                </>
                            )}
                        </div>
                        
                        {claimError && <div className="onboarding-error-alert" style={{marginTop:'1.5rem'}}>{claimError}</div>}
                        
                        <div className="wizard-nav-row">
                            <button className="btn-wizard-back" onClick={backWizard} disabled={loading}><i className="fas fa-arrow-left"></i></button>
                            <button className="btn-wizard-next" onClick={handleFinalSubmit} disabled={loading}>
                                {loading ? <i className="fas fa-circle-notch fa-spin"></i> : t('onboarding_enter_dashboard', 'Enter Dashboard')}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        )}
      </div>
    );
};

export default OnboardingGate;