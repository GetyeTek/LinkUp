import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { supabase, usePlatform, getAvailableCourseTags, isCourseEnrolled, openCourseSettings } from '@linkup-platform/sdk-core';
import { generateMironLecture } from '../api.js';
import './LiveStageSetupModal.css';

const TOCNode = ({ node, selectedNode, setSelectedNode, depth = 0 }) => {
    const [isOpen, setIsOpen] = useState(false);
    const hasChildren = node.children && node.children.length > 0;
    const isSelected = selectedNode?.title === node.title;

    return (
        <div className="toc-node-wrapper">
            <div 
                className={`toc-node ${isSelected ? 'selected' : ''}`} 
                onClick={() => {
                    if (hasChildren) setIsOpen(!isOpen);
                    setSelectedNode(node);
                }}
            >
                <div className="toc-node-left">
                    {hasChildren ? <i className={`fas fa-chevron-right ${isOpen ? 'open' : ''}`}></i> : <i className="fas fa-circle" style={{fontSize: '4px'}}></i>}
                    <span>{node.title}</span>
                </div>
            </div>
            {hasChildren && isOpen && (
                <div className="toc-children">
                    {node.children.map((child, i) => (
                        <TOCNode key={i} node={child} selectedNode={selectedNode} setSelectedNode={setSelectedNode} depth={depth + 1} />
                    ))}
                </div>
            )}
        </div>
    );
};

const LiveStageSetupModal = ({
    mode = 'host',
    show,
    onClose,
    liveSetupData,
    setLiveSetupData,
    onStartLive,
    onInviteMiron,
    isStartingLive,
    conversation_id
}) => {
    const { user: userProfile, t } = usePlatform();
    const [books, setBooks] = useState([]);
    const [loadingBooks, setLoadingBooks] = useState(false);
    const [booksError, setBooksError] = useState(null);
    const [selectedBook, setSelectedBook] = useState(null);
    const [selectedNode, setSelectedNode] = useState(null);
    const [isGenerating, setIsGenerating] = useState(false);
    const [genError, setGenError] = useState(null);
    const [courseOptions, setCourseOptions] = useState(() => getAvailableCourseTags());

    const fetchMironBooks = async (forceRefresh = false) => {
        const CACHE_KEY = 'linkup_miron_live_books_v1';
        const CACHE_TTL = 6 * 60 * 60 * 1000;
        setBooksError(null);

        if (!forceRefresh) {
            try {
                const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null');
                if (Array.isArray(cached?.books) && cached.books.length > 0 && (Date.now() - (cached.ts || 0) < CACHE_TTL)) {
                    setBooks(cached.books);
                    setLoadingBooks(false);
                    return;
                }
            } catch (e) {}
        }

        setLoadingBooks(true);
        try {
            const { data, error } = await supabase
                .from('books')
                .select('id, title, course_code, toc, cover_url')
                .eq('is_published', true)
                .order('title');
            if (error) throw error;
            const list = Array.isArray(data) ? data : [];
            setBooks(list);
            if (list.length > 0) {
                try { localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), books: list })); } catch (e) {}
            } else {
                setBooksError('No published textbooks found.');
            }
        } catch (err) {
            console.error('[LiveStageSetupModal] Books fetch error:', err);
            setBooksError(err.message || 'Could not load textbook library.');
        } finally {
            setLoadingBooks(false);
        }
    };

    useEffect(() => {
        if (courseOptions.length === 0) {
            supabase.from('books')
                .select('course_code, title, friendly_name, icon')
                .eq('is_published', true)
                .order('title')
                .then(({ data }) => {
                    if (data && data.length > 0) {
                        const tags = data.map(b => ({
                            code: b.course_code || '',
                            name: b.friendly_name || (b.title || '').replace(/^General\s+/i, ''),
                            title: b.title,
                            icon: b.icon || 'fa-book-open'
                        })).filter((v, idx, arr) => arr.findIndex(t => t.name.toLowerCase() === v.name.toLowerCase()) === idx);
                        setCourseOptions(tags);
                    }
                });
        }
    }, [courseOptions.length]);

    useEffect(() => {
        if (show) {
            if (mode === 'miron') {
                const hasEnoughCredits = (userProfile?.linkoin_balance || 0) >= 20;
                if (!userProfile?.is_pro && !hasEnoughCredits) {
                    window.dispatchEvent(new CustomEvent('open-premium-modal'));
                    onClose();
                    return;
                }
                fetchMironBooks(false);
            }
        } else {
            setSelectedBook(null);
            setSelectedNode(null);
            setGenError(null);
            setBooksError(null);
        }
    }, [show, mode, userProfile?.is_pro, userProfile?.linkoin_balance]);

    if (!show) return null;

    const handlePrepareLecture = async () => {
        if (mode === 'miron' && !userProfile?.is_pro && (userProfile?.linkoin_balance || 0) < 20) {
            setGenError("Insufficient Credits. Miron group live hosting requires 20 LinkUp Credits per session. Upgrade to LinkUp Gold for unlimited sessions.");
            return;
        }

        if (mode === 'miron') {
            if (!selectedBook || !selectedNode) return;
            setIsGenerating(true);
            setGenError(null);
            try {
                // Batch 1: Generate the first 50 chunks (approx. 15s)
                const res = await generateMironLecture({ 
                    book_id: selectedBook.id, 
                    chapter_title: selectedNode.title,
                    conversation_id 
                });
                if (res.error) throw new Error(res.error);
                
                // Instantly boot Miron on stage with Batch 1 chunks
                if (onInviteMiron) {
                    await onInviteMiron(res.chunks, res.raw_text);
                }
                onClose();

                // Batch 2: Background process generates chunks 51-100 immediately
                generateMironLecture({ 
                    book_id: selectedBook.id, 
                    chapter_title: selectedNode.title,
                    conversation_id 
                }).catch(err => {
                    console.error("[SetupModal] Background Batch 2 generation failed:", err);
                });

            } catch (err) {
                const lower = String(err.message || '').toLowerCase();
                if (lower.includes('api key') || lower.includes('no_api_keys') || lower.includes('gemini') || lower.includes('capacity')) {
                    setGenError("Miron is currently operating at maximum capacity across campus networks. Please try again in a few moments.");
                } else if (lower.includes('insufficient_credits')) {
                    setGenError("Insufficient LinkUp Credits. Upgrade to LinkUp Gold for unlimited sessions.");
                } else {
                    setGenError(err.message || "Failed to generate lecture script.");
                }
            }
            setIsGenerating(false);
        } else {
            onStartLive(liveSetupData, null);
            onClose();
        }
    };

    const visibleBooks = books.filter(b => isCourseEnrolled(userProfile, b.course_code));
    const hasHiddenBooks = books.length > visibleBooks.length;
    const visibleCourseOptions = courseOptions.filter(c => isCourseEnrolled(userProfile, c.code));
    const hasHiddenCourseOptions = courseOptions.length > visibleCourseOptions.length;

    const isChildNode = selectedNode && (!selectedNode.children || selectedNode.children.length === 0);

    return createPortal(
        <div className="poll-composer-overlay" style={{ zIndex: 100000 }} onClick={() => !isGenerating && onClose()}>
            <div className="poll-composer-sheet" style={{position: 'relative'}} onClick={e => e.stopPropagation()}>
                
                {isGenerating && (
                    <div className="ls-preparing-overlay">
                        <i className="fas fa-satellite-dish fa-spin"></i>
                        <h3>{t('live_miron_parsing', userProfile?.sex, 'Miron is Parsing...')}</h3>
                        <p>{t('live_miron_scanning', userProfile?.sex, 'Scanning the textbook and compiling a conversational peer-to-peer lecture.')}</p>
                    </div>
                )}

                <header className="poll-comp-header" style={{ marginBottom: '1rem' }}>
                    <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {mode === 'miron' ? (
                            <><i className="fas fa-sparkles" style={{ color: 'var(--accent-teal)' }}></i> {t('live_invite_miron', userProfile?.sex, 'Invite Miron')}</>
                        ) : (
                            <><i className="fas fa-broadcast-tower" style={{ color: 'var(--accent-teal)' }}></i> {t('live_host_session', userProfile?.sex, 'Host Live Session')}</>
                        )}
                    </h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                        <button className="icon-button" style={{ color: '#888' }} onClick={onClose} disabled={isGenerating}><i className="fas fa-times"></i></button>
                    </div>
                </header>

                <div className="poll-comp-body" style={{ paddingBottom: '1rem', gap: '1rem' }}>
                    {genError && (
                        <div className="pc-error-banner" style={{ marginBottom: '10px' }}>
                            <i className="fas fa-exclamation-circle"></i> {genError}
                        </div>
                    )}

                    {mode === 'miron' ? (
                        <>
                            {!selectedBook ? (
                                <div className="books-grid">
                                    {visibleBooks.map(b => (
                                        <div key={b.id} className="book-selector-card" onClick={() => setSelectedBook(b)}>
                                            <div className="book-icon-thumb">
                                                {b.cover_url ? (
                                                    <img src={b.cover_url} alt="" className="book-thumb-cover-img" />
                                                ) : (
                                                    <i className="fas fa-book"></i>
                                                )}
                                            </div>
                                            <div className="book-meta-info">
                                                <h4>{b.title}</h4>
                                                <p>{b.course_code || 'General'}</p>
                                            </div>
                                        </div>
                                    ))}
                                    {visibleBooks.length === 0 && hasHiddenBooks && (
                                        <div style={{ color: 'var(--text-secondary-dark)', gridColumn: 'span 2', textAlign: 'center', margin: '1.5rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                                            <span>{t('course_tip_empty_enrolled', 'No materials found in your active courses yet.')}</span>
                                            <button type="button" className="squad-join-btn" onClick={() => { onClose(); openCourseSettings(); }}>
                                                <i className="fas fa-sliders"></i> {t('course_tip_manage', 'Manage Courses')}
                                            </button>
                                        </div>
                                    )}
                                    {books.length === 0 && (
                                        <div style={{ color: '#888', gridColumn: 'span 2', textAlign: 'center', margin: '2rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
                                            {loadingBooks ? (
                                                <><i className="fas fa-circle-notch fa-spin" style={{ color: 'var(--accent-teal)', fontSize: '1.3rem' }}></i><span>Loading library...</span></>
                                            ) : (
                                                <>
                                                    <span>{booksError || 'Unable to load library.'}</span>
                                                    <button type="button" className="squad-join-btn" onClick={() => fetchMironBooks(true)}>
                                                        <i className="fas fa-rotate-right"></i> Retry
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '1rem' }}>
                                        <button className="icon-button" style={{ background: 'var(--surface-dark)', width: '30px', height: '30px', borderRadius: '8px', fontSize: '0.9rem' }} onClick={() => { setSelectedBook(null); setSelectedNode(null); }}>
                                            <i className="fas fa-arrow-left"></i>
                                        </button>
                                        <span style={{ fontWeight: 600, color: 'var(--accent-teal)' }}>{selectedBook.title}</span>
                                    </div>
                                    <div className="toc-tree-container">
                                        {(selectedBook.toc || []).map((node, i) => (
                                            <TOCNode key={i} node={node} selectedNode={selectedNode} setSelectedNode={setSelectedNode} />
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                            <div className="pc-group">
                                <label className="pc-label">{t('live_main_topic', userProfile?.sex, 'Main Topic')}</label>
                                <input type="text" className="pc-input" placeholder={t('live_topic_ph', userProfile?.sex, 'e.g. Thermodynamics Review')} value={liveSetupData.topic} onChange={e => setLiveSetupData({...liveSetupData, topic: e.target.value})} />
                            </div>
                            <div className="pc-group">
                                <label className="pc-label">{t('live_course', userProfile?.sex, 'Course')}</label>
                                <div className="ls-course-pills-wrap">
                                    {visibleCourseOptions.map(c => (
                                        <div 
                                            key={c.name} 
                                            className={`ls-course-pill ${liveSetupData.course === c.name ? 'active' : ''}`} 
                                            onClick={() => setLiveSetupData({...liveSetupData, course: c.name})}
                                        >
                                            <i className={`fas ${c.icon}`}></i>
                                            <span>{c.name}</span>
                                        </div>
                                    ))}
                                    <div 
                                        className={`ls-course-pill ${liveSetupData.course === 'General Study' ? 'active' : ''}`} 
                                        onClick={() => setLiveSetupData({...liveSetupData, course: 'General Study'})}
                                    >
                                        <i className="fas fa-users"></i>
                                        <span>General</span>
                                    </div>
                                    {hasHiddenCourseOptions && (
                                        <div
                                            className="ls-course-pill"
                                            style={{ borderStyle: 'dashed', color: 'var(--accent-teal)' }}
                                            onClick={() => { onClose(); openCourseSettings(); }}
                                        >
                                            <i className="fas fa-sliders"></i>
                                            <span>{t('course_tip_manage', 'Manage Courses')}</span>
                                        </div>
                                    )}
                                </div>
                                <input type="text" className="pc-input" placeholder={t('live_course_ph', userProfile?.sex, 'Or type custom course name...')} value={liveSetupData.course} onChange={e => setLiveSetupData({...liveSetupData, course: e.target.value})} />
                            </div>
                        </div>
                    )}
                </div>

                <button 
                    className="poll-submit-btn" 
                    onClick={handlePrepareLecture} 
                    disabled={isGenerating || isStartingLive || (mode === 'miron' ? (!selectedBook || !isChildNode) : (!liveSetupData?.topic?.trim() || !liveSetupData?.course?.trim()))}
                >
                    {isStartingLive || isGenerating ? <i className="fas fa-circle-notch fa-spin"></i> : (mode === 'miron' ? t('live_prep_invite', userProfile?.sex, 'Prepare Lecture & Invite') : t('live_go_live', userProfile?.sex, 'Go Live'))}
                </button>
            </div>
        </div>,
        document.body
    );
};

export default LiveStageSetupModal;