import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase, usePlatform } from '@linkup-platform/sdk-core';
import './VisualNotebookViewer.css';

// Session cache per course_code (normalized)
const amharicBookSheetsCache = new Map();

const formatCleanTitle = (sectionId, shortTitle, sectionTitle, fallbackIdx) => {
  const id = String(sectionId || '').trim();
  let title = String(shortTitle || sectionTitle || '').trim();
  if (id && title) {
    const escId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    title = title.replace(new RegExp(`^${escId}[.:\\s-]*`, 'i'), '').trim();
  }
  if (id && title) return `${id} • ${title}`;
  return title || (id ? `Section ${id}` : `Sheet ${fallbackIdx + 1}`);
};

const escapeHtmlText = (str) => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const personalizeNoteHtml = (rawHtml, userProfile) => {
  if (!rawHtml) return '';
  const rawFirst = String(userProfile?.full_name || '').trim().split(/\s+/)[0];
  const safeName = rawFirst ? escapeHtmlText(rawFirst) : 'ጓደኛዬ';
  const sex = String(userProfile?.sex || '').trim().toLowerCase();
  const pickIdx = (sex === 'male' || sex === 'm') ? 0 : (sex === 'female' || sex === 'f') ? 1 : 2;
  return rawHtml
    .replace(/\{\{\s*USER_NAME\s*\}\}/gi, safeName)
    .replace(/\{\{\s*g\s*:\s*([^}]+?)\s*\}\}/gi, (_, inner) => {
      const parts = inner.split('|').map((s) => s.trim());
      return parts[pickIdx] || parts[2] || parts[0] || '';
    });
};

const getSeedOffset = (code) => {
  const str = `${code || ''}_am`;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return 335 + Math.abs(hash % 45);
};

const VisualNotebookViewer = ({
  courseCode,
  friendlyName,
  bookTitle,
  currentPage = 1,
  onCloseVariant,
  onSyncTextbookPage,
  zoomScale = 0.8,
  onSheetsLoaded,
  onActiveSheetChange,
  targetSheetIndex = null,
  currentTheme = 'dark'
}) => {
  const { user: userProfile, t } = usePlatform();
  const normCode = String(courseCode || '').trim().toUpperCase().replace(/\s+/g, '_');

  const [sheets, setSheets] = useState(() => (
    normCode && amharicBookSheetsCache.has(normCode) ? amharicBookSheetsCache.get(normCode) : []
  ));
  const [loading, setLoading] = useState(() => (
    normCode ? !amharicBookSheetsCache.has(normCode) : false
  ));
  const [fetchError, setFetchError] = useState(false);
  const [retryTick, setRetryTick] = useState(0);
  const [activeIndex, setActiveIndex] = useState(0);

  // Demand voting state when a course has no Amharic notes yet
  const [requestCount, setRequestCount] = useState(0);
  const [hasVoted, setHasVoted] = useState(false);
  const [isVoting, setIsVoting] = useState(false);
  const [voteLoading, setVoteLoading] = useState(false);

  const iframeRef = useRef(null);
  const initialSyncedRef = useRef(false);
  const callbacksRef = useRef({ onSheetsLoaded, onActiveSheetChange, onSyncTextbookPage });

  useEffect(() => {
    callbacksRef.current = { onSheetsLoaded, onActiveSheetChange, onSyncTextbookPage };
  }, [onSheetsLoaded, onActiveSheetChange, onSyncTextbookPage]);

  // 1. Load sheets from dedicated amharic_notes / amharic_note_pages RPC
  useEffect(() => {
    let isMounted = true;
    initialSyncedRef.current = false;

    if (!normCode) {
      setSheets([]);
      setLoading(false);
      return;
    }

    if (amharicBookSheetsCache.has(normCode)) {
      const cached = amharicBookSheetsCache.get(normCode);
      setSheets(cached);
      setFetchError(false);
      setLoading(false);
      callbacksRef.current.onSheetsLoaded?.(cached);
      return;
    }

    setLoading(true);
    setFetchError(false);

    supabase
      .rpc('get_amharic_note_book_sheets', { p_course_code: normCode })
      .then(({ data, error }) => {
        if (!isMounted) return;
        if (error) throw error;
        const mapped = (Array.isArray(data) ? data : []).map((row, idx) => ({
          ...row,
          // Compatibility fields expected by BookReaderUI & TableOfContents
          topic_title: formatCleanTitle(row.section_id, row.short_title, row.section_title, idx),
          page_number: row.book_page || row.sheet_page_number || 1,
          chapter_number: row.chapter_num || 1
        }));
        if (mapped.length > 0) {
          amharicBookSheetsCache.set(normCode, mapped);
        }
        setSheets(mapped);
        setLoading(false);
        callbacksRef.current.onSheetsLoaded?.(mapped);
      })
      .catch((err) => {
        console.error('[VisualNotebook] Fetch error:', err);
        if (!isMounted) return;
        setFetchError(true);
        setSheets([]);
        setLoading(false);
      });

    return () => { isMounted = false; };
  }, [normCode, retryTick]);

  // 2. Match starting note sheet to the textbook page currently open in BookReader
  useEffect(() => {
    if (loading || sheets.length === 0 || initialSyncedRef.current) return;
    initialSyncedRef.current = true;

    let bestIdx = 0;
    for (let i = 0; i < sheets.length; i++) {
      const bp = Array.isArray(sheets[i].book_pages) ? sheets[i].book_pages : [];
      if (bp.includes(currentPage)) {
        bestIdx = i;
        break;
      }
      if ((sheets[i].page_number || 0) <= currentPage) {
        bestIdx = i;
      }
    }
    setActiveIndex(bestIdx);
    callbacksRef.current.onActiveSheetChange?.(bestIdx);
  }, [loading, sheets, currentPage]);

  // 3. Respond to jumps from BookReaderUI scrubber or TableOfContents
  useEffect(() => {
    if (
      targetSheetIndex !== null &&
      targetSheetIndex !== undefined &&
      targetSheetIndex >= 0 &&
      targetSheetIndex < sheets.length
    ) {
      setActiveIndex(targetSheetIndex);
      const target = sheets[targetSheetIndex];
      if (target?.page_number) {
        callbacksRef.current.onSyncTextbookPage?.(target.page_number);
      }
    }
  }, [targetSheetIndex, sheets]);

  const selectSheet = useCallback((idx) => {
    if (idx < 0 || idx >= sheets.length) return;
    setActiveIndex(idx);
    callbacksRef.current.onActiveSheetChange?.(idx);
    const chosen = sheets[idx];
    if (chosen?.page_number) {
      callbacksRef.current.onSyncTextbookPage?.(chosen.page_number);
    }
  }, [sheets]);

  // 4. Sync theme & zoom into sandboxed iframe
  const syncIframeAppearance = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    const themeStr = currentTheme === 'light' ? 'light' : 'dark';
    try {
      frame.contentWindow?.postMessage({ type: 'set-theme', theme: themeStr }, '*');
    } catch (e) {}
    try {
      const doc = frame.contentDocument;
      if (doc?.documentElement) {
        doc.documentElement.setAttribute('data-theme', themeStr);
        doc.documentElement.style.zoom = String(zoomScale || 0.8);
      }
      if (doc?.body) {
        doc.body.style.overflowX = 'hidden';
      }
    } catch (e) {}
  }, [currentTheme, zoomScale]);

  useEffect(() => {
    syncIframeAppearance();
  }, [syncIframeAppearance]);

  // 5. Demand voting when no Amharic notes exist for this course yet
  useEffect(() => {
    if (!loading && sheets.length === 0 && courseCode) {
      setVoteLoading(true);
      supabase.rpc('get_course_note_request_status', {
        p_course_code: courseCode,
        p_language: 'am'
      }).then(({ data, error }) => {
        if (!error && data) {
          setRequestCount(data.count || 0);
          setHasVoted(Boolean(data.has_voted));
        }
        setVoteLoading(false);
      }).catch(() => setVoteLoading(false));
    }
  }, [loading, sheets.length, courseCode]);

  const handleToggleVote = async () => {
    if (isVoting || !courseCode || hasVoted) return;
    setIsVoting(true);
    setHasVoted(true);
    setRequestCount((prev) => prev + 1);
    if (navigator.vibrate) navigator.vibrate([25, 45]);

    try {
      const { data, error } = await supabase.rpc('toggle_course_note_request', {
        p_course_code: courseCode,
        p_language: 'am'
      });
      if (!error && data) {
        setRequestCount(data.count || 0);
        setHasVoted(true);
      } else if (error) {
        setHasVoted(false);
        setRequestCount((prev) => Math.max(0, prev - 1));
      }
    } catch (err) {
      setHasVoted(false);
      setRequestCount((prev) => Math.max(0, prev - 1));
    } finally {
      setIsVoting(false);
    }
  };

  if (loading) {
    return (
      <div className={`v-notebook-root theme-${currentTheme}`} style={{ justifyContent: 'center' }}>
        <i className="fas fa-circle-notch fa-spin fa-2x" style={{ color: 'var(--accent-teal)' }}></i>
      </div>
    );
  }

  const resolvedCourseName = friendlyName || (bookTitle ? bookTitle.replace(/^General\s+/i, '') : '') || courseCode;

  if (fetchError) {
    return (
      <div className={`v-notebook-root lang-am theme-${currentTheme}`} style={{ justifyContent: 'center' }}>
        <div className="v-card vn-demand-card" style={{ maxWidth: '400px' }}>
          <div className="vn-demand-emblem" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.35)', animation: 'none' }}>
            <i className="fa-solid fa-link-slash"></i>
          </div>
          <h3 className="vn-demand-title">ግንኙነት ተቋርጧል</h3>
          <p className="vn-demand-sub" style={{ marginBottom: '2rem' }}>
            ማስታወሻውን ማምጣት አልተቻለም። እባክዎ የኢንተርኔት ግንኙነትዎን ያረጋግጡና እንደገና ይሞክሩ።
          </p>
          <button
            type="button"
            className="vn-vote-btn"
            onClick={() => {
              amharicBookSheetsCache.delete(normCode);
              setRetryTick((prev) => prev + 1);
            }}
            style={{ background: '#ef4444', borderColor: '#ef4444', color: '#fff', boxShadow: '0 4px 15px rgba(239, 68, 68, 0.3)' }}
          >
            <i className="fa-solid fa-rotate-right"></i> <span>እንደገና ሞክር (Retry)</span>
          </button>
          <button type="button" className="vn-return-btn" onClick={onCloseVariant}>
            <i className="fas fa-book-open"></i> ወደ መጽሐፉ ተመለስ
          </button>
        </div>
      </div>
    );
  }

  if (!sheets || sheets.length === 0) {
    const totalDisplayCount = getSeedOffset(courseCode) + requestCount;
    return (
      <div className={`v-notebook-root lang-am theme-${currentTheme}`} style={{ justifyContent: 'center' }}>
        <div className="v-card vn-demand-card">
          <div className="vn-demand-top-row">
            <span className="v-tag cyber">{resolvedCourseName}</span>
            <span className="vn-lang-chip"><span>🇪🇹</span> አማርኛ ኖት</span>
          </div>
          <div className="vn-demand-emblem"><i className="fa-solid fa-fire"></i></div>
          <h3 className="vn-demand-title">ይህ ኖት ገና አልተዘጋጀም</h3>
          <p className="vn-demand-sub">
            ለ {resolvedCourseName} የተዘጋጀ የአማርኛ ኖት እንዲዘጋጅ የድምጽ መስጫ እየተካሄደ ነው። ይዘጋጅ የሚሉ ተማሪዎች ቁጥር ሲበዛ ቅድሚያ ተሰጥቶት ይዘጋጃል!
          </p>
          <div className="vn-demand-count-badge">
            <i className="fa-solid fa-users"></i>
            {voteLoading ? <span>በመቁጠር ላይ...</span> : <span>{totalDisplayCount} ተማሪዎች ይዘጋጅ ብለዋል</span>}
          </div>
          <button
            type="button"
            className={`vn-vote-btn ${hasVoted ? 'voted' : ''}`}
            onClick={handleToggleVote}
            disabled={isVoting || voteLoading || hasVoted}
          >
            {isVoting ? (
              <i className="fas fa-circle-notch fa-spin"></i>
            ) : hasVoted ? (
              <><i className="fa-solid fa-circle-check"></i><span>ተመርጧል (ተመዝግቧል)</span></>
            ) : (
              <><i className="fa-solid fa-hand"></i><span>ይዘጋጅ (+1)</span></>
            )}
          </button>
          <button type="button" className="vn-return-btn" onClick={onCloseVariant}>
            <i className="fas fa-book-open"></i> ወደ መጽሐፉ ተመለስ
          </button>
        </div>
      </div>
    );
  }

  const activeSheet = sheets[activeIndex] || sheets[0];
  const bookPagesText = Array.isArray(activeSheet?.book_pages) && activeSheet.book_pages.length > 0
    ? `Book p.${activeSheet.book_pages.length > 1 ? `${activeSheet.book_pages[0]}–${activeSheet.book_pages[activeSheet.book_pages.length - 1]}` : activeSheet.book_pages[0]}`
    : `p.${activeSheet?.page_number || 1}`;

  return (
    <div className={`v-notebook-root is-iframe-host theme-${currentTheme}`}>
      {/* Slim In-Book Sheet Strip */}
      <div className="vn-inline-nav">
        <button
          type="button"
          className="vn-nav-step"
          onClick={() => selectSheet(activeIndex - 1)}
          disabled={activeIndex <= 0}
          aria-label="Previous note sheet"
        >
          <i className="fas fa-chevron-left"></i>
        </button>

        <div className="vn-nav-center">
          <span className="vn-nav-badge">
            {activeSheet.page_type === 'glossary' ? 'Dictionary' : `Ch ${activeSheet.chapter_num}`}
          </span>
          <span className="vn-nav-title">{activeSheet.topic_title}</span>
          <span className="vn-nav-bookpg">{bookPagesText}</span>
        </div>

        <button
          type="button"
          className="vn-nav-step"
          onClick={() => selectSheet(activeIndex + 1)}
          disabled={activeIndex >= sheets.length - 1}
          aria-label="Next note sheet"
        >
          <i className="fas fa-chevron-right"></i>
        </button>
      </div>

      {/* Sheet Stage or LinkUp Gold Lock */}
      <div className="vn-iframe-stage">
        {activeSheet.is_locked ? (
          <div className="vn-gated-blur-overlay" style={{ margin: '18px', minHeight: 'calc(100% - 36px)' }}>
            <div className="vn-gated-orb"><i className="fa-solid fa-lock"></i></div>
            <div className="vn-gated-badge"><i className="fa-solid fa-crown"></i> <span>LinkUp Gold Privilege</span></div>
            <h2 className="vn-gated-title">የነጻ ሙከራው አብቅቷል!</h2>
            <p className="vn-gated-sub">
              የ{resolvedCourseName}ን ሙሉ የአማርኛ ማስታወሻዎች፣ ዲያግራሞች እና የፈተና ማጠቃለያዎች ለማንበብ ወደ LinkUp Gold ያሳድጉ።
            </p>
            <div className="vn-gated-actions">
              <button
                className="vn-gated-upgrade-btn"
                onClick={() => window.dispatchEvent(new CustomEvent('open-premium-modal'))}
              >
                <i className="fa-solid fa-crown"></i> ሙሉውን ማስታወሻ ክፈት (Unlock)
              </button>
              <button
                className="vn-gated-back-btn"
                onClick={() => selectSheet(0)}
              >
                <i className="fa-solid fa-arrow-left"></i> ወደ መጀመሪያው ገጽ ተመለስ
              </button>
            </div>
          </div>
        ) : (
          <iframe
            ref={iframeRef}
            key={activeSheet.id || activeIndex}
            className="vn-sheet-iframe"
            title={activeSheet.topic_title}
            sandbox="allow-scripts allow-same-origin"
            srcDoc={personalizeNoteHtml(activeSheet.html_content || '', userProfile)}
            onLoad={() => {
              syncIframeAppearance();
              setTimeout(syncIframeAppearance, 160);
            }}
          />
        )}
      </div>
    </div>
  );
};

export default VisualNotebookViewer;