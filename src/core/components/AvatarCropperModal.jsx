import React, { useState, useEffect, useRef } from 'react';
import { usePlatform } from '@linkup-platform/sdk-core';

const AvatarCropperModal = ({ imageFile, onCancel, onSave }) => {
  const { t } = usePlatform();
  const [src, setSrc] = useState('');
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const [dim, setDim] = useState({ w: 256, h: 256 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const imgRef = useRef(null);

  useEffect(() => {
      const url = URL.createObjectURL(imageFile);
      setSrc(url);
      return () => URL.revokeObjectURL(url);
  }, [imageFile]);

  const handleImageLoad = (e) => {
      const nw = e.target.naturalWidth || 256;
      const nh = e.target.naturalHeight || 256;
      const scaleBase = Math.min(256 / nw, 256 / nh);
      setDim({ w: nw * scaleBase, h: nh * scaleBase });
      setZoom(1);
      setPos({ x: 0, y: 0 });
  };

  const handleStart = (clientX, clientY) => {
      setIsDragging(true);
      dragStart.current = { x: clientX - pos.x, y: clientY - pos.y };
  };

  const handleMove = (clientX, clientY) => {
      if (!isDragging) return;
      setPos({ x: clientX - dragStart.current.x, y: clientY - dragStart.current.y });
  };

  const handleEnd = () => setIsDragging(false);

  const generateCrop = () => {
      if (!imgRef.current) return;
      const canvas = document.createElement('canvas');
      canvas.width = 512;
      canvas.height = 512;
      const ctx = canvas.getContext('2d');
      
      const img = imgRef.current;
      const rw = dim.w;
      const rh = dim.h;

      ctx.clearRect(0, 0, 512, 512);
      ctx.scale(2, 2);
      ctx.beginPath();
      ctx.arc(128, 128, 128, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      ctx.fillStyle = '#0f1014';
      ctx.fillRect(0, 0, 256, 256);
      
      ctx.translate(128 + pos.x, 128 + pos.y);
      ctx.scale(zoom, zoom);
      ctx.drawImage(img, -rw / 2, -rh / 2, rw, rh);

      canvas.toBlob((blob) => {
          onSave(blob);
      }, 'image/png');
  };

  return (
      <div className="cropper-overlay">
          <div className="cropper-card">
              <h3>{t('crop_title', null, 'Adjust Profile Picture')}</h3>
              <div 
                  className="cropper-viewport"
                  onMouseDown={e => handleStart(e.clientX, e.clientY)}
                  onMouseMove={e => handleMove(e.clientX, e.clientY)}
                  onMouseUp={handleEnd}
                  onMouseLeave={handleEnd}
                  onTouchStart={e => handleStart(e.touches[0].clientX, e.touches[0].clientY)}
                  onTouchMove={e => handleMove(e.touches[0].clientX, e.touches[0].clientY)}
                  onTouchEnd={handleEnd}
              >
                  <img 
                      ref={imgRef}
                      src={src} 
                      draggable={false}
                      onLoad={handleImageLoad}
                      style={{
                          width: `${dim.w}px`,
                          height: `${dim.h}px`,
                          maxWidth: 'none',
                          maxHeight: 'none',
                          transform: `translate(calc(-50% + ${pos.x}px), calc(-50% + ${pos.y}px)) scale(${zoom})`
                      }}
                      className="cropper-image"
                      alt="Crop Source"
                  />
                  <div className="cropper-mask"></div>
              </div>
              <div className="cropper-controls">
                  <i className="fas fa-search-minus"></i>
                  <input type="range" min="0.6" max="3" step="0.01" value={zoom} onChange={e => setZoom(parseFloat(e.target.value))} />
                  <i className="fas fa-search-plus"></i>
              </div>
              <div className="cropper-actions">
                  <button className="btn-crop-cancel" onClick={onCancel}>{t('crop_cancel', null, 'Cancel')}</button>
                  <button className="btn-crop-save" onClick={generateCrop}>{t('crop_apply', null, 'Apply')}</button>
              </div>
          </div>
      </div>
  );
};

export default AvatarCropperModal;