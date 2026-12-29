import React, { useState } from 'react';
import { marked } from 'https://esm.sh/marked';
import katex from 'https://esm.sh/katex@0.16.11';
import DOMPurify from 'dompurify';
import { usePlatform, logQuestionAttempt } from '@linkup-platform/sdk-core';
import './InlineChatQuiz.css';

const renderMathText = (content) => {
    if (!content) return "";
    let str = String(content);
    const mathMap = new Map();
    let counter = 0;

    // 1. Display Equations ($...$ and \[...\])
    str = str.replace(/\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\]/g, (match, p1, p2) => {
        const math = p1 || p2;
        const key = `@@@QUIZ_MATH_DISP_${counter++}@@@`;
        try {
            const html = katex.renderToString(math.trim(), { displayMode: true, throwOnError: false, strict: false });
            mathMap.set(key, html);
            return key;
        } catch (e) {
            return match;
        }
    });

    // 2. Inline Math ($...$ and \(...\))
    str = str.replace(/(?<!\\)\$([^\$\n]+?)(?<!\\)\$|\\\(([\s\S]+?)\\\)/g, (match, p1, p2) => {
        const math = p1 || p2;
        const key = `@@@QUIZ_MATH_INL_${counter++}@@@`;
        try {
            const html = katex.renderToString(math.trim(), { displayMode: false, throwOnError: false, strict: false });
            mathMap.set(key, html);
            return key;
        } catch (e) {
            return match;
        }
    });

    // Parse Markdown to match the MironChat.jsx pipeline and safely handle HTML entities
    let html = marked.parse(str);

    mathMap.forEach((katexHtml, key) => {
        html = html.split(key).join(katexHtml);
    });

    return DOMPurify.sanitize(html, {
        USE_PROFILES: { html: true, mathMl: true, svg: true },
        ADD_ATTR: ['style', 'class', 'aria-hidden']
    });
};

const InlineChatQuiz = ({ quiz, onSubmit }) => {
    const { sessionUser, t } = usePlatform();
    const questions = Array.isArray(quiz?.questions) ? quiz.questions : [];
    const [currentIndex, setCurrentIndex] = useState(0);
    const [answers, setAnswers] = useState({});
    const [submitted, setSubmitted] = useState(false);

    if (questions.length === 0) return null;

    const currentQ = questions[currentIndex] || questions[0];
    const total = questions.length;
    const answeredCount = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== '').length;
    const progressPct = ((currentIndex + 1) / total) * 100;

    const handleSelect = (qId, val) => {
        if (submitted) return;
        setAnswers(prev => ({ ...prev, [qId]: val }));
        if (navigator.vibrate) navigator.vibrate(14);
    };

    const handleSubmit = () => {
        if (submitted) return;
        setSubmitted(true);
        const summary = questions.map((q, i) => {
            const userAns = answers[q.id] || 'Skipped';
            return `Question ${i + 1}: "${q.text}"\nMy Selected Answer: ${userAns}`;
        }).join('\n\n');

        onSubmit(`[Quiz Submission: ${quiz.title}]\n\n${summary}\n\nPlease evaluate my answers, score them, and explain any mistakes in your informal peer tone.`);

        if (sessionUser?.id) {
            questions.forEach(q => {
                const ans = answers[q.id];
                const isUuid = (val) => typeof val === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);

                logQuestionAttempt({
                    userId: sessionUser.id,
                    questionId: isUuid(q.id) ? q.id : null,
                    courseCode: quiz.course_code || 'Miron Chat',
                    topicTag: quiz.title || 'AI Quiz',
                    sourceType: 'miron_quiz',
                    sourceId: null,
                    userAnswer: ans
                });
            });
        }
    };

    const isLast = currentIndex === total - 1;

    return (
        <div className="miron-quiz-card" onTouchStart={(e) => e.stopPropagation()}>
            <div className="mq-header">
                <span className="mq-header-title">{quiz.title}</span>
                <span className="mq-counter">{currentIndex + 1} / {total}</span>
            </div>

            <div className="mq-progress-track">
                <div className="mq-progress-fill" style={{ width: `${progressPct}%` }}></div>
            </div>

            <div className="mq-body">
                <div key={currentQ.id || currentIndex} className="mq-question mq-slide-in">
                    <div className="mq-q-text">
                        <span className="mq-q-num">Q{currentIndex + 1}. </span>
                        <div className="mq-q-content" style={{ display: 'inline' }} dangerouslySetInnerHTML={{ __html: renderMathText(currentQ.text) }} />
                    </div>

                    {currentQ.question_type === 'true_false' ? (
                        <div className="mq-tf-pad">
                            <button
                                type="button"
                                className={`mq-tf-btn ${answers[currentQ.id] === 'True' ? 'active-true' : ''}`}
                                onClick={() => handleSelect(currentQ.id, 'True')}
                            >
                                TRUE
                            </button>
                            <button
                                type="button"
                                className={`mq-tf-btn ${answers[currentQ.id] === 'False' ? 'active-false' : ''}`}
                                onClick={() => handleSelect(currentQ.id, 'False')}
                            >
                                FALSE
                            </button>
                        </div>
                    ) : (
                        <div className="mq-options">
                            {currentQ.options?.map((opt, oIdx) => {
                                const optText = typeof opt === 'string' ? opt : opt.text;
                                return (
                                    <button
                                        type="button"
                                        key={oIdx}
                                        className={`mq-opt-btn ${answers[currentQ.id] === optText ? 'active' : ''}`}
                                        onClick={() => handleSelect(currentQ.id, optText)}
                                    >
                                        <div className="mq-opt-ind"></div>
                                        <div className="mq-opt-content" style={{ flex: 1, textAlign: 'left' }} dangerouslySetInnerHTML={{ __html: renderMathText(optText) }} />
                                    </button>
                                );
                            })}
                        </div>
                    )}
                </div>

                <div className="mq-dots-row">
                    {questions.map((q, idx) => {
                        const isAnswered = answers[q.id] !== undefined && answers[q.id] !== '';
                        return (
                            <button
                                type="button"
                                key={q.id || idx}
                                className={`mq-dot ${idx === currentIndex ? 'is-current' : ''} ${isAnswered ? 'is-answered' : ''}`}
                                onClick={() => setCurrentIndex(idx)}
                                aria-label={`Question ${idx + 1}`}
                            />
                        );
                    })}
                </div>

                <div className="mq-nav-row">
                    <button
                        type="button"
                        className="mq-nav-btn"
                        disabled={currentIndex === 0}
                        onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
                    >
                        <i className="fas fa-chevron-left"></i>
                        <span>{t('common_prev', null, 'Prev')}</span>
                    </button>

                    {!isLast ? (
                        <button
                            type="button"
                            className="mq-nav-btn is-primary"
                            onClick={() => setCurrentIndex((i) => Math.min(total - 1, i + 1))}
                        >
                            <span>{t('common_next', null, 'Next')}</span>
                            <i className="fas fa-chevron-right"></i>
                        </button>
                    ) : (
                        <button
                            type="button"
                            className="mq-submit-btn"
                            disabled={submitted}
                            onClick={handleSubmit}
                        >
                            <span>
                                {submitted
                                    ? t('quiz_submitted', null, 'Submitted')
                                    : `${t('quiz_submit', null, 'Submit')} (${answeredCount}/${total})`}
                            </span>
                            <i className="fas fa-check"></i>
                        </button>
                    )}
                </div>

                {!isLast && answeredCount === total && !submitted && (
                    <button type="button" className="mq-submit-btn" onClick={handleSubmit}>
                        <span>{t('quiz_submit', null, 'Submit All Answers')} ({total}/{total})</span>
                        <i className="fas fa-check"></i>
                    </button>
                )}
            </div>
        </div>
    );
};

export default InlineChatQuiz;