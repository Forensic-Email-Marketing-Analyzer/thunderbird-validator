import { useState } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import ConfigView from './components/ConfigView';
import EmailModal from './components/EmailModal';

export interface AnalysisResult {
  trust_score: number;
  status: string;
  breakdown: {
    asn: number;
    msgid: number;
    auth: number;
  };
}

export interface EmlData {
  from: string;
  to: string;
  subject: string;
  date: string;
  body: string;
}

export interface HistoryItem {
  subject: string;
  sender: string;
  score: number;
}

function App() {
  const [activeView, setActiveView] = useState('forensic');
  const [emlData, setEmlData] = useState<EmlData | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [historyList, setHistoryList] = useState<HistoryItem[]>([]);

  return (
    <>
      <Sidebar activeView={activeView} setActiveView={setActiveView} />
      <div className="dashboard-wrapper">
        <div className="breadcrumb">
          <span className="breadcrumb-title">
            {activeView === 'forensic' ? 'Panel Forense' : 'Configuración'}
          </span>
          {activeView === 'forensic' && (
            <span 
              className="breadcrumb-badge" 
              id="main-status-badge" 
              style={{ 
                background: analysisResult 
                  ? (analysisResult.status === 'TRUSTED' || analysisResult.trust_score >= 80 
                      ? 'rgba(16,185,129,0.14)' 
                      : (analysisResult.status === 'UNVERIFIED' || analysisResult.status === 'NEUTRAL')
                      ? 'rgba(100,116,139,0.14)'
                      : analysisResult.trust_score >= 50 
                      ? 'rgba(245,158,11,0.14)' 
                      : 'rgba(239,68,68,0.14)') 
                  : 'rgba(255,255,255,0.1)',
                color: analysisResult 
                  ? (analysisResult.status === 'TRUSTED' || analysisResult.trust_score >= 80 
                      ? 'var(--accent-green)' 
                      : (analysisResult.status === 'UNVERIFIED' || analysisResult.status === 'NEUTRAL')
                      ? 'var(--text-muted)'
                      : analysisResult.trust_score >= 50 
                      ? 'var(--accent-orange)' 
                      : 'var(--accent-red)') 
                  : 'var(--text-muted)'
              }}
            >
              {analysisResult 
                ? (analysisResult.status === 'TRUSTED' || analysisResult.trust_score >= 80 
                    ? 'Confiable' 
                    : (analysisResult.status === 'UNVERIFIED' || analysisResult.status === 'NEUTRAL')
                    ? 'No Verificado'
                    : analysisResult.trust_score >= 50 
                    ? 'Sospechoso' 
                    : (analysisResult.status === 'PHISHING_ALERT' ? 'Phishing Detectado' : 'Riesgo alto')) 
                : 'En espera'}
            </span>
          )}
        </div>
        
        <div className="dashboard-body">
          {activeView === 'forensic' ? (
            <Dashboard 
              emlData={emlData} 
              setEmlData={setEmlData} 
              analysisResult={analysisResult} 
              setAnalysisResult={setAnalysisResult} 
              setLoading={setLoading}
              onOpenModal={() => setModalOpen(true)}
              historyList={historyList}
              setHistoryList={setHistoryList}
            />
          ) : (
            <ConfigView />
          )}
        </div>
      </div>

      {/* Overlay de Carga */}
      {loading && (
        <div id="loading-overlay" style={{ display: 'flex' }}>
          <div className="spinner"></div>
          <div style={{ fontFamily: 'Outfit', fontSize: '17px', letterSpacing: '1px' }}>Desensamblando EML...</div>
        </div>
      )}

      {/* Modal Visor Eml */}
      {emlData && (
        <EmailModal 
          isOpen={modalOpen} 
          onClose={() => setModalOpen(false)} 
          emlData={emlData} 
        />
      )}
    </>
  );
}

export default App;
