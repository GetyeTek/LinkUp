import React, { useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import './FloatingMironOrb.css';

const FloatingMironOrb = ({ mironAvatarUrl, isConnected, onClick }) => {
    const orbRef = useRef(null);
    const [pos, setPos] = useState({ x: window.innerWidth - 96, y: window.innerHeight - 240 });
    const dragStart = useRef(null);
    const suppressNextClickRef = useRef(false);

    const handlePointerDown = (e) => {
        e.stopPropagation();
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (err) {}
        suppressNextClickRef.current = false;
        dragStart.current = { 
            offsetX: e.clientX - pos.x, 
            offsetY: e.clientY - pos.y, 
            startX: e.clientX,
            startY: e.clientY,
            isDragging: false 
        };
    };

    const handlePointerMove = (e) => {
        if (!dragStart.current) return;
        const dx = Math.abs(e.clientX - dragStart.current.startX);
        const dy = Math.abs(e.clientY - dragStart.current.startY);
        
        if (dx > 8 || dy > 8) dragStart.current.isDragging = true;

        if (dragStart.current.isDragging) {
            const newX = e.clientX - dragStart.current.offsetX;
            const newY = e.clientY - dragStart.current.offsetY;
            setPos({ 
                x: Math.max(10, Math.min(newX, window.innerWidth - 86)), 
                y: Math.max(50, Math.min(newY, window.innerHeight - 100)) 
            });
        }
    };

    const handlePointerUp = (e) => {
        e.stopPropagation();
        suppressNextClickRef.current = Boolean(dragStart.current?.isDragging);
        dragStart.current = null;
    };

    const handleOrbClick = (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (suppressNextClickRef.current) {
            suppressNextClickRef.current = false;
            return;
        }
        onClick?.();
    };

    const orbNode = (
        <div 
            className="floating-miron-orb" 
            ref={orbRef} 
            style={{ left: pos.x, top: pos.y, display: 'flex', zIndex: 25000 }}
            onPointerDown={handlePointerDown} 
            onPointerMove={handlePointerMove} 
            onPointerUp={handlePointerUp}
            onClick={handleOrbClick}
        >
            {isConnected && <div className="miron-orb-pulse-ring"></div>}
            <img src={mironAvatarUrl} className="floating-miron-orb-host" alt="Miron Studio" />
            <div className="miron-orb-expand-badge"><i className="fas fa-expand-alt"></i></div>
        </div>
    );

    if (typeof document !== 'undefined' && document.body) {
        return createPortal(orbNode, document.body);
    }
    return orbNode;
};

export default FloatingMironOrb;