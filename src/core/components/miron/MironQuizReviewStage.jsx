import React from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';
import './MironQuizReviewStage.css';

const optionMatchesFocus = (opt, focusedOptionId) => {
    if (!focusedOptionId) return false;
    const normFocus = String(focusedOptionId).trim().toLowerCase();
    const normId = String(opt.id ?? '').trim().toLowerCase();
    const normLetter = String(opt.letter ?? '').trim().toLowerCase();
    return normFocus === normId || normFocus === normLetter;
};

const MironQuizReviewStage = ({
    questions = [],
    focusedStep = null,
    onSelectQuestion,
    isSpeaking = false,
    ccEnabled = false,
    onToggleCc
}) => {
    const { t } = usePlatform();
    if (!Array.isArray(questions) || questions.length === 0) return null;

    const activeQIdx = (() => {
        if (focusedStep?.questionId) {
            const idx = questions.findIndex(q => String(q.id) === String(focusedStep.questionId));
            if (idx !== -1) return idx;
        }
        return 0;
    })();

    const activeQ = questions[activeQIdx] || questions[0];
    const focusedOptionId = focusedStep?.optionId || null;
    const hasSpotlight = Boolean(focusedOptionId && focusedOptionId !== 'overview');
    const isPromptFocused = focusedOptionId === 'question';
    const isTF = activeQ.type === 'tf';

    return (
        <div className="ml-qr-shell">
            <div className="ml-qa-visual-bar">
                <span className="ml-qa-visual-pill">
                    <i className="fas fa-brain"></i>
                    {t('ml_qr_header', 'QUIZ REVIEW • MISSED {cur} OF {tot}').replace('{cur}', String(activeQIdx + 1)).replace('{tot}', String(questions.length))}
                </span>
                <div className="ml-qa-visual-bar-right">
                    <button
                        type="button"
                        className={`ml-qa-cc-btn ${ccEnabled ? 'active' : ''}`}
                        onClick={() => onToggleCc?.()}
                        title={t('ml_toggle_cc', 'Toggle Live Captions')}
                    >
                        CC
                    </button>
                    {isSpeaking && (
                        <span className="ml-qa-voice-wave">
                            <span></span><span></span><span></span><span></span>
                        </span>
                    )}
                </div>
            </div>

            <div className="ml-qr-body">
                <div className={`ml-qr-prompt-card ${isPromptFocused ? 'is-highlighted' : (hasSpotlight ? 'is-dimmed' : '')}`}>
                    <div className="ml-qr-qtype-row">
                        <span className="ml-qr-qtype-pill">
                            {isTF ? t('ml_qr_tf', 'TRUE / FALSE') : t('ml_qr_mc', 'MULTIPLE CHOICE')}
                        </span>
                    </div>
                    <h3 className="ml-qr-prompt-text">{activeQ.prompt}</h3>
                </div>

                <div className={`ml-qr-options-list ${isTF ? 'is-tf' : ''}`}>
                    {(activeQ.options || []).map((opt, idx) => {
                        const isFocused = optionMatchesFocus(opt, focusedOptionId);
                        const isDimmed = hasSpotlight && !isFocused;

                        return (
                            <div
                                key={opt.id ?? idx}
                                className={`ml-qr-option-card ${opt.isCorrect ? 'is-correct-choice' : 'is-wrong-choice'} ${isFocused ? 'is-highlighted' : ''} ${isDimmed ? 'is-dimmed' : ''}`}
                            >
                                <div className="ml-qr-opt-left">
                                    <span className="ml-qr-opt-letter">{opt.letter}</span>
                                    <span className="ml-qr-opt-text">{opt.text}</span>
                                </div>
                                <div className="ml-qr-opt-right">
                                    {opt.isUserChoice && !opt.isCorrect && (
                                        <span className="ml-qr-user-pick-tag">{t('ml_qr_your_pick', 'Your Pick')}</span>
                                    )}
                                    <i className={`fas ${opt.isCorrect ? 'fa-circle-check' : 'fa-circle-xmark'} ml-qr-status-icon`}></i>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {questions.length > 1 && (
                <div className="ml-qr-stepper-bar">
                    {questions.map((q, qIdx) => (
                        <button
                            key={q.id || qIdx}
                            type="button"
                            className={`ml-qr-q-pill ${qIdx === activeQIdx ? 'active' : ''}`}
                            onClick={() => onSelectQuestion?.(q.id)}
                        >
                            {t('ml_qr_missed_n', 'Missed #{n}').replace('{n}', String(qIdx + 1))}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
};

export default MironQuizReviewStage;