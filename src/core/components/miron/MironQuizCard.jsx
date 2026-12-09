import React, { useState } from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';

const MironQuizCard = ({ quizData, onComplete }) => {
    const { t } = usePlatform();
    // Support single question object or question array
    const questions = Array.isArray(quizData) ? quizData : (quizData?.questions || [quizData]);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [showHint, setShowHint] = useState(false);
    const [userAnswers, setUserAnswers] = useState({});

    const currentQ = questions[currentIndex] || questions[0];
    if (!currentQ) return null;

    const isTF = currentQ.type === 'tf' || 
        (Array.isArray(currentQ.options) && currentQ.options.length === 2 && 
         currentQ.options.some(o => String(o.id).toLowerCase() === 'true' || String(o.text).toLowerCase() === 'true'));

    const currentAnswer = userAnswers[currentQ.id || currentIndex];
    const isAnswered = currentAnswer !== undefined;

    const handleSelectOption = (opt, oIdx) => {
        if (isAnswered) return; // Prevent re-answering once locked
        const optId = opt.id ?? String(oIdx);
        setUserAnswers(prev => ({
            ...prev,
            [currentQ.id || currentIndex]: optId
        }));
    };

    const handlePrev = (e) => {
        e.stopPropagation();
        if (currentIndex > 0) {
            setCurrentIndex(prev => prev - 1);
            setShowHint(false);
        }
    };

    const allAnswered = questions.every((q, idx) => userAnswers[q.id || idx] !== undefined);

    const handleNext = (e) => {
        e.stopPropagation();
        if (!isAnswered) return;
        if (currentIndex < questions.length - 1) {
            setCurrentIndex(prev => prev + 1);
            setShowHint(false);
        }
    };

    const isLastQuestion = currentIndex === questions.length - 1;
    const selectedOpt = currentQ.options?.find((o, idx) => (o.id ?? String(idx)) === currentAnswer);
    const selectedIsCorrect = selectedOpt?.correct === true || String(selectedOpt?.correct).toLowerCase() === 'true';
    const activeDescription = selectedOpt?.description || selectedOpt?.explanation || currentQ.explanation;

    const handleFinishQuiz = () => {
        if (!isAnswered || !allAnswered) return;
        const missedQuestions = [];
        questions.forEach((q, qIdx) => {
            const qKey = String(q.id || `q_${qIdx}`);
            const ans = userAnswers[q.id || qIdx];
            if (ans === undefined) return;

            const qIsTF = q.type === 'tf' ||
                (Array.isArray(q.options) && q.options.length === 2 &&
                 q.options.some(o => String(o.id).toLowerCase() === 'true' || String(o.text).toLowerCase() === 'true'));

            const opts = (q.options || []).map((opt, oIdx) => {
                const oid = String(opt.id ?? oIdx);
                const letter = qIsTF
                    ? (String(opt.id).toLowerCase() === 'true' || String(opt.text).toLowerCase() === 'true' ? 'T' : 'F')
                    : (['A', 'B', 'C', 'D', 'E'][oIdx] || String.fromCharCode(65 + oIdx));
                const correctFlag = opt.correct === true || String(opt.correct).toLowerCase() === 'true';
                return {
                    id: oid,
                    letter,
                    text: opt.text || '',
                    isCorrect: correctFlag,
                    isUserChoice: oid === String(ans),
                    description: opt.description || opt.explanation || ''
                };
            });

            const picked = opts.find(o => o.isUserChoice);
            const rightOpt = opts.find(o => o.isCorrect);
            if (picked && !picked.isCorrect) {
                missedQuestions.push({
                    id: qKey,
                    questionIndex: qIdx,
                    type: qIsTF ? 'tf' : 'mc',
                    prompt: q.prompt || '',
                    selectedOptionId: picked.id,
                    selectedOptionText: picked.text,
                    correctOptionId: rightOpt?.id || '',
                    correctOptionText: rightOpt?.text || '',
                    explanation: q.explanation || '',
                    options: opts
                });
            }
        });

        console.log('🧪 [MironQuizCard] Quiz submitted -> missedQuestions:', missedQuestions.length, missedQuestions);
        onComplete?.({ missedQuestions });
    };

    return (
        <div className="ml-quiz-card-wrapper">
            <div className="ml-quiz-card">
                {/* Header Row: Checkpoint Tag + Lamp Hint Button */}
                <div className="ml-quiz-header">
                    <div className="ml-quiz-tag-pill">
                        <i className="fas fa-brain"></i>
                        <span>{questions.length > 1 ? t('ml_checkpoint_ratio', 'CHECKPOINT ({cur}/{tot})').replace('{cur}', String(currentIndex + 1)).replace('{tot}', String(questions.length)) : t('ml_checkpoint_quiz', 'CHECKPOINT QUIZ')}</span>
                    </div>

                    {currentQ.hint && (
                        <button 
                            className={`ml-quiz-lamp-btn ${showHint ? 'active' : ''}`}
                            onClick={() => setShowHint(prev => !prev)}
                            title={t('ml_toggle_hint', 'Toggle Hint')}
                        >
                            <i className="fas fa-lightbulb"></i>
                            <span>{t('ml_hint', 'Hint')}</span>
                        </button>
                    )}
                </div>

                {/* Animated Lamp Hint Pill */}
                {showHint && currentQ.hint && (
                    <div className="ml-quiz-hint-box">
                        <i className="fas fa-lightbulb"></i>
                        <p>{currentQ.hint}</p>
                    </div>
                )}

                {/* Question Prompt */}
                <h3 className="ml-quiz-prompt">{currentQ.prompt}</h3>

                {/* Options List (Stacked for MC, Split Grid for TF) */}
                <div className={`ml-quiz-options-container ${isTF ? 'tf-grid' : 'mc-stack'}`}>
                    {(currentQ.options || []).map((opt, oIdx) => {
                        const optId = opt.id ?? String(oIdx);
                        const isSelected = currentAnswer === optId;
                        const isCorrect = opt.correct === true || String(opt.correct).toLowerCase() === 'true';
                        
                        let stateClass = '';
                        if (isAnswered) {
                            if (isSelected && isCorrect) stateClass = 'is-correct is-selected';
                            else if (isSelected && !isCorrect) stateClass = 'is-wrong is-selected';
                            else if (isCorrect) stateClass = 'is-revealed-correct';
                            else stateClass = 'is-dimmed';
                        }

                        return (
                            <button
                                key={optId}
                                className={`ml-quiz-option-btn ${stateClass}`}
                                onClick={() => handleSelectOption(opt, oIdx)}
                                disabled={isAnswered}
                            >
                                <div className="ml-option-left">
                                    <span className="ml-option-letter">
                                        {isTF 
                                            ? (String(opt.id).toLowerCase() === 'true' || String(opt.text).toLowerCase() === 'true' ? 'T' : 'F') 
                                            : (['A', 'B', 'C', 'D', 'E'][oIdx] || String.fromCharCode(65 + oIdx))}
                                    </span>
                                    <span className="ml-option-text">{opt.text}</span>
                                </div>

                                <div className="ml-option-status-glyph">
                                    {isAnswered && isSelected && isCorrect && <i className="fas fa-circle-check"></i>}
                                    {isAnswered && isSelected && !isCorrect && <i className="fas fa-circle-xmark"></i>}
                                    {isAnswered && !isSelected && isCorrect && <i className="fas fa-check"></i>}
                                </div>
                            </button>
                        );
                    })}
                </div>

                {/* Instant Feedback Description Box */}
                {isAnswered && activeDescription && (
                    <div className={`ml-quiz-feedback-box ${selectedIsCorrect ? 'is-correct' : 'is-wrong'}`}>
                        <div className="ml-feedback-header">
                            <i className={`fas fa-${selectedIsCorrect ? 'circle-check' : 'circle-exclamation'}`}></i>
                            <span>{selectedIsCorrect ? t('ml_spot_on', 'Spot On!') : t('ml_not_quite', 'Not Quite!')}</span>
                        </div>
                        <p className="ml-feedback-body">{activeDescription}</p>
                    </div>
                )}

                {/* Navigation Chevrons & Resume Footer */}
                <div className="ml-quiz-footer">
                    <button 
                        className="ml-quiz-chevron-btn" 
                        onClick={handlePrev} 
                        disabled={currentIndex === 0}
                        title={t('ml_prev_q', 'Previous Question')}
                    >
                        <i className="fas fa-chevron-left"></i>
                    </button>

                    <div className="ml-quiz-stepper-dots">
                        {questions.length > 1 && questions.map((_, dotIdx) => (
                            <span 
                                key={dotIdx} 
                                className={`ml-stepper-dot ${dotIdx === currentIndex ? 'active' : ''} ${userAnswers[questions[dotIdx].id || dotIdx] !== undefined ? 'answered' : ''}`}
                            ></span>
                        ))}
                    </div>

                    {isLastQuestion ? (
                        <button 
                            className={`ml-quiz-continue-btn ${isAnswered && allAnswered ? 'is-ready' : ''}`}
                            onClick={handleFinishQuiz}
                            disabled={!isAnswered || !allAnswered}
                            title={isAnswered && allAnswered ? t('ml_continue_lecture', 'Continue Lecture') : t('ml_select_answer_first', 'Select an answer first')}
                        >
                            <span>{t('ml_continue_lecture', 'Continue Lecture')}</span>
                            <i className="fas fa-play"></i>
                        </button>
                    ) : (
                        <button 
                            className="ml-quiz-chevron-btn next" 
                            onClick={handleNext}
                            disabled={!isAnswered}
                            title={isAnswered ? t('ml_next_q', 'Next Question') : t('ml_select_answer_first', 'Select an answer first')}
                        >
                            <i className="fas fa-chevron-right"></i>
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
};

export default MironQuizCard;