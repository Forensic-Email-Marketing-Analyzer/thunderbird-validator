import { X } from 'lucide-react';
import type { EmlData } from '../App';

interface EmailModalProps {
  isOpen: boolean;
  onClose: () => void;
  emlData: EmlData;
}

export default function EmailModal({ isOpen, onClose, emlData }: EmailModalProps) {
  if (!isOpen) return null;

  const isHtml = emlData.body.includes('<html') || emlData.body.includes('<body') || emlData.body.includes('<table');

  return (
    <div 
      style={{ 
        position: 'absolute', inset: 0, 
        background: 'rgba(5,7,13,0.85)', backdropFilter: 'blur(12px)', 
        zIndex: 100, display: 'flex', alignItems: 'center', justifyContent: 'center',
        animation: 'fadeIn 0.2s forwards'
      }}
    >
      <div 
        style={{ 
          width: 900, maxWidth: '90%', height: '80vh', 
          background: 'var(--glass-main)', border: '1px solid var(--glass-border)', 
          borderRadius: 24, boxShadow: '0 40px 100px rgba(0,0,0,0.8)', 
          display: 'flex', flexDirection: 'column', overflow: 'hidden', position: 'relative' 
        }}
      >
        {/* Modal Header */}
        <div 
          style={{ 
            padding: '24px 30px', borderBottom: '1px solid rgba(255,255,255,0.06)', 
            display: 'flex', justifyContent: 'space-between', alignItems: 'center', 
            background: 'rgba(255,255,255,0.02)' 
          }}
        >
          <div>
            <div style={{ fontFamily: 'Outfit', fontSize: 22, fontWeight: 600 }}>{emlData.subject || 'Sin Asunto'}</div>
            <div style={{ display: 'flex', gap: 12, marginTop: 8, fontSize: 13, color: 'var(--text-muted)' }}>
              <div><span style={{ color: 'var(--text-dim)' }}>De:</span> <span style={{ color: 'var(--text-main)' }}>{emlData.from}</span></div>
              <div><span style={{ color: 'var(--text-dim)' }}>Para:</span> <span style={{ color: 'var(--text-main)' }}>{emlData.to}</span></div>
              <div><span style={{ color: 'var(--text-dim)' }}>Fecha:</span> <span style={{ color: 'var(--text-main)' }}>{emlData.date}</span></div>
            </div>
          </div>
          <div 
            onClick={onClose} 
            style={{ 
              width: 36, height: 36, borderRadius: 10, 
              background: 'rgba(255,255,255,0.05)', display: 'flex', 
              alignItems: 'center', justifyContent: 'center', cursor: 'pointer', 
              border: '1px solid rgba(255,255,255,0.1)', color: 'var(--text-muted)'
            }}
          >
            <X size={20} />
          </div>
        </div>
        
        {/* Modal Body */}
        <div style={{ flex: 1, padding: 30, overflowY: 'auto', background: '#fff', color: '#222' }}>
          {isHtml ? (
            <iframe 
              srcDoc={emlData.body} 
              style={{ width: '100%', height: '100%', border: 'none', background: '#fff' }} 
            />
          ) : (
            <div style={{ fontFamily: 'Inter, sans-serif', fontSize: 14, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>
              {emlData.body || 'No se pudo extraer el cuerpo del texto.'}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
