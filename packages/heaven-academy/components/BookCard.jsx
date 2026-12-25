import React from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import './BookCard.css';

export const universityIconMap = new Proxy({}, {
    get: (target, prop) => (typeof prop === 'string' && prop ? 'fa-graduation-cap' : undefined)
});

export const getBookColor = (title) => {
    let hash = 0;
    for (let i = 0; i < title.length; i++) hash = title.charCodeAt(i) + ((hash << 5) - hash);
    return `linear-gradient(135deg, hsl(${Math.abs(hash) % 360}, 50%, 30%), hsl(${(Math.abs(hash) + 40) % 360}, 60%, 15%))`;
};

const BookCard = ({ item, isUniversity, isExamTrigger, isFlashcardTrigger, isCheatSheetTrigger, isAmharicNotesTrigger, previewMode, onClick }) => {
    const { t } = usePlatform();
    const [coverFailed, setCoverFailed] = React.useState(false);

    React.useEffect(() => {
        setCoverFailed(false);
    }, [item.cover_url]);

    const hasCover = Boolean(item.cover_url) && !coverFailed;
    const shouldShowCover = hasCover && !isUniversity;
    const isSpecialCard = Boolean(isUniversity || isExamTrigger || isFlashcardTrigger || isCheatSheetTrigger || isAmharicNotesTrigger);
    const cardStyle = (!shouldShowCover && !isSpecialCard)
        ? { backgroundImage: getBookColor(item.title || item.name || '') }
        : undefined;

    return (
        <div 
            className={`book-immersive ${isExamTrigger ? 'is-stack' : ''} ${isFlashcardTrigger ? 'is-flashcard-stack' : ''} ${isCheatSheetTrigger ? 'is-cheatsheet-stack' : ''} ${isAmharicNotesTrigger ? 'is-amnotes-stack' : ''} ${isUniversity ? 'is-heritage' : ''} ${previewMode ? 'preview-mode' : ''}`}
            style={cardStyle}
            onClick={onClick}
        >
            {shouldShowCover && (
                <img
                    src={item.cover_url}
                    alt={item.title || item.name || ''}
                    className="book-cover-img"
                    loading="lazy"
                    onError={() => setCoverFailed(true)}
                />
            )}
            {isExamTrigger ? (
                !hasCover ? (
                    <div className="exam-stack-content">
                        <div className="emblem"><i className="fas fa-university"></i></div>
                        <div className="stack-title">{t('exams', 'EXAMS')}</div>
                    </div>
                ) : null
            ) : isFlashcardTrigger ? (
                !hasCover ? (
                    <div className="flashcard-stack-content">
                        <div className="emblem"><i className="fas fa-bolt"></i></div>
                        <div className="stack-title">{t('ac_cards_word', 'CARDS')}</div>
                    </div>
                ) : null
            ) : isCheatSheetTrigger ? (
                !hasCover ? (
                    <div className="cheatsheet-stack-content">
                        <div className="emblem"><i className="fas fa-layer-group"></i></div>
                        <div className="stack-title">{t('cheat_sheets_short', 'SHEETS')}</div>
                        <div className="stack-sub">Visual</div>
                    </div>
                ) : null
            ) : isAmharicNotesTrigger ? (
                !hasCover ? (
                    <div className="amnotes-stack-content">
                        <div className="emblem"><i className="fas fa-book-open"></i></div>
                        <div className="stack-title">{t('amharic_notes_short', 'NOTES')}</div>
                        <div className="stack-sub">አማርኛ</div>
                    </div>
                ) : null
            ) : isUniversity ? (
                <>
                    <div className="tilet-border-sm"></div>
                    <div className="heritage-emblem">
                        <i className={`fa-solid ${item.icon || 'fa-graduation-cap'}`}></i>
                    </div>
                    <div className="heritage-content">
                        <div className="heritage-label">{t('ac_collection', 'Collection')}</div>
                        <div className="heritage-title">{item.title}</div>
                    </div>
                    <div className="tilet-border-sm bottom"></div>
                </>
            ) : !hasCover ? (
                <div className="book-typography-cover">
                    <div className="btc-gold-frame">
                        {item.course_code && <span className="btc-course-code">{item.course_code}</span>}
                        <h3 className="btc-title">{item.title || item.name}</h3>
                        <div className="btc-ornament">
                            <i className="fas fa-book-bookmark"></i>
                        </div>
                    </div>
                </div>
            ) : null}
        </div>
    );
};
export default BookCard;