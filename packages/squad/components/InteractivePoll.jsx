import React, { useState, useEffect, useRef } from 'react';
import { supabase, usePlatform } from '@linkup-platform/sdk-core';
import './InteractivePoll.css';

const InteractivePoll = ({ pollData, msgId, currentUser }) => {
    const { t } = usePlatform();
    const [votes, setVotes] = useState([]);
    const [currentTime, setCurrentTime] = useState(Date.now());
    const [isNearViewport, setIsNearViewport] = useState(false);
    const pollContainerRef = useRef(null);

    const isExpired = pollData.is_stopped || (pollData.deadline && new Date(pollData.deadline).getTime() < currentTime);

    useEffect(() => {
        const el = pollContainerRef.current;
        if (!el || isNearViewport) return;
        if (typeof IntersectionObserver === 'undefined') {
            setIsNearViewport(true);
            return;
        }
        const obs = new IntersectionObserver((entries) => {
            if (entries.some(e => e.isIntersecting)) {
                setIsNearViewport(true);
                obs.disconnect();
            }
        }, { rootMargin: '250px' });
        obs.observe(el);
        return () => obs.disconnect();
    }, [isNearViewport]);

    useEffect(() => {
        if (!isNearViewport || String(msgId).startsWith('temp-')) return;

        const fetchVotes = async () => {
            const { data } = await supabase.from('poll_votes').select('user_id, option_index').eq('message_id', msgId);
            if (data) setVotes(data);
        };
        fetchVotes();

        if (isExpired) return;

        const channel = supabase.channel(`poll_${msgId}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'poll_votes', filter: `message_id=eq.${msgId}` }, (payload) => {
                setVotes(prev => [...prev, { user_id: payload.new.user_id, option_index: payload.new.option_index }]);
            })
            .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'poll_votes', filter: `message_id=eq.${msgId}` }, (payload) => {
                setVotes(prev => prev.filter(v => !(v.user_id === payload.old.user_id && v.option_index === payload.old.option_index)));
            })
            .subscribe();

        const timer = setInterval(() => setCurrentTime(Date.now()), 60000);

        return () => {
            supabase.removeChannel(channel);
            clearInterval(timer);
        };
    }, [msgId, isNearViewport, isExpired]);
    const myVotes = votes.filter(v => v.user_id === currentUser.id).map(v => v.option_index);
    const hasVoted = myVotes.length > 0;
    const totalVotes = votes.length;

    // A poll reveals answers if: it's expired OR the user has voted
    const showResults = hasVoted || isExpired;

    const handleVote = async (index) => {
        if (String(msgId).startsWith('temp-')) return;
        if (isExpired) return;
        // In Quiz Mode, we lock the poll after the first interaction
        if (pollData.quiz_mode && hasVoted) return;
        // If standard poll and revoting is not allowed, lock entirely
        if (!pollData.quiz_mode && hasVoted && !pollData.allow_revote) return;

        // Optimistic UI updates
        const isSelected = myVotes.includes(index);
        
        setVotes(prev => {
            let next = [...prev];
            if (!pollData.multiple_answers && !isSelected) {
                next = next.filter(v => v.user_id !== currentUser.id);
            }
            if (isSelected) {
                if (pollData.allow_revote) next = next.filter(v => !(v.user_id === currentUser.id && v.option_index === index));
            } else {
                next.push({ user_id: currentUser.id, option_index: index });
            }
            return next;
        });

        // Fire RPC securely - Parameters matched to short SQL names
        try {
            await supabase.rpc('cast_poll_vote', { req_message_id: msgId, req_option_index: index });
        } catch (err) {
            console.error("Vote failed:", err);
            // In a production app, we would rollback the optimistic update here on failure
        }
    };

    const formatDeadline = (iso, isStopped) => {
        if (isStopped) return t('poll_ended', 'Poll Ended');
        if (!iso) return null;
        const ms = new Date(iso).getTime() - currentTime;
        if (ms <= 0) return t('poll_ended', 'Poll Ended');
        const hrs = Math.floor(ms / 3600000);
        const mins = Math.floor((ms % 3600000) / 60000);
        if (hrs > 24) return t('sq_poll_ends_d', 'Ends in {d}d').replace('{d}', String(Math.floor(hrs/24)));
        if (hrs > 0) return t('sq_poll_ends_hm', 'Ends in {h}h {m}m').replace('{h}', String(hrs)).replace('{m}', String(mins));
        return t('sq_poll_ends_m', 'Ends in {m}m').replace('{m}', String(mins));
    };

    return (
        <div className="poll-bubble-container" ref={pollContainerRef}>
            <div className="poll-header">
                <div className="poll-meta-tag">
                    <i className="fas fa-chart-bar"></i>
                    {t('sq_poll_tag', 'Poll')}
                </div>
                <div className="poll-question">{pollData.question}</div>
                {pollData.description && <div className="poll-description">{pollData.description}</div>}
            </div>

            <div className="poll-options-list">
                {pollData.options.map((optText, idx) => {
                    const voteCount = votes.filter(v => v.option_index === idx).length;
                    const percentage = totalVotes === 0 ? 0 : Math.round((voteCount / totalVotes) * 100);
                    const isSelected = myVotes.includes(idx);
                    
                    let indicatorClass = "poll-indicator";
                    if (pollData.quiz_mode && showResults) {
                        if (idx === pollData.correct_option_index) {
                            indicatorClass += " quiz-correct";
                        } else if (isSelected) {
                            indicatorClass += " quiz-wrong";
                        }
                    }

                    return (
                        <div 
                            key={idx} 
                            className={`poll-option-btn ${isSelected ? 'selected' : ''} ${isExpired || (hasVoted && (!pollData.allow_revote || pollData.quiz_mode)) ? 'disabled' : ''}`}
                            onClick={(e) => {
                                e.stopPropagation();
                                handleVote(idx);
                            }}
                        >
                            {showResults && (
                                <div className="poll-progress-fill" style={{ transform: `scaleX(${percentage / 100})` }}></div>
                            )}
                            <div className="poll-option-content">
                                <div className={indicatorClass}></div>
                                <div className="poll-option-text">{optText}</div>
                                {showResults && <div className="poll-option-perc">{percentage}%</div>}
                            </div>
                        </div>
                    );
                })}
            </div>

            <div className="poll-footer-meta">
                <span>{totalVotes === 1 ? t('poll_vote_singular', '1 vote') : t('poll_vote_plural', '{count} votes').replace('{count}', String(totalVotes))}</span>
                {(pollData.deadline || pollData.is_stopped) && <span>{formatDeadline(pollData.deadline, pollData.is_stopped)}</span>}
            </div>
        </div>
    );
};

export default InteractivePoll;