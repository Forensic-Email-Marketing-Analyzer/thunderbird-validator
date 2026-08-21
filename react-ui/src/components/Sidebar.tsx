import { useState } from 'react';
import { ChevronRight, LayoutDashboard, History, Settings } from 'lucide-react';

interface SidebarProps {
  activeView: string;
  setActiveView: (view: string) => void;
}

export default function Sidebar({ activeView, setActiveView }: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <aside className={`sidebar ${collapsed ? 'collapsed' : ''}`} id="app-sidebar">
      <div className="sb-toggle" id="sb-toggle" onClick={() => setCollapsed(!collapsed)}>
        <ChevronRight size={16} strokeWidth={2.5} style={{ transform: collapsed ? 'rotate(0deg)' : 'rotate(180deg)', transition: 'transform 0.4s' }} />
      </div>

      {/* Espaciador superior para el botón de colapsar */}
      <div style={{ height: 80 }} />

      <div className="sb-section">
        <div className="sb-section-title">MENÚ PRINCIPAL</div>
        <div 
          className={`sb-link ${activeView === 'forensic' ? 'active' : ''}`} 
          onClick={() => setActiveView('forensic')}
        >
          <LayoutDashboard size={18} strokeWidth={2} />
          <span className="sb-link-text">Panel Forense</span>
        </div>
        <div className="sb-link" style={{ opacity: 0.5, cursor: 'not-allowed' }}>
          <History size={18} strokeWidth={2} />
          <span className="sb-link-text">Historial Análisis</span>
        </div>
      </div>

      <div className="sb-section" style={{ marginTop: 'auto', paddingBottom: 24 }}>
        <div className="sb-section-title">SISTEMA</div>
        <div 
          className={`sb-link ${activeView === 'config' ? 'active' : ''}`}
          onClick={() => setActiveView('config')}
        >
          <Settings size={18} strokeWidth={2} />
          <span className="sb-link-text">Configuración</span>
        </div>
      </div>
    </aside>
  );
}
