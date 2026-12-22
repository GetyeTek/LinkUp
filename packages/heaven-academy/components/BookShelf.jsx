import React from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import './BookShelf.css';
import BookCard from './BookCard.jsx';

const BookShelf = ({ items, isUniversity, previewMode, onBookClick, onExamTrigger, onFlashcardTrigger, onCheatSheetTrigger, onAmharicNotesTrigger, onUniversityClick }) => {
    const { t } = usePlatform();
    const handleAction = (item) => {
        if (item.isExamTrigger && onExamTrigger) onExamTrigger();
        else if (item.isFlashcardTrigger && onFlashcardTrigger) onFlashcardTrigger();
        else if (item.isCheatSheetTrigger && onCheatSheetTrigger) onCheatSheetTrigger();
        else if (item.isAmharicNotesTrigger && onAmharicNotesTrigger) onAmharicNotesTrigger();
        else if (isUniversity && onUniversityClick) onUniversityClick(item);
        else if (!isUniversity && onBookClick) onBookClick(item);
    };

    if (previewMode) {
        return (
            <div className="bookshelf-perspective preview-shelf">
                <div className="book-container">
                    {items.length === 0 ? (
                        <div style={{color:'rgba(255,255,255,0.5)', width:'100%', textAlign:'center', paddingTop:'2rem'}}>{t('common_loading', 'Loading...')}</div>
                    ) : (
                        items.map((item, i) => (
                            <div className={`book-group preview-card-slot ${i >= 6 ? 'mobile-scroll-extra' : ''}`} key={i}>
                                <BookCard 
                                    item={item} 
                                    isUniversity={false} 
                                    isExamTrigger={item.isExamTrigger} 
                                    isFlashcardTrigger={item.isFlashcardTrigger}
                                    isCheatSheetTrigger={item.isCheatSheetTrigger}
                                    isAmharicNotesTrigger={item.isAmharicNotesTrigger}
                                    previewMode={true}
                                    onClick={() => handleAction(item)}
                                />
                            </div>
                        ))
                    )}
                </div>
                <div className="shelf-wood"></div>
            </div>
        );
    }

    const [itemsPerRow, setItemsPerRow] = React.useState(window.innerWidth >= 900 ? 6 : 3);

    React.useEffect(() => {
        const handleResize = () => setItemsPerRow(window.innerWidth >= 900 ? 6 : 3);
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, []);

    const rows = [];
    for (let i = 0; i < items.length; i += itemsPerRow) {
        rows.push(items.slice(i, i + itemsPerRow));
    }

    if(rows.length === 0) return (
        <div style={{ marginBottom: '1.5rem' }}>
            <div style={{color:'rgba(255,255,255,0.2)', textAlign:'center', padding:'4rem 0', fontSize: '0.9rem'}}>{t('study_no_items', 'No items discovered yet')}</div>
            <div className="shelf-wood"></div>
        </div>
    );

    return (
        <div className="bookshelf-perspective">
            {rows.map((row, rowIndex) => (
                <div key={rowIndex} style={{ marginBottom: '2rem' }}>
                    <div className="book-container">
                        {row.map((item, index) => (
                            <div className="book-group" key={index}>
                                <BookCard 
                                    item={item} 
                                    isUniversity={isUniversity} 
                                    isExamTrigger={item.isExamTrigger}
                                    isFlashcardTrigger={item.isFlashcardTrigger}
                                    isCheatSheetTrigger={item.isCheatSheetTrigger}
                                    isAmharicNotesTrigger={item.isAmharicNotesTrigger}
                                    onClick={() => handleAction(item)}
                                />
                            </div>
                        ))}
                    </div>
                    <div className="shelf-wood"></div>
                </div>
            ))}
        </div>
    );
};

export default BookShelf;