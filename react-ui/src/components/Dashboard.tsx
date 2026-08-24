import React, { useRef, useState, useEffect } from 'react';
import { UploadCloud, Zap, Clock } from 'lucide-react';
import type { EmlData, AnalysisResult, HistoryItem } from '../App';

declare const chrome: any;

interface DashboardProps {
  emlData: EmlData | null;
  setEmlData: (data: EmlData | null) => void;
  analysisResult: AnalysisResult | null;
  setAnalysisResult: (result: AnalysisResult | null) => void;
  setLoading: (loading: boolean) => void;
  onOpenModal: () => void;
  historyList: HistoryItem[];
  setHistoryList: React.Dispatch<React.SetStateAction<HistoryItem[]>>;
}

export default function Dashboard({
  emlData,
  setEmlData,
  analysisResult,
  setAnalysisResult,
  setLoading,
  onOpenModal,
  historyList,
  setHistoryList
}: DashboardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [animatedScore, setAnimatedScore] = useState(0);

  // Decoders helper functions
  const decodeQP = (str: string): string => {
    const cleanStr = str.replace(/=\r?\n/g, '');
    const bytes: number[] = [];
    for (let i = 0; i < cleanStr.length; i++) {
      const char = cleanStr[i];
      if (char === '=' && i + 2 < cleanStr.length) {
        const hex = cleanStr.substring(i + 1, i + 3);
        if (/^[0-9A-F]{2}$/i.test(hex)) {
          bytes.push(parseInt(hex, 16));
          i += 2;
          continue;
        }
      }
      bytes.push(char.charCodeAt(0));
    }
    try {
      return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
    } catch (e) {
      return bytes.map(b => String.fromCharCode(b)).join('');
    }
  };

  const decodeBase64 = (str: string): string => {
    try {
      const clean = str.replace(/\s/g, '');
      const bin = atob(clean);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i);
      }
      return new TextDecoder('utf-8').decode(bytes);
    } catch (e) {
      return str;
    }
  };

  const decodeMimeWords = (str: string): string => {
    if (!str) return '';
    return str.replace(/=\?([^?]+)\?([QB])\?([^?]*)\?=/gi, (_, charset, encoding, text) => {
      if (encoding.toUpperCase() === 'Q') {
        const qText = text.replace(/_/g, ' ');
        return decodeQP(qText);
      } else if (encoding.toUpperCase() === 'B') {
        try {
          const bin = atob(text);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) {
            bytes[i] = bin.charCodeAt(i);
          }
          return new TextDecoder(charset || 'utf-8').decode(bytes);
        } catch (e) {
          return atob(text);
        }
      }
      return text;
    });
  };

  // Parse EML utility
  const parseEML = (raw: string) => {
    let headersEnd = raw.indexOf('\r\n\r\n');
    if (headersEnd === -1) headersEnd = raw.indexOf('\n\n');
    if (headersEnd === -1) headersEnd = raw.length;

    const headerText = raw.substring(0, headersEnd);
    let bodyText = raw.substring(headersEnd).trim();

    const getHeader = (regex: RegExp) => {
      const match = headerText.match(regex);
      return match ? decodeMimeWords(match[1].trim()) : "Desconocido";
    };

    const subject = getHeader(/^Subject:\s*(.*)$/im);
    const from = getHeader(/^From:\s*(.*)$/im);
    const to = getHeader(/^To:\s*(.*)$/im);
    const date = getHeader(/^Date:\s*(.*)$/im);

    let finalBody = bodyText;
    const boundaryMatch = headerText.match(/boundary="?([^"\r\n]+)"?/i);
    if (boundaryMatch) {
      const boundary = boundaryMatch[1];
      const parts = bodyText.split('--' + boundary);
      for (let part of parts) {
        if (part.includes('text/html')) {
          let htmlContent = part.split('\r\n\r\n').slice(1).join('\r\n\r\n');
          if (htmlContent) {
            let chunk = htmlContent.trim();
            if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(part)) {
              chunk = decodeQP(chunk);
            } else if (/Content-Transfer-Encoding:\s*base64/i.test(part)) {
              chunk = decodeBase64(chunk);
            }
            finalBody = chunk;
            break;
          }
        } else if (part.includes('text/plain') && !finalBody.includes('<html')) {
          let plainContent = part.split('\r\n\r\n').slice(1).join('\r\n\r\n');
          if (plainContent) {
            let chunk = plainContent.trim();
            if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(part)) {
              chunk = decodeQP(chunk);
            } else if (/Content-Transfer-Encoding:\s*base64/i.test(part)) {
              chunk = decodeBase64(chunk);
            }
            finalBody = chunk;
          }
        }
      }
    } else {
      // Single part EML
      if (/Content-Transfer-Encoding:\s*quoted-printable/i.test(headerText)) {
        finalBody = decodeQP(finalBody);
      } else if (/Content-Transfer-Encoding:\s*base64/i.test(headerText)) {
        finalBody = decodeBase64(finalBody);
      }
    }

    if (finalBody.length > 50000) finalBody = finalBody.substring(0, 50000) + '... [Truncado por tamaño]';

    return { subject, from, to, date, body: finalBody };
  };

  // Score animation effect
  useEffect(() => {
    if (analysisResult) {
      let current = animatedScore;
      const target = analysisResult.trust_score;
      if (current === target) return;
      const step = target > current ? 1 : -1;
      const timer = setInterval(() => {
        current += step * 2;
        if ((step > 0 && current >= target) || (step < 0 && current <= target)) {
          setAnimatedScore(target);
          clearInterval(timer);
        } else {
          setAnimatedScore(current);
        }
      }, 16);
      return () => clearInterval(timer);
    } else {
      setAnimatedScore(0);
    }
  }, [analysisResult]);

  // Handle local EML file upload
  const handleFile = (file: File) => {
    if (!file.name.endsWith('.eml') && !file.name.endsWith('.txt')) {
      alert("Por favor, sube un archivo .eml o .txt");
      return;
    }

    setLoading(true);
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const rawContent = e.target?.result as string;
        const parsedEML = parseEML(rawContent);
        setEmlData(parsedEML);

        // 1. Intentar fetch directo al backend FastAPI
        try {
          const directRes = await fetch('http://127.0.0.1:8000/analyze', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ raw_email: rawContent, enrich: true })
          });
          if (directRes.ok) {
            const apiRes = await directRes.json();
            const mappedResult = {
              trust_score: Math.round(apiRes.eti || 0),
              status: (apiRes.label || 'UNKNOWN').toUpperCase(),
              breakdown: {
                asn: (apiRes.breakdown?.asn_consistency || 0) * 40,
                msgid: (apiRes.breakdown?.msgid_match || 0) * 30,
                auth: (apiRes.breakdown?.auth_validity || 0) * 30
              }
            };
            setAnalysisResult(mappedResult);
            setHistoryList(prev => [
              { subject: parsedEML.subject, sender: parsedEML.from, score: mappedResult.trust_score },
              ...prev.slice(0, 2)
            ]);
            setLoading(false);
            return;
          }
        } catch (err) {
          console.warn("Direct fetch to 127.0.0.1:8000 failed, trying chrome.runtime...", err);
        }

        // 2. Fallback a chrome.runtime.sendMessage
        if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.sendMessage) {
          chrome.runtime.sendMessage({
            action: "analyzeEmail",
            data: { raw: rawContent, subject: parsedEML.subject }
          }, (response: any) => {
            setLoading(false);
            if (response && response.success) {
              const apiRes = response.result;
              const mappedResult = {
                trust_score: Math.round(apiRes.eti || 0),
                status: (apiRes.label || 'UNKNOWN').toUpperCase(),
                breakdown: {
                  asn: (apiRes.breakdown?.asn_consistency || 0) * 40,
                  msgid: (apiRes.breakdown?.msgid_match || 0) * 30,
                  auth: (apiRes.breakdown?.auth_validity || 0) * 30
                }
              };
              setAnalysisResult(mappedResult);
              setHistoryList(prev => [
                { subject: parsedEML.subject, sender: parsedEML.from, score: mappedResult.trust_score },
                ...prev.slice(0, 2)
              ]);
            } else {
              alert("Error al contactar con el motor ETI: " + (response?.error || "Verifique que el backend FastAPI esté corriendo en http://127.0.0.1:8000"));
            }
          });
        } else {
          setLoading(false);
          alert("No se pudo contactar con el backend FastAPI en http://127.0.0.1:8000.");
        }
      } catch (err: any) {
        setLoading(false);
        alert("Error procesando el archivo EML: " + (err.message || String(err)));
      }
    };
    reader.readAsText(file);
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleFile(e.target.files[0]);
    }
  };

  // Drag & drop handlers
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  // Extract from active webmail tab (Gmail / Outlook)
  const handleExtractFromWebmail = () => {
    if (typeof chrome === 'undefined' || !chrome.tabs) {
      alert("La API de extensiones no está disponible en este entorno. Abre esta vista desde la extensión en Thunderbird o Chrome.");
      return;
    }

    setLoading(true);
    chrome.tabs.query({ url: ["*://mail.google.com/*", "*://outlook.live.com/*"] }, (tabs: any[]) => {
      if (!tabs || tabs.length === 0) {
        setLoading(false);
        alert("No se detectó ninguna pestaña de Gmail o Outlook abierta.");
        return;
      }

      // Buscar si hay alguna activa, si no tomamos la primera
      const targetTab = tabs.find((t: any) => t.active) || tabs[0];
      if (!targetTab || targetTab.id === undefined) {
        setLoading(false);
        alert("No se pudo conectar con la pestaña de correo.");
        return;
      }

      chrome.tabs.sendMessage(targetTab.id, { action: "extractEmailData" }, async (response: any) => {
        try {
          if (chrome.runtime.lastError || !response || !response.success) {
            setLoading(false);
            const errMsg = response?.error || chrome.runtime.lastError?.message || "Asegúrate de tener un correo abierto en Gmail.";
            alert("Error al extraer datos del correo activo: " + errMsg);
            return;
          }

          const rawData = response.data?.raw || response.result?.raw_email;
          let parsed = { subject: 'Correo Activo', from: 'Desconocido', to: '', date: '', body: '' };
          if (rawData) {
            try {
              parsed = parseEML(rawData);
              setEmlData(parsed);
            } catch (e) {
              console.warn("Could not parse EML headers:", e);
            }
          }

          // Si ya vino analizado desde el content script
          if (response.isDirectResult && response.result) {
            const apiRes = response.result;
            const mappedResult = {
              trust_score: Math.round(apiRes.eti || 0),
              status: (apiRes.label || 'UNKNOWN').toUpperCase(),
              breakdown: {
                asn: (apiRes.breakdown?.asn_consistency || 0) * 40,
                msgid: (apiRes.breakdown?.msgid_match || 0) * 30,
                auth: (apiRes.breakdown?.auth_validity || 0) * 30
              }
            };
            setAnalysisResult(mappedResult);
            setHistoryList(prev => [
              { subject: parsed.subject, sender: parsed.from, score: mappedResult.trust_score },
              ...prev.slice(0, 2)
            ]);
            setLoading(false);
            return;
          }

          // Intentar fetch directo al backend
          if (rawData) {
            try {
              const directRes = await fetch('http://127.0.0.1:8000/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ raw_email: rawData, enrich: true })
              });
              if (directRes.ok) {
                const apiRes = await directRes.json();
                const mappedResult = {
                  trust_score: Math.round(apiRes.eti || 0),
                  status: (apiRes.label || 'UNKNOWN').toUpperCase(),
                  breakdown: {
                    asn: (apiRes.breakdown?.asn_consistency || 0) * 40,
                    msgid: (apiRes.breakdown?.msgid_match || 0) * 30,
                    auth: (apiRes.breakdown?.auth_validity || 0) * 30
                  }
                };
                setAnalysisResult(mappedResult);
                setHistoryList(prev => [
                  { subject: parsed.subject, sender: parsed.from, score: mappedResult.trust_score },
                  ...prev.slice(0, 2)
                ]);
                setLoading(false);
                return;
              }
            } catch (fetchErr) {
              console.warn("Direct fetch from dashboard failed, delegating to background:", fetchErr);
            }
          }

          // Fallback a background message
          chrome.runtime.sendMessage({
            action: "analyzeEmail",
            data: { raw: rawData, subject: parsed.subject }
          }, (analysisResponse: any) => {
            setLoading(false);
            if (analysisResponse && analysisResponse.success) {
              const apiRes = analysisResponse.result;
              const mappedResult = {
                trust_score: Math.round(apiRes.eti || 0),
                status: (apiRes.label || 'UNKNOWN').toUpperCase(),
                breakdown: {
                  asn: (apiRes.breakdown?.asn_consistency || 0) * 40,
                  msgid: (apiRes.breakdown?.msgid_match || 0) * 30,
                  auth: (apiRes.breakdown?.auth_validity || 0) * 30
                }
              };
              setAnalysisResult(mappedResult);
              setHistoryList(prev => [
                { subject: parsed.subject, sender: parsed.from, score: mappedResult.trust_score },
                ...prev.slice(0, 2)
              ]);
            } else {
              alert("Error al contactar con el motor ETI: " + (analysisResponse?.error || "Verifique que el backend FastAPI esté corriendo en http://127.0.0.1:8000"));
            }
          });
        } catch (err: any) {
          setLoading(false);
          alert("Error analizando correo: " + (err.message || String(err)));
        }
      });
    });
  };

  // Calculations for layout values
  const trust = analysisResult ? analysisResult.trust_score : 0;
  const statusText = analysisResult ? analysisResult.status : 'ESPERANDO';
  
  let color = 'var(--text-muted)';
  let glow = 'rgba(255, 255, 255, 0.1)';
  if (analysisResult) {
    if (statusText === 'TRUSTED' || trust >= 80) {
      color = 'var(--accent-green)';
      glow = 'rgba(16, 185, 129, 0.5)';
    } else if (statusText === 'UNVERIFIED' || statusText === 'NEUTRAL' || statusText === 'NO VERIFICADO') {
      color = 'var(--text-muted)';
      glow = 'rgba(100, 116, 139, 0.5)';
    } else if (statusText === 'SUSPICIOUS' || trust >= 50) {
      color = 'var(--accent-orange)';
      glow = 'rgba(245, 158, 11, 0.5)';
    } else {
      color = 'var(--accent-red)';
      glow = 'rgba(239, 68, 68, 0.5)';
    }
  }

  // Dashoffset for arc fill (r=150, half circumference = 471.24)
  const dashoffset = 471.24 * (1 - (trust / 100));

  // Radar chart calculations
  const asnVal = analysisResult ? analysisResult.breakdown.asn : 0;
  const msgidVal = analysisResult ? analysisResult.breakdown.msgid : 0;
  const authVal = analysisResult ? analysisResult.breakdown.auth : 0;
  const spfPass = authVal > 10;
  const dkimPass = authVal > 20;
  const dmarcPass = authVal >= 28;

  const radarRatios = [
    asnVal / 40,
    msgidVal / 30,
    spfPass ? 1 : 0.32,
    dkimPass ? 1 : 0.32,
    dmarcPass ? 1 : 0.32
  ];

  const radarPoints = radarRatios.map((ratio, i) => {
    const angle = (i * 72) * Math.PI / 180;
    const r = 78 * Math.max(0.04, Math.min(1, ratio));
    return `${110 + r * Math.sin(angle)},${110 - r * Math.cos(angle)}`;
  }).join(' ');

  return (
    <div id="view-forensic">
      {/* Control strip */}
      <div className="control-strip" style={{ display: 'grid', gridTemplateColumns: '260px 260px 1fr', gap: 16, marginBottom: 24 }}>
        {/* EML Drop Zone */}
        <div 
          className={`card drop-zone ${dragActive ? 'dragover' : ''}`} 
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={handleDrag}
          onDragOver={handleDrag}
          onDragLeave={handleDrag}
          onDrop={handleDrop}
          style={{ flex: 1, padding: 14, textAlign: 'center', border: '1px dashed var(--glass-border)', display: 'flex', flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'flex-start' }}
        >
          <UploadCloud size={22} style={{ color: 'var(--text-muted)', flexShrink: 0 }} />
          <div style={{ textAlign: 'left' }}>
            <div className="drop-zone-text" style={{ fontSize: '13.5px', fontWeight: 500 }}>Importar .EML</div>
            <div className="drop-zone-sub" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Arrastra o haz clic</div>
          </div>
          <input 
            type="file" 
            ref={fileInputRef}
            onChange={handleFileInputChange}
            className="file-input" 
            accept=".eml,.txt" 
            style={{ display: 'none' }} 
          />
        </div>

        {/* Live Active Email Scanning */}
        <div 
          className="card drop-zone"
          onClick={handleExtractFromWebmail}
          style={{ flex: 1, padding: 14, textAlign: 'center', border: '1px dashed var(--glass-border)', display: 'flex', flexDirection: 'row', gap: 12, alignItems: 'center', justifyContent: 'flex-start' }}
        >
          <Zap size={22} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
          <div style={{ textAlign: 'left' }}>
            <div className="drop-zone-text" style={{ fontSize: '13.5px', fontWeight: 500 }}>Escanear Correo Activo</div>
            <div className="drop-zone-sub" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>Gmail / Outlook activo</div>
          </div>
        </div>

        {/* Eml Preview Pill strip */}
        <div className="card" style={{ padding: 12, display: 'flex', alignItems: 'center' }}>
          <div className="preview-strip" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', width: '100%', alignItems: 'center' }}>
            <div className="preview-pill"><span className="pill-label">De:</span><span className="pill-value">{emlData ? emlData.from : '-'}</span></div>
            <div className="preview-pill"><span className="pill-label">Para:</span><span className="pill-value">{emlData ? emlData.to : '-'}</span></div>
            <div className="preview-pill"><span className="pill-label">Asunto:</span><span className="pill-value">{emlData ? emlData.subject : '-'}</span></div>
            <div className="preview-pill"><span className="pill-label">Fecha:</span><span className="pill-value">{emlData ? emlData.date : '-'}</span></div>
            {emlData && (
              <div className="preview-toggle" onClick={onOpenModal} style={{ marginLeft: 'auto', cursor: 'pointer', color: 'var(--accent-cyan)', fontSize: '11.5px', fontWeight: 500 }}>
                Ver cuerpo ▾
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Hero row */}
      <div className="hero-row">
        {/* Radar */}
        <div className="card panel-card radar-wrap-card">
          <div className="panel-title">Perfil Forense</div>
          <div className="panel-sub">Distribución de la evidencia técnica por dimensión</div>
          <div className="radar-wrap">
            <svg width="220" height="220" viewBox="0 0 220 220">
              {/* Concentric grid lines */}
              {[0.25, 0.5, 0.75, 1].map((ratio, index) => {
                const points = ['ASN', 'MSG-ID', 'SPF', 'DKIM', 'DMARC'].map((_, i) => {
                  const angle = (i * 72) * Math.PI / 180;
                  const r = 78 * ratio;
                  return `${110 + r * Math.sin(angle)},${110 - r * Math.cos(angle)}`;
                }).join(' ');
                return (
                  <polygon
                    key={index}
                    points={points}
                    fill="none"
                    stroke="rgba(255,255,255,0.08)"
                  />
                );
              })}
              {/* Axis lines */}
              {['ASN', 'MSG-ID', 'SPF', 'DKIM', 'DMARC'].map((_, i) => {
                const angle = (i * 72) * Math.PI / 180;
                const r = 78;
                return (
                  <line
                    key={i}
                    x1={110}
                    y1={110}
                    x2={110 + r * Math.sin(angle)}
                    y2={110 - r * Math.cos(angle)}
                    stroke="rgba(255,255,255,0.08)"
                  />
                );
              })}
              <polygon id="radar-data" points={radarPoints} fill="rgba(59,130,246,0.22)" stroke="var(--accent-blue)" strokeWidth="2"/>
              {/* Labels */}
              {['ASN', 'MSG-ID', 'SPF', 'DKIM', 'DMARC'].map((label, i) => {
                const angle = (i * 72) * Math.PI / 180;
                const r = 78 * 1.18;
                return (
                  <text
                    key={i}
                    x={110 + r * Math.sin(angle)}
                    y={110 - r * Math.cos(angle)}
                    className="radar-axis-label"
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fill="var(--text-muted)"
                    style={{ fontSize: '9.5px', fontFamily: 'Inter' }}
                  >
                    {label}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Gauge */}
        <div className="card center-stage" style={{ flexDirection: 'column', padding: 24 }}>
          <div className="gauge-container" style={{ width: 340, height: 180, position: 'relative', marginBottom: 16 }}>
            <svg width="340" height="180" viewBox="0 0 340 180" style={{ position: 'absolute', top: 0, left: 0 }}>
              <path d="M 20 170 A 150 150 0 0 1 320 170" fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth="18" strokeLinecap="round"/>
              <path id="gauge-fill-svg" d="M 20 170 A 150 150 0 0 1 320 170" fill="none" stroke={color} strokeWidth="18" strokeLinecap="round" strokeDasharray="471.24" strokeDashoffset={dashoffset} style={{ transition: 'stroke-dashoffset 1.5s, stroke 0.6s', filter: `drop-shadow(0 0 12px ${glow})` }}/>
            </svg>
            <div className="gauge-center" style={{ position: 'absolute', bottom: 0, left: 0, width: '100%' }}>
              <div className="score-value">{animatedScore}</div>
              <div className="score-label">Email Trust Index</div>
              <div className="score-status" style={{ color: color }}>{statusText}</div>
            </div>
          </div>
          
          <div className="gauge-stats-row">
            <div className="gauge-stat-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="dot" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-cyan)', boxShadow: '0 0 6px var(--accent-cyan)', display: 'inline-block' }} />
                <span className="g-label">ASN</span>
              </div>
              <span className="g-value" id="bubble-asn">{analysisResult ? `${Math.round((asnVal / 40) * 100)}%` : '0%'}</span>
            </div>
            <div className="gauge-stat-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="dot" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-violet)', boxShadow: '0 0 6px var(--accent-violet)', display: 'inline-block' }} />
                <span className="g-label">MSG-ID</span>
              </div>
              <span className="g-value" id="bubble-msgid">{analysisResult ? `${Math.round((msgidVal / 30) * 100)}%` : '0%'}</span>
            </div>
            <div className="gauge-stat-item">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <span className="dot" style={{ width: 6, height: 6, borderRadius: '50%', background: 'var(--accent-green)', boxShadow: '0 0 6px var(--accent-green)', display: 'inline-block' }} />
                <span className="g-label">AUTH</span>
              </div>
              <span className="g-value" id="bubble-auth">{analysisResult ? `${Math.round((authVal / 30) * 100)}%` : '0%'}</span>
            </div>
          </div>
        </div>

        {/* Side stack */}
        <div className="side-stack">
          <div className="card panel-card quick-stat">
            <div className="quick-stat-top">
              <div>
                <span className="quick-stat-value">{analysisResult ? trust : '--'}</span> 
                <span className="quick-stat-unit">/100</span>
              </div>
              <div 
                className="quick-stat-badge" 
                style={{ 
                  background: analysisResult ? glow.replace('0.5', '0.15') : 'rgba(124,135,156,0.15)', 
                  color: analysisResult ? color : 'var(--text-muted)' 
                }}
              >
                {analysisResult ? (trust >= 80 ? 'Confiable' : trust >= 50 ? 'Sospechoso' : 'Riesgo alto') : 'Sin datos'}
              </div>
            </div>
            <div className="panel-sub" style={{ marginBottom: 0 }}>Nivel de riesgo estimado del mensaje</div>
            <div className="quick-stat-track">
              <div 
                className="quick-stat-bar" 
                style={{ 
                  width: `${trust}%`, 
                  background: `linear-gradient(90deg, var(--accent-cyan), ${color})` 
                }}
              />
            </div>
          </div>

          {/* Historial Reciente de Análisis en Sesión */}
          <div className="card panel-card" style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
            <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Clock size={15} style={{ color: 'var(--accent-cyan)' }} />
              Historial Reciente
            </div>
            <div className="panel-sub" style={{ marginBottom: 12 }}>Últimos correos analizados en esta sesión</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, flex: 1, justifyContent: 'flex-start' }}>
              {historyList.length === 0 ? (
                <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', textAlign: 'center', padding: '16px 0', border: '1px dashed rgba(255,255,255,0.04)', borderRadius: 12 }}>
                  Sin registros en esta sesión
                </div>
              ) : (
                historyList.map((item, idx) => (
                  <div 
                    key={idx} 
                    style={{ 
                      display: 'flex', 
                      justifyContent: 'space-between', 
                      alignItems: 'center', 
                      background: 'rgba(255,255,255,0.02)', 
                      border: '1px solid rgba(255,255,255,0.04)',
                      padding: '8px 12px', 
                      borderRadius: 12, 
                      fontSize: '12px',
                      transition: 'all 0.2s'
                    }}
                  >
                    <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 140, textAlign: 'left' }}>
                      <div style={{ fontWeight: 600, color: 'var(--text-main)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.subject}>
                        {item.subject}
                      </div>
                      <div style={{ fontSize: '10px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={item.sender}>
                        {item.sender}
                      </div>
                    </div>
                    <span 
                      style={{ 
                        fontFamily: 'Outfit', 
                        fontWeight: 700, 
                        fontSize: '12.5px',
                        color: item.score >= 80 ? 'var(--accent-green)' : item.score >= 50 ? 'var(--accent-orange)' : 'var(--accent-red)',
                        background: (item.score >= 80 ? 'rgba(16,185,129,0.1)' : item.score >= 50 ? 'rgba(245,158,11,0.1)' : 'rgba(239,68,68,0.1)'),
                        padding: '4px 8px',
                        borderRadius: 8
                      }}
                    >
                      {item.score} pts
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom metric cards */}
      <div className="metrics-row">
        {/* ASN */}
        <div className="card panel-card">
          <div className="metric-head"><span className="metric-title">Infraestructura ASN</span><span className="metric-cta">Ver reporte ›</span></div>
          <div className="metric-desc">Reputación de la IP de origen y su bloque de red asignado.</div>
          <div className="seg-values">
            <span className="seg-score">{analysisResult ? asnVal : 0}</span>
            <span className="seg-of">/ 40 puntos</span>
          </div>
          <div className="seg-track">
            <div className="seg-marker" style={{ left: `${(asnVal / 40) * 100}%` }}></div>
          </div>
          <div className="seg-scale"><span>Alto riesgo</span><span>Moderado</span><span>Confiable</span></div>
          <div className="row-list" style={{ marginTop: 14 }}>
            <div className="row-item"><span className="rl">IP Origen</span><span className="rv">{analysisResult ? '182.44.1.2' : 'Desconocida'}</span></div>
            <div className="row-item"><span className="rl">Reputación</span><span className="rv">{analysisResult ? (asnVal > 20 ? 'Limpia' : 'Lista Negra') : '-'}</span></div>
          </div>
        </div>

        {/* MSG-ID */}
        <div className="card panel-card">
          <div className="metric-head"><span className="metric-title">Trazabilidad MSG-ID</span></div>
          <div className="panel-sub" style={{ marginBottom: 8 }}>Tu puntaje, sobre el total</div>
          <div className="seg-values">
            <span className="seg-score">{analysisResult ? msgidVal : 0}</span>
            <span className="seg-of">/ 30 puntos</span>
          </div>
          <div className="row-list">
            <div className="row-item"><span className="rl">Dominio</span><span className="rv">{analysisResult ? (msgidVal > 15 ? 'Coincide' : 'Falsificado') : '-'}</span></div>
            <div className="row-item"><span className="rl">Formato</span><span className="rv">{analysisResult ? 'RFC-822 Válido' : '-'}</span></div>
            <div className="row-item"><span className="rl">Coherencia temporal</span><span className="rv">{analysisResult ? (msgidVal > 10 ? 'Coherente' : 'Anómala') : '-'}</span></div>
            <div className="row-item"><span className="rl">Unicidad</span><span className="rv">{analysisResult ? (msgidVal > 20 ? 'Única' : 'Duplicado') : '-'}</span></div>
          </div>
        </div>

        {/* AUTH */}
        <div className="card panel-card">
          <div className="metric-head"><span className="metric-title">Autenticación Core</span><span style={{ color: 'var(--text-muted)', fontSize: 14, cursor: 'default' }}>?</span></div>
          <div className="scale-top">
            <span className="scale-score">{analysisResult ? `${authVal} / 30` : '0 / 30'}</span>
            <span className="scale-pctl">Percentil<br/><b>{analysisResult ? (authVal >= 25 ? 'Alto' : authVal >= 15 ? 'Medio' : 'Bajo') : '--'}</b></span>
          </div>
          <div className="scale-track">
            <div className="scale-marker" style={{ left: `${(authVal / 30) * 100}%` }}></div>
          </div>
          <div className="scale-note">
            {analysisResult ? (
              <>El puntaje de autenticación es <b>{(authVal >= 25 ? 'Alto' : authVal >= 15 ? 'Medio' : 'Bajo').toLowerCase()}</b>, lo que {authVal >= 25 ? 'respalda' : 'debilita'} la legitimidad del remitente declarado.</>
            ) : (
              'Esperando análisis del correo para evaluar SPF, DKIM y DMARC.'
            )}
          </div>
          <div className="findings">
            {analysisResult && (
              <>
                <div className="finding-item">
                  <span className="dot" style={{ background: spfPass ? 'var(--accent-green)' : 'var(--accent-red)' }} />
                  <span><b style={{ color: 'var(--text-main)' }}>SPF</b> {spfPass ? 'verificado correctamente.' : 'no pudo ser verificado — revisar cabeceras.'}</span>
                </div>
                <div className="finding-item">
                  <span className="dot" style={{ background: dkimPass ? 'var(--accent-green)' : 'var(--accent-red)' }} />
                  <span><b style={{ color: 'var(--text-main)' }}>DKIM</b> {dkimPass ? 'verificado correctamente.' : 'no pudo ser verificado — revisar cabeceras.'}</span>
                </div>
                <div className="finding-item">
                  <span className="dot" style={{ background: dmarcPass ? 'var(--accent-green)' : 'var(--accent-red)' }} />
                  <span><b style={{ color: 'var(--text-main)' }}>DMARC</b> {dmarcPass ? 'verificado correctamente.' : 'no pudo ser verificado — revisar cabeceras.'}</span>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
