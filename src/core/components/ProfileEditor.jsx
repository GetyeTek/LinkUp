import React, { useState, useEffect } from 'react';
import { supabase, usePlatform, normalizeCourseKey, formatCourseCodeLabel, MAX_ENROLLED_COURSES } from '@linkup-platform/sdk-core';
import AvatarCropperModal from './AvatarCropperModal.jsx';
import ProfileAvatarPicker from './ProfileAvatarPicker.jsx';
import UsernameField from './UsernameField.jsx';
import { useUsernameCheck } from '../hooks/useUsernameCheck.js';
import { usePhoneCheck } from '../hooks/usePhoneCheck.js';
import { startTelegramOidc } from '../utils/telegramOidc.js';
import './ProfileEditor.css';

const DEPARTMENTS = ['Freshman', 'Computer Science', 'Software Engineering', 'Management', 'Economics', 'Electrical Engineering', 'Mechanical Engineering', 'Health', 'Other'];
const YEARS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];
const PROGRAMS = ['Regular', 'Extension'];
const STREAMS = ['Natural Science', 'Social Science'];

// Reusable Selection Field leading to Modal
const SelectionField = ({ label, value, fieldKey, onOpen, placeholder }) => {
    return (
        <div className="input-group-sm" style={{ marginTop: '1rem' }}>
            <label>{label}</label>
            <div 
                className="pe-dropdown-summary" 
                onClick={() => onOpen(fieldKey, label)}
            >
                <span className={value ? 'has-value' : 'is-empty'}>{value || placeholder || `${label}...`}</span>
                <i className="fas fa-chevron-down"></i>
            </div>
        </div>
    );
};

const ProfileEditor = ({ isOpen, onClose, userProfile, sessionUser, onProfileUpdated, highlightTarget, initialSelectedFile = null, onInitialFileConsumed }) => {
    const { t } = usePlatform();
    const [universities, setUniversities] = useState([]);
    const [saving, setSaving] = useState(false);
    const [alertNotice, setAlertNotice] = useState(null);
    const [originalForm, setOriginalForm] = useState(null);
    const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);
    
    const [selectedFile, setSelectedFile] = useState(null);
    const [croppedAvatar, setCroppedAvatar] = useState(null);
    useEffect(() => {
        if (isOpen && initialSelectedFile) {
            setSelectedFile(initialSelectedFile);
            onInitialFileConsumed?.();
        }
    }, [isOpen, initialSelectedFile]);
    
    const [activeSelectionModal, setActiveSelectionModal] = useState(null); // { fieldKey, title, options }
    const [isCoursesModalOpen, setIsCoursesModalOpen] = useState(false);
    const [coursesSnapshot, setCoursesSnapshot] = useState([]);
    const [availableCourses, setAvailableCourses] = useState([]);
    const [loadingCourses, setLoadingCourses] = useState(false);
    const [courseLimitNotice, setCourseLimitNotice] = useState(false);

    const [editForm, setEditForm] = useState({
        sureName: '', fatherName: '', username: '', bio: '', email: '', phone: '', sex: '', university_id: '', 
        program: '', department: '', freshman_stream: '', target_department: '', year: '', enrolled_courses: []
    });
    const [isLinkingPhone, setIsLinkingPhone] = useState(false);

    const handleInitiateBotPhoneChange = async () => {
        setIsLinkingPhone(true);
        try {
            await startTelegramOidc({ mode: 'link', returnTab: 'profile' });
        } catch (err) {
            setIsLinkingPhone(false);
            setAlertNotice({
                title: t('editor_transfer_failed', 'Transfer Failed'),
                msg: err.message === 'PREVIEW_UNSUPPORTED'
                    ? "Telegram phone verification requires a live HTTPS domain or localhost."
                    : (err.message || t('editor_transfer_failed', 'Could not connect to Telegram.'))
            });
        }
    };
    
    const usernameStatus = useUsernameCheck(editForm.username, userProfile?.username);
    const { status: phoneStatus } = usePhoneCheck(editForm.phone, userProfile?.phone);

    useEffect(() => {
        if (!isOpen) return;
        supabase.from('universities').select('id, name').order('name')
            .then(({ data }) => { if (data) setUniversities(data); });

        const mapCourses = (rows) => {
            const seen = new Set();
            const list = [];
            rows.forEach(b => {
                if (b.isExamTrigger || b.isFlashcardTrigger || b.isCheatSheetTrigger || b.isAmharicNotesTrigger) return;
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
            return list;
        };

        try {
            const cached = JSON.parse(localStorage.getItem('linkup_books_catalog') || 'null');
            if (Array.isArray(cached) && cached.length > 0) {
                const mapped = mapCourses(cached);
                if (mapped.length > 0) {
                    setAvailableCourses(mapped);
                    return;
                }
            }
        } catch (e) {}

        setLoadingCourses(true);
        supabase.from('books')
            .select('course_code, title, friendly_name, icon')
            .eq('is_published', true)
            .order('title', { ascending: true })
            .then(({ data }) => {
                if (Array.isArray(data)) {
                    setAvailableCourses(mapCourses(data));
                }
                setLoadingCourses(false);
            })
            .catch(() => setLoadingCourses(false));
    }, [isOpen]);

    // Auto-scroll and spotlight the missing field
    useEffect(() => {
        if (isOpen && highlightTarget) {
            const timer = setTimeout(() => {
                const targetEl = document.getElementById(`pe-field-${highlightTarget}`);
                if (targetEl) {
                    targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    targetEl.classList.add('pe-target-spotlight');
                    setTimeout(() => targetEl.classList.remove('pe-target-spotlight'), 3200);
                }
            }, 250);
            return () => clearTimeout(timer);
        }
    }, [isOpen, highlightTarget]);

    useEffect(() => {
        if (userProfile && isOpen) {
            const parts = (userProfile.full_name || '').trim().split(' ');
            const initialData = {
                sureName: parts[0] || '',
                fatherName: parts.slice(1).join(' ') || '',
                username: userProfile.username || '',
                bio: userProfile.bio || '',
                email: sessionUser?.email || '',
                phone: userProfile.phone || '',
                sex: userProfile.sex || '',
                university_id: userProfile.university_id || '',
                program: userProfile.program || '',
                department: userProfile.department || '',
                freshman_stream: userProfile.freshman_stream || '',
                target_department: userProfile.target_department || '',
                year: userProfile.year || '',
                enrolled_courses: Array.isArray(userProfile.enrolled_courses)
                    ? Array.from(new Set(userProfile.enrolled_courses.map(normalizeCourseKey).filter(Boolean))).sort()
                    : []
            };
            setEditForm(initialData);
            setOriginalForm(initialData);
        }
    }, [userProfile, sessionUser, isOpen]);
    
    const handleCloseEditor = () => {
        if (JSON.stringify(editForm) !== JSON.stringify(originalForm) || croppedAvatar) {
            setShowDiscardConfirm(true);
        } else {
            onClose();
        }
    };

    const handleSaveProfile = async () => {
        setSaving(true);

        let finalAvatarUrl = userProfile.avatar_url;
        
        if (croppedAvatar?.blob) {
            const arrayBuffer = await croppedAvatar.blob.arrayBuffer();
            const filePath = `${userProfile.id}/avatar_${Date.now()}.png`;
            const { error: uploadError } = await supabase.storage
                .from('avatars')
                .upload(filePath, arrayBuffer, { contentType: 'image/png', upsert: true });
            
            if (uploadError) {
                setAlertNotice({ title: t('editor_upload_blocked', 'Upload Blocked'), msg: t('editor_avatar_too_large', 'Avatar upload failed. Ensure the image is under 10MB.') });
                setSaving(false);
                return;
            }
            const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(filePath);
            finalAvatarUrl = publicUrl;
        }

        if (editForm.email !== sessionUser?.email) {
            const { error: authError } = await supabase.auth.updateUser({ email: editForm.email });
            if (authError) {
                setAlertNotice({ title: t('editor_email_err', 'Email Error'), msg: authError.message });
                setSaving(false);
                return;
            } else {
                setAlertNotice({ title: t('editor_email_verify_title', 'Email Verification'), msg: t('editor_email_verify_msg', 'Email change requested. Please check your new inbox for a verification link.') });
            }
        }

        const finalFullName = editForm.fatherName.trim() ? `${editForm.sureName.trim()} ${editForm.fatherName.trim()}` : editForm.sureName.trim();

        let normalizedPhone = editForm.phone.replace(/\s+/g, '');
        if (normalizedPhone && !normalizedPhone.startsWith('+')) {
            if (normalizedPhone.startsWith('0')) {
                normalizedPhone = '+251' + normalizedPhone.substring(1);
            } else {
                normalizedPhone = '+' + normalizedPhone;
            }
        }

        const isPhoneChanged = (normalizedPhone || '') !== (userProfile?.phone || '').replace(/\s+/g, '');
        const isFreshman = editForm.department === 'Freshman';
        const isVerifiedTelegram = Boolean(userProfile?.registered_with_telegram);
        
        const profileData = {
            full_name: finalFullName,
            username: editForm.username.toLowerCase().trim(),
            bio: editForm.bio.trim(),
            avatar_url: finalAvatarUrl,
            // If verified, retain ground-truth phone number; otherwise accept normalized input
            phone: isVerifiedTelegram ? (userProfile?.phone || null) : (normalizedPhone || null),
            sex: editForm.sex || null,
            university_id: editForm.university_id || null,
            program: editForm.program || null,
            department: editForm.department || null,
            freshman_stream: isFreshman ? (editForm.freshman_stream || null) : null,
            target_department: isFreshman ? (editForm.target_department || null) : null,
            year: !isFreshman ? (editForm.year || null) : null,
            enrolled_courses: Array.isArray(editForm.enrolled_courses) && editForm.enrolled_courses.length > 0
                ? Array.from(new Set(editForm.enrolled_courses.map(normalizeCourseKey).filter(Boolean))).sort()
                : null
        };

        const { data: updatedProfile, error } = await supabase
            .from('profiles')
            .update(profileData)
            .eq('id', sessionUser.id)
            .select()
            .single();
        
        setSaving(false);
        if (!error && updatedProfile) {
            onProfileUpdated?.(updatedProfile);
            setAlertNotice({ 
                title: t('common_success', 'Success'), 
                msg: isPhoneChanged && userProfile?.registered_with_telegram 
                    ? t('editor_phone_reset_msg', 'Phone number updated. Your Telegram verification has been reset—please re-verify your new number in Privacy & Security.')
                    : t('editor_saved_msg', 'Your profile has been securely updated.'), 
                success: true 
            });
            setTimeout(() => {
                setAlertNotice(null);
                onClose();
            }, 1800);
        } else {
            setAlertNotice({ title: t('editor_update_failed', 'Update Failed'), msg: error?.message || t('editor_update_failed', 'Failed to save profile.') });
        }
    };

    if (!isOpen) return null;

    const displayAvatar = croppedAvatar?.url || userProfile?.avatar_url || `https://ui-avatars.com/api/?name=${encodeURIComponent(editForm.sureName || 'Scholar')}&background=1e1e1e&color=42d7b8&size=256`;

    return (
        <div className="profile-edit-overlay">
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
            
            {showDiscardConfirm && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 6000, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', animation: 'fadeIn 0.2s ease-out' }}>
                    <div style={{ background: 'var(--surface-dark)', border: '1px solid var(--border-color)', borderRadius: '20px', width: '100%', maxWidth: '360px', padding: '1.5rem', boxShadow: '0 25px 50px rgba(0,0,0,0.5)' }}>
                        <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: '#ff5f5f' }}>{t('editor_discard_title', 'Discard Changes?')}</h3>
                        <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.9rem', color: '#aaa', lineHeight: 1.5 }}>{t('editor_discard_desc', 'You have unsaved changes. Are you sure you want to leave?')}</p>
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                            <button style={{ padding: '10px 18px', borderRadius: '10px', background: 'transparent', color: '#888', border: 'none', cursor: 'pointer' }} onClick={() => setShowDiscardConfirm(false)}>{t('editor_stay', 'Stay')}</button>
                            <button style={{ padding: '10px 18px', borderRadius: '10px', background: '#ff5f5f', color: '#fff', border: 'none', cursor: 'pointer' }} onClick={() => { setShowDiscardConfirm(false); setCroppedAvatar(null); onClose(); }}>{t('editor_discard', 'Discard')}</button>
                        </div>
                    </div>
                </div>
            )}
            
            <div className="profile-edit-card">
                <header className="pe-header" style={{ justifyContent: 'flex-start', gap: '1.5rem' }}>
                    <button className="icon-button" onClick={handleCloseEditor} disabled={saving}>
                        <i className="fas fa-chevron-left"></i>
                    </button>
                    <h2>{t('editor_title', 'Account Settings')}</h2>
                    <div style={{ width: '40px' }}></div>
                </header>
                
                <div className="pe-body">
                    <div id="pe-field-avatar">
                        <ProfileAvatarPicker 
                            displayAvatar={displayAvatar}
                            displayFullName={`${editForm.sureName} ${editForm.fatherName}`.trim()}
                            username={editForm.username}
                            onFileSelect={setSelectedFile}
                            disabled={saving}
                        />
                    </div>
                    
                    <div className="onboarding-form" style={{ marginTop: '2rem' }}>
                        <h3 className="section-title">{t('editor_identity_bio', 'Identity & Bio')}</h3>
                        <div className="input-row">
                            <div className="input-group-sm">
                                <label>{t('editor_sure_name', 'Sure Name')}</label>
                                <input type="text" value={editForm.sureName} onChange={e => setEditForm({...editForm, sureName: e.target.value})} disabled={saving} />
                            </div>
                            <div className="input-group-sm">
                                <label>{t('editor_father_name', 'Father Name')} <span className="optional-tag">({t('common_optional', 'Opt')})</span></label>
                                <input type="text" value={editForm.fatherName} onChange={e => setEditForm({...editForm, fatherName: e.target.value})} disabled={saving} />
                            </div>
                        </div>

                        <UsernameField 
                            username={editForm.username}
                            setUsername={(val) => setEditForm({...editForm, username: val})}
                            status={usernameStatus}
                            disabled={saving}
                        />

                        <div className="input-group-sm" id="pe-field-sex" style={{ marginTop: '0.5rem' }}>
                            <label>{t('editor_gender', 'Gender / ጾታ')}</label>
                            <div className="sex-selector-row">
                                <button
                                    type="button"
                                    className={`sex-card ${editForm.sex === 'male' ? 'active' : ''}`}
                                    onClick={() => setEditForm(prev => ({ ...prev, sex: 'male' }))}
                                    disabled={saving}
                                >
                                    <span className="sex-icon">👨</span>
                                    <div className="sex-labels">
                                        <span className="sex-primary">{t('auth_male', 'Male')}</span>
                                        <span className="sex-sub">Male</span>
                                    </div>
                                </button>
                                <button
                                    type="button"
                                    className={`sex-card ${editForm.sex === 'female' ? 'active' : ''}`}
                                    onClick={() => setEditForm(prev => ({ ...prev, sex: 'female' }))}
                                    disabled={saving}
                                >
                                    <span className="sex-icon">👩</span>
                                    <div className="sex-labels">
                                        <span className="sex-primary">{t('auth_female', 'Female')}</span>
                                        <span className="sex-sub">Female</span>
                                    </div>
                                </button>
                            </div>
                        </div>
                        
                        <div className="input-group-sm" id="pe-field-bio" style={{ marginTop: '0.5rem' }}>
                            <label>{t('editor_about_me', 'About Me')}</label>
                            <textarea 
                                className="ui-textarea" 
                                placeholder={t('editor_bio_placeholder', 'Write a short bio...')}
                                value={editForm.bio}
                                onChange={e => setEditForm({...editForm, bio: e.target.value})}
                                disabled={saving}
                                maxLength={150}
                                rows={3}
                            />
                            <div style={{fontSize: '0.7rem', color: '#888', textAlign: 'right', marginTop: '4px'}}>{editForm.bio.length}/150</div>
                        </div>

                        <h3 className="section-title" style={{marginTop: '1.5rem'}}>{t('editor_security_details', 'Security Details')}</h3>
                        <div className="input-row">
                            <div className="input-group-sm">
                                <label>{t('editor_email_address', 'Email Address')}</label>
                                <input type="email" value={editForm.email} onChange={e => setEditForm({...editForm, email: e.target.value})} disabled={saving} />
                            </div>
                            <div className="input-group-sm">
                                <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                    <span>{t('editor_phone_number', 'Phone Number')}</span>
                                    {userProfile?.registered_with_telegram && (
                                        <span style={{ fontSize: '0.65rem', color: 'var(--accent-teal)', fontWeight: 700, textTransform: 'none', display: 'flex', alignItems: 'center', gap: '4px' }}>
                                            <i className="fas fa-shield-check"></i> {t('editor_verified_telegram', 'Verified with Telegram')}
                                        </span>
                                    )}
                                </label>
                                <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                                    <input 
                                        type="tel" 
                                        value={editForm.phone} 
                                        onChange={e => !userProfile?.registered_with_telegram && setEditForm({...editForm, phone: e.target.value})} 
                                        disabled={saving || userProfile?.registered_with_telegram}
                                        readOnly={userProfile?.registered_with_telegram}
                                        placeholder="09... or +251..."
                                        style={{
                                            paddingRight: userProfile?.registered_with_telegram ? '40px' : '16px',
                                            ...(phoneStatus === 'taken' || phoneStatus === 'invalid' ? { borderColor: '#ff5f5f' } : {})
                                        }}
                                    />
                                    {userProfile?.registered_with_telegram && (
                                        <span style={{ position: 'absolute', right: '14px', color: 'var(--accent-teal)', fontSize: '0.9rem' }}>
                                            <i className="fas fa-lock"></i>
                                        </span>
                                    )}
                                </div>
                                {userProfile?.registered_with_telegram ? (
                                    <div style={{ marginTop: '10px', display: 'flex', flexDirection: 'column', gap: '8px', width: '100%' }}>
                                        <span style={{ fontSize: '0.72rem', color: '#888', lineHeight: 1.4 }}>
                                            {t('editor_verified_locked', 'Verified numbers are locked. To transfer to a new SIM, update via Telegram.')}
                                        </span>
                                        <button
                                            type="button"
                                            disabled={isLinkingPhone}
                                            onClick={handleInitiateBotPhoneChange}
                                            style={{
                                                alignSelf: 'flex-start',
                                                background: 'rgba(41, 169, 234, 0.12)',
                                                border: '1px solid rgba(41, 169, 234, 0.35)',
                                                color: '#29A9EA',
                                                padding: '6px 12px',
                                                borderRadius: '8px',
                                                fontSize: '0.75rem',
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                                display: 'inline-flex',
                                                alignItems: 'center',
                                                gap: '6px',
                                                whiteSpace: 'nowrap'
                                            }}
                                        >
                                            {isLinkingPhone ? <i className="fas fa-circle-notch fa-spin"></i> : <><i className="fab fa-telegram"></i> {t('editor_change_via_bot', 'Update via Telegram')}</>}
                                        </button>
                                    </div>
                                ) : (
                                    editForm.phone && phoneStatus !== 'idle' && (
                                        <div style={{ marginTop: '4px', fontSize: '0.75rem', fontWeight: 500, color: phoneStatus === 'taken' || phoneStatus === 'invalid' ? '#ff5f5f' : 'var(--accent-teal)' }}>
                                            {phoneStatus === 'checking' && <><i className="fas fa-circle-notch fa-spin"></i> {t('editor_checking', 'Checking availability...')}</>}
                                            {phoneStatus === 'taken' && <><i className="fas fa-times-circle"></i> {t('editor_phone_taken', 'This phone number is already registered to another account.')}</>}
                                            {phoneStatus === 'invalid' && <><i className="fas fa-exclamation-circle"></i> {t('editor_phone_invalid', 'Enter a valid phone number (e.g. 09... or +251...).')}</>}
                                            {phoneStatus === 'available' && <><i className="fas fa-check-circle"></i> {t('editor_phone_avail', 'Phone number available.')}</>}
                                        </div>
                                    )
                                )}
                            </div>
                        </div>

                        <h3 className="section-title" style={{marginTop: '1.5rem'}}>{t('editor_academic_info', 'Academic Information')}</h3>
                        <div className="input-group-sm" id="pe-field-university">
                            <label>{t('editor_university', 'University')}</label>
                            <select className="wizard-select" style={{ marginTop: '0.5rem' }} value={editForm.university_id} onChange={e => setEditForm({...editForm, university_id: e.target.value})}>
                                <option value="" disabled>{t('editor_select_university', 'Select your university...')}</option>
                                {universities.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                        </div>

                        <div id="pe-field-program">
                            <SelectionField label={t('editor_program_type', 'Program Type')} value={editForm.program} fieldKey="program" placeholder={t('editor_select_prompt', 'Select...')} onOpen={(key, title) => setActiveSelectionModal({ fieldKey: key, title, options: PROGRAMS })} />
                        </div>
                        
                        <div id="pe-field-department">
                            <SelectionField label={t('editor_department', 'Department')} value={editForm.department} fieldKey="department" placeholder={t('editor_select_prompt', 'Select...')} onOpen={(key, title) => setActiveSelectionModal({ fieldKey: key, title, options: DEPARTMENTS })} />
                        </div>

                        <div id="pe-field-academic_sub">
                            {editForm.department === 'Freshman' ? (
                                <>
                                    <SelectionField label={t('editor_freshman_stream', 'Freshman Stream')} value={editForm.freshman_stream} fieldKey="freshman_stream" placeholder={t('editor_select_prompt', 'Select...')} onOpen={(key, title) => setActiveSelectionModal({ fieldKey: key, title, options: STREAMS })} />
                                    <SelectionField label={t('editor_target_department', 'Target Department')} value={editForm.target_department} fieldKey="target_department" placeholder={t('editor_select_prompt', 'Select...')} onOpen={(key, title) => setActiveSelectionModal({ fieldKey: key, title, options: DEPARTMENTS.filter(d => d !== 'Freshman') })} />
                                </>
                            ) : (
                                <SelectionField label={t('editor_year_of_study', 'Year of Study')} value={editForm.year} fieldKey="year" placeholder={t('editor_select_prompt', 'Select...')} onOpen={(key, title) => setActiveSelectionModal({ fieldKey: key, title, options: YEARS })} />
                            )}
                        </div>
                        <div id="pe-field-courses" className="input-group-sm" style={{ marginTop: '1rem' }}>
                            <label>{t('editor_my_courses', 'My Semester Courses')}</label>
                            <div
                                className="pe-dropdown-summary"
                                onClick={() => {
                                    setCoursesSnapshot([...(editForm.enrolled_courses || [])]);
                                    setIsCoursesModalOpen(true);
                                }}
                            >
                                <span className={editForm.enrolled_courses.length > 0 ? 'has-value' : 'is-empty'}>
                                    {editForm.enrolled_courses.length === 0
                                        ? t('editor_courses_all_active', 'All Courses (Not Set)')
                                        : editForm.enrolled_courses.length === 1
                                            ? t('editor_courses_count_single', '1 Course Selected')
                                            : t('editor_courses_count', '{count} Courses Selected').replace('{count}', String(editForm.enrolled_courses.length))}
                                </span>
                                <i className="fas fa-chevron-down"></i>
                            </div>
                            {editForm.enrolled_courses.length > 0 && (
                                <div className="pe-course-preview-pills">
                                    {editForm.enrolled_courses.map(codeKey => {
                                        const match = availableCourses.find(c => c.key === codeKey);
                                        return (
                                            <span key={codeKey} className="pe-course-preview-pill">
                                                <i className={`fa-solid ${match?.icon || 'fa-book-open'}`} style={{ fontSize: '0.62rem' }}></i>
                                                <span>{match?.name || formatCourseCodeLabel(codeKey)}</span>
                                            </span>
                                        );
                                    })}
                                </div>
                            )}
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary-dark)', lineHeight: 1.45, marginTop: '6px' }}>
                                {t('editor_courses_hint', 'Only selected courses appear across Study, Exams, Flashcards, Notes, and Miron Studio. Clear all to show everything.')}
                            </div>
                        </div>
                    </div>
                </div>
                
                {alertNotice && (
                    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1.5rem', animation: 'fadeIn 0.2s ease-out' }}>
                        <div style={{ background: 'var(--surface-dark)', border: '1px solid var(--border-color)', borderRadius: '20px', width: '100%', maxWidth: '360px', padding: '1.5rem', boxShadow: '0 25px 50px rgba(0,0,0,0.5)' }}>
                            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: alertNotice.success ? '#42d7b8' : '#ffab40', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                {alertNotice.success ? <i className="fas fa-check-circle"></i> : <i className="fas fa-exclamation-circle"></i>} {alertNotice.title}
                            </h3>
                            <p style={{ margin: '0 0 1.5rem 0', fontSize: '0.9rem', color: '#aaa', lineHeight: 1.5 }}>{alertNotice.msg}</p>
                            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                                <button style={{ padding: '10px 18px', borderRadius: '10px', fontWeight: 600, fontFamily: 'Poppins, sans-serif', cursor: 'pointer', border: 'none', fontSize: '0.9rem', background: 'var(--accent-teal)', color: '#000' }} onClick={() => setAlertNotice(null)}>{t('common_ok', 'Okay')}</button>
                            </div>
                        </div>
                    </div>
                )}

                <footer className="pe-footer">
                    <button className="pe-btn cancel" onClick={handleCloseEditor} disabled={saving}>{t('common_cancel', 'Cancel')}</button>
                    <button 
                        className="pe-btn save" 
                        onClick={handleSaveProfile} 
                        disabled={
                            saving || 
                            usernameStatus === 'taken' || 
                            usernameStatus === 'invalid' || 
                            usernameStatus === 'checking' ||
                            (Boolean(editForm.phone.trim()) && (phoneStatus === 'taken' || phoneStatus === 'invalid' || phoneStatus === 'checking'))
                        }
                    >
                        {saving ? <i className="fas fa-circle-notch fa-spin"></i> : t('user_info_save_changes', 'Save Changes')}
                    </button>
                </footer>
            </div>

            {/* Multi-Select Semester Courses Modal */}
            {isCoursesModalOpen && (
                <div className="custom-modal-overlay" onClick={() => { setEditForm(prev => ({ ...prev, enrolled_courses: coursesSnapshot })); setIsCoursesModalOpen(false); }} style={{ zIndex: 7000, padding: '0.85rem' }}>
                    <div
                        className="custom-modal-card selection-modal-card"
                        onClick={e => e.stopPropagation()}
                        style={{
                            maxWidth: '680px',
                            width: '100%',
                            maxHeight: '88dvh',
                            display: 'flex',
                            flexDirection: 'column',
                            padding: '1.25rem 1.1rem 1rem'
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', flexShrink: 0 }}>
                            <div>
                                <h3 style={{ margin: 0, fontSize: '1.18rem', color: 'var(--text-primary-dark)' }}>
                                    {t('editor_my_courses', 'My Semester Courses')}
                                </h3>
                                <span style={{ fontSize: '0.76rem', color: 'var(--accent-teal)', fontWeight: 600 }}>
                                    {editForm.enrolled_courses.length === 0
                                        ? t('editor_courses_all_active', 'All Courses (Not Set)')
                                        : t('courses_limit_counter', '{count} / {max} selected')
                                            .replace('{count}', String(editForm.enrolled_courses.length))
                                            .replace('{max}', String(MAX_ENROLLED_COURSES))}
                                </span>
                            </div>
                            <button className="icon-button" onClick={() => { setEditForm(prev => ({ ...prev, enrolled_courses: coursesSnapshot })); setIsCoursesModalOpen(false); }} style={{ width: '34px', height: '34px', color: 'var(--text-secondary-dark)' }}>
                                <i className="fas fa-times"></i>
                            </button>
                        </div>

                        {courseLimitNotice && (
                            <div style={{
                                marginBottom: '0.5rem', padding: '8px 10px', borderRadius: '10px',
                                background: 'rgba(255, 95, 95, 0.12)', border: '1px solid rgba(255, 95, 95, 0.35)',
                                color: '#ff6b6b', fontSize: '0.76rem', fontWeight: 600, textAlign: 'center', flexShrink: 0
                            }}>
                                {t('courses_limit_reached', 'You can select up to {max} courses per semester.').replace('{max}', String(MAX_ENROLLED_COURSES))}
                            </div>
                        )}
                        {loadingCourses ? (
                            <div className="wizard-courses-loading" style={{ flex: 1 }}>
                                <i className="fas fa-circle-notch fa-spin"></i>
                                <span>{t('onb_courses_loading', 'Loading courses...')}</span>
                            </div>
                        ) : (
                            <div className="wizard-courses-grid" style={{ flex: 1, maxHeight: '62dvh', marginTop: '0.25rem', minHeight: 0 }}>
                                {availableCourses.map(course => {
                                    const isPicked = editForm.enrolled_courses.includes(course.key);
                                    return (
                                        <button
                                            key={course.key}
                                            type="button"
                                            className={`wizard-course-chip ${isPicked ? 'active' : ''}`}
                                            onClick={() => {
                                                setEditForm(prev => {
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

                        <div style={{ display: 'flex', gap: '10px', marginTop: '0.9rem', paddingTop: '0.65rem', borderTop: '1px solid var(--border-color)', flexShrink: 0 }}>
                            <button
                                type="button"
                                className="pe-btn cancel"
                                style={{ flex: 1 }}
                                onClick={() => {
                                    setEditForm(prev => ({ ...prev, enrolled_courses: coursesSnapshot }));
                                    setIsCoursesModalOpen(false);
                                }}
                            >
                                {t('common_cancel', 'Cancel')}
                            </button>
                            <button
                                type="button"
                                className="pe-btn save"
                                style={{ flex: 1 }}
                                onClick={() => setIsCoursesModalOpen(false)}
                            >
                                {t('editor_courses_save_selection', 'Done')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
            {/* Reusable Full-Screen / Bottom Sheet Selection Modal */}
            {activeSelectionModal && (
                <div className="custom-modal-overlay" onClick={() => setActiveSelectionModal(null)} style={{ zIndex: 7000 }}>
                    <div className="custom-modal-card selection-modal-card" onClick={e => e.stopPropagation()}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                            <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary-dark)' }}>{activeSelectionModal.title}</h3>
                            <button className="icon-button" onClick={() => setActiveSelectionModal(null)} style={{ width: '32px', height: '32px', color: 'var(--text-secondary-dark)' }}>
                                <i className="fas fa-times"></i>
                            </button>
                        </div>
                        <div className="sm-options-list" style={{ display: 'flex', flexDirection: 'column', gap: '8px', maxHeight: '50vh', overflowY: 'auto' }}>
                            {activeSelectionModal.options.map(opt => {
                                const isSelected = editForm[activeSelectionModal.fieldKey] === opt;
                                return (
                                    <div 
                                        key={opt} 
                                        className={`sm-option-row ${isSelected ? 'active' : ''}`}
                                        onClick={() => {
                                            setEditForm(prev => ({ ...prev, [activeSelectionModal.fieldKey]: opt }));
                                            setActiveSelectionModal(null);
                                        }}
                                    >
                                        <span>{opt}</span>
                                        {isSelected && <i className="fas fa-check"></i>}
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default ProfileEditor;