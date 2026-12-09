import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './ProfileAvatarPicker.css';

const ProfileAvatarPicker = ({ displayAvatar, displayFullName, username, onFileSelect, disabled }) => {
    const fileInputRef = useRef(null);
    const [isFullscreen, setIsFullscreen] = useState(false);

    return (
        <div className="onboarding-preview">
            <input 
                type="file" 
                ref={fileInputRef} 
                style={{ display: 'none' }} 
                accept="image/*" 
                onChange={(e) => {
                    if (e.target.files && e.target.files[0]) onFileSelect(e.target.files[0]);
                    e.target.value = null;
                }} 
                disabled={disabled} 
            />
            <div className="onboarding-avatar-container">
                <div 
                    className="onboarding-avatar-wrapper"
                    onClick={() => setIsFullscreen(true)}
                    style={{ cursor: 'pointer' }}
                    title="View Photo"
                >
                    <img src={displayAvatar} alt="Profile Preview" />
                </div>
                {!disabled && (
                    <div 
                        className="avatar-edit-badge" 
                        title="Change Avatar"
                        onClick={(e) => {
                            e.stopPropagation();
                            fileInputRef.current?.click();
                        }}
                        style={{ cursor: 'pointer' }}
                    >
                        <i className="fas fa-pencil"></i>
                    </div>
                )}
            </div>
            <div className="preview-info">
                <h3>{displayFullName}</h3>
                <p>@{username || 'username'}</p>
            </div>

            {isFullscreen && createPortal(
                <div
                    style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(0, 0, 0, 0.92)', backdropFilter: 'blur(14px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '1.5rem' }}
                    onClick={() => setIsFullscreen(false)}
                >
                    <div style={{ position: 'absolute', top: '20px', right: '20px', display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {!disabled && (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    setIsFullscreen(false);
                                    fileInputRef.current?.click();
                                }}
                                title="Change Avatar"
                                style={{ height: '42px', padding: '0 14px', borderRadius: '99px', border: '1px solid rgba(66,215,184,0.45)', background: 'rgba(66,215,184,0.18)', color: '#42d7b8', fontSize: '0.9rem', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
                            >
                                <i className="fas fa-pencil"></i>
                            </button>
                        )}
                        <button
                            type="button"
                            onClick={() => setIsFullscreen(false)}
                            style={{ width: '42px', height: '42px', borderRadius: '50%', border: '1px solid rgba(255,255,255,0.2)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '1.1rem', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                        >
                            <i className="fas fa-times"></i>
                        </button>
                    </div>
                    <img
                        src={displayAvatar}
                        alt={displayFullName || 'Avatar'}
                        onClick={(e) => e.stopPropagation()}
                        style={{ maxWidth: '92vw', maxHeight: '78vh', borderRadius: '20px', objectFit: 'contain', boxShadow: '0 25px 60px rgba(0, 0, 0, 0.8)' }}
                    />
                </div>,
                document.body
            )}
        </div>
    );
};

export default ProfileAvatarPicker;