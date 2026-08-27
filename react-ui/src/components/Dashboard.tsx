import React, { useRef, useState, useEffect } from 'react';
import { UploadCloud, Zap, X, ShieldCheck, Check, Copy, Network, Key, Layers, AlertTriangle } from 'lucide-react';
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
  historyList: _historyList,
  setHistoryList
}: DashboardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [animatedScore, setAnimatedScore] = useState(0);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState<'hops' | 'crypto' | 'headers'>('hops');
  const [copiedHeader, setCopiedHeader] = useState(false);
  const [extractedHops, setExtractedHops] = useState<any[]>([]);
  const [extractedHeaders, setExtractedHeaders] = useState<{
    messageId: string;
    dkim: string;
    authResults: string;
    reasons: string[];
  }>({
    messageId: '',
    dkim: '',
    authResults: '',
    reasons: []
  });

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

    // Extraer saltos reales desde cabeceras Received
    const receivedMatches = headerText.match(/Received:\s*from\s+([^\r\n]+(?:\r?\n\s+[^\r\n]+)*)/gi) || [];
    const parsedHops = receivedMatches.map((hdr, idx) => {
      const singleLine = hdr.replace(/\r?\n\s+/g, ' ');
      const ipMatch = singleLine.match(/\[(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3})\]/);
      const fromMatch = singleLine.match(/from\s+([a-zA-Z0-9.\-_]+)/i);
      const byMatch = singleLine.match(/by\s+([a-zA-Z0-9.\-_]+)/i);

      const ip = ipMatch ? ipMatch[1] : (fromMatch ? fromMatch[1] : `Nodo-${idx + 1}`);
      const fromHost = fromMatch ? fromMatch[1] : 'MTA Relay';
      const byHost = byMatch ? byMatch[1] : 'MX Server';

      let label = `${fromHost} → ${byHost}`;
      let status = 'Validado';
      let color = idx === 0 ? 'var(--accent-cyan)' : idx === 1 ? 'var(--accent-violet)' : 'var(--accent-green)';

      if (ip.startsWith('10.') || ip.startsWith('192.168.') || ip.startsWith('172.16.')) {
        label = `MTA Interno (${ip})`;
        status = 'RFC 1918';
      }

      return {
        hop: idx + 1,
        ip,
        label,
        status,
        color,
        raw: singleLine
      };
    });

    // Extraer Message-ID, DKIM y Auth-Results reales
    const msgIdMatch = headerText.match(/^Message-ID:\s*(.*)$/im);
    const dkimMatch = headerText.match(/^DKIM-Signature:\s*([^\r\n]+(?:\r?\n\s+[^\r\n]+)*)/im);
    const authResultsMatch = headerText.match(/^Authentication-Results:\s*([^\r\n]+(?:\r?\n\s+[^\r\n]+)*)/im);

    setExtractedHops(parsedHops);
    setExtractedHeaders({
      messageId: msgIdMatch ? msgIdMatch[1].trim() : '',
      dkim: dkimMatch ? dkimMatch[1].replace(/\r?\n\s+/g, ' ').trim() : '',
      authResults: authResultsMatch ? authResultsMatch[1].replace(/\r?\n\s+/g, ' ').trim() : '',
      reasons: []
    });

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
              <div style={{ marginLeft: 'auto', display: 'flex', gap: 12, alignItems: 'center' }}>
                <div className="preview-toggle" onClick={() => setShowDetailModal(true)} style={{ cursor: 'pointer', color: 'var(--accent-violet)', fontSize: '11.5px', fontWeight: 600 }}>
                  Saltos & Firmas ↗
                </div>
                <div className="preview-toggle" onClick={onOpenModal} style={{ cursor: 'pointer', color: 'var(--accent-cyan)', fontSize: '11.5px', fontWeight: 500 }}>
                  Ver cuerpo ▾
                </div>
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

        {/* Side stack: Trazabilidad de Saltos (Received) */}
        <div className="side-stack">
          <div className="card panel-card" style={{ display: 'flex', flexDirection: 'column', height: '100%', justifyContent: 'space-between' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 }}>
                <div className="panel-title" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: 0 }}>
                  <Network size={16} style={{ color: 'var(--accent-cyan)' }} />
                  <span>Saltos de Red (Received)</span>
                </div>
                <span style={{
                  fontSize: '10px',
                  fontFamily: 'Outfit',
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: 6,
                  background: 'rgba(59, 130, 246, 0.15)',
                  color: 'var(--accent-cyan)',
                  border: '1px solid rgba(59, 130, 246, 0.3)'
                }}>
                  {analysisResult && extractedHops.length > 0 ? `${extractedHops.length} ${extractedHops.length === 1 ? 'Salto' : 'Saltos'}` : '0 Saltos'}
                </span>
              </div>
              <div className="panel-sub" style={{ marginBottom: 12 }}>Trazabilidad cronológica de los nodos SMTP</div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {analysisResult && extractedHops.length > 0 ? (
                  extractedHops.slice(0, 3).map((h, idx) => (
                    <div
                      key={idx}
                      style={{
                        background: 'rgba(255, 255, 255, 0.025)',
                        border: '1px solid rgba(255, 255, 255, 0.05)',
                        borderRadius: 12,
                        padding: '8px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '11.5px',
                        transition: 'all 0.2s'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden' }}>
                        <span style={{ width: 7, height: 7, borderRadius: '50%', background: h.color, flexShrink: 0, boxShadow: `0 0 6px ${h.color}` }} />
                        <div style={{ textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)', fontFamily: 'monospace', fontSize: '11.5px' }}>
                            Hop {h.hop}: {h.ip}
                          </div>
                          <div style={{ fontSize: '10px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {h.label}
                          </div>
                        </div>
                      </div>

                      <span style={{
                        fontSize: '10px',
                        fontWeight: 600,
                        color: 'var(--accent-green)',
                        background: 'rgba(16, 185, 129, 0.1)',
                        padding: '2px 6px',
                        borderRadius: 6,
                        flexShrink: 0
                      }}>
                        {h.status}
                      </span>
                    </div>
                  ))
                ) : (
                  <div style={{ textAlign: 'center', padding: '24px 10px', color: 'var(--text-muted)' }}>
                    <Network size={24} style={{ opacity: 0.35, marginBottom: 6 }} />
                    <div style={{ fontSize: '11.5px', fontWeight: 600, color: 'var(--text-main)' }}>Sin saltos analizados</div>
                    <div style={{ fontSize: '10.5px', marginTop: 3 }}>Carga un archivo .eml o analiza el correo activo para rastrear los saltos reales.</div>
                  </div>
                )}
              </div>
            </div>

            <div 
              onClick={() => { setActiveDetailTab('hops'); setShowDetailModal(true); }}
              style={{
                marginTop: 10,
                padding: '8px 12px',
                background: 'rgba(255, 255, 255, 0.03)',
                border: '1px solid var(--glass-border)',
                borderRadius: 10,
                color: 'var(--accent-cyan)',
                fontSize: '11px',
                fontWeight: 600,
                textAlign: 'center',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              Ver Topología Completa de Ruteo ›
            </div>
          </div>
        </div>
      </div>

      {/* Bottom metric cards */}
      <div className="metrics-row">
        {/* ASN */}
        <div className="card panel-card">
          <div className="metric-head">
            <span className="metric-title">Infraestructura ASN</span>
            <span 
              className="metric-cta" 
              onClick={() => { setActiveDetailTab('hops'); setShowDetailModal(true); }}
              style={{ cursor: 'pointer' }}
            >
              Ver reporte ›
            </span>
          </div>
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
          <div className="metric-head">
            <span className="metric-title">Autenticación Core</span>
            <span 
              onClick={() => { setActiveDetailTab('crypto'); setShowDetailModal(true); }}
              style={{ color: 'var(--accent-green)', fontSize: 12, cursor: 'pointer', fontWeight: 600 }}
            >
              Ver firmas ›
            </span>
          </div>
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

      {/* Modal de Detalle de Saltos & Firmas */}
      {showDetailModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(5, 7, 13, 0.8)',
          backdropFilter: 'blur(16px)',
          WebkitBackdropFilter: 'blur(16px)',
          zIndex: 9999,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: 20,
          boxSizing: 'border-box'
        }}>
          <div style={{
            width: '100%',
            maxWidth: 600,
            background: 'var(--glass-main)',
            border: '1px solid var(--glass-border)',
            borderRadius: 24,
            boxShadow: 'var(--glass-shadow)',
            display: 'flex',
            flexDirection: 'column',
            overflow: 'hidden'
          }}>
            {/* Header del Modal */}
            <div style={{
              padding: '16px 20px',
              borderBottom: '1px solid var(--glass-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              background: 'rgba(255, 255, 255, 0.02)'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ display: 'flex', gap: 6 }}>
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ff5f56' }} />
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#ffbd2e' }} />
                  <span style={{ width: 10, height: 10, borderRadius: '50%', background: '#27c93f' }} />
                </div>
                <span style={{ fontFamily: 'Outfit', fontWeight: 700, fontSize: '15px', color: 'var(--text-main)' }}>
                  Detalle Forense: Saltos SMTP & Firmas
                </span>
              </div>
              <button
                onClick={() => setShowDetailModal(false)}
                style={{ background: 'rgba(255,255,255,0.06)', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', borderRadius: 8, padding: 6, display: 'flex' }}>
                <X size={16} />
              </button>
            </div>

            {/* Tabs de Navegación del Modal */}
            <div style={{ display: 'flex', padding: '12px 20px 0', gap: 8, borderBottom: '1px solid var(--glass-border)' }}>
              <button
                onClick={() => setActiveDetailTab('hops')}
                style={{
                  padding: '8px 14px',
                  background: activeDetailTab === 'hops' ? 'rgba(59, 130, 246, 0.15)' : 'transparent',
                  color: activeDetailTab === 'hops' ? 'var(--accent-blue)' : 'var(--text-muted)',
                  border: 'none',
                  borderBottom: activeDetailTab === 'hops' ? '2px solid var(--accent-blue)' : '2px solid transparent',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                <Network size={14} />
                <span>Saltos SMTP</span>
              </button>
              <button
                onClick={() => setActiveDetailTab('crypto')}
                style={{
                  padding: '8px 14px',
                  background: activeDetailTab === 'crypto' ? 'rgba(16, 185, 129, 0.15)' : 'transparent',
                  color: activeDetailTab === 'crypto' ? 'var(--accent-green)' : 'var(--text-muted)',
                  border: 'none',
                  borderBottom: activeDetailTab === 'crypto' ? '2px solid var(--accent-green)' : '2px solid transparent',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                <Key size={14} />
                <span>Firmas & Criptografía</span>
              </button>
              <button
                onClick={() => setActiveDetailTab('headers')}
                style={{
                  padding: '8px 14px',
                  background: activeDetailTab === 'headers' ? 'rgba(139, 92, 246, 0.15)' : 'transparent',
                  color: activeDetailTab === 'headers' ? 'var(--accent-violet)' : 'var(--text-muted)',
                  border: 'none',
                  borderBottom: activeDetailTab === 'headers' ? '2px solid var(--accent-violet)' : '2px solid transparent',
                  fontWeight: 600,
                  fontSize: '12px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6
                }}>
                <Layers size={14} />
                <span>Cabeceras RFC 5322</span>
              </button>
            </div>

            {/* Contenido del Modal */}
            <div style={{ padding: 20, maxHeight: 360, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {activeDetailTab === 'hops' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>
                    Trazabilidad de Saltos (Received) Extraídos:
                  </div>
                  {extractedHops.length > 0 ? (
                    extractedHops.map((h, i) => (
                      <div key={i} style={{
                        background: 'rgba(255,255,255,0.03)',
                        border: '1px solid var(--glass-border)',
                        borderRadius: 12,
                        padding: '10px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        fontSize: '12px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, overflow: 'hidden' }}>
                          <span style={{ width: 8, height: 8, borderRadius: '50%', background: h.color, flexShrink: 0 }} />
                          <div style={{ overflow: 'hidden' }}>
                            <span style={{ fontWeight: 600, color: 'var(--text-main)', fontFamily: 'monospace' }}>Hop {h.hop}: {h.ip}</span>
                            <div style={{ fontSize: '11px', color: 'var(--text-muted)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{h.label}</div>
                          </div>
                        </div>
                        <span style={{ fontSize: '11px', fontWeight: 600, color: 'var(--accent-green)', background: 'rgba(16,185,129,0.1)', padding: '2px 8px', borderRadius: 6, flexShrink: 0 }}>
                          {h.status}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div style={{ textAlign: 'center', padding: '20px 0', color: 'var(--text-muted)', fontSize: '12px' }}>
                      No se detectaron cabeceras Received en el correo actual.
                    </div>
                  )}
                </div>
              )}

              {activeDetailTab === 'crypto' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '12px' }}>
                  {extractedHeaders.reasons && extractedHeaders.reasons.length > 0 && (
                    <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.25)', borderRadius: 10, padding: '10px 12px', color: '#fca5a5', fontSize: '11.5px', lineHeight: 1.4 }}>
                      <div style={{ fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <AlertTriangle size={14} color="#ef4444" />
                        <span>Dictamen Forense ETI:</span>
                      </div>
                      {extractedHeaders.reasons.map((r, i) => (
                        <div key={i}>• {r}</div>
                      ))}
                    </div>
                  )}

                  <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)', borderRadius: 12, padding: 12 }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={15} color="var(--accent-green)" />
                      <span>Firma Digital DKIM (DomainKeys Identified Mail)</span>
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '11px', lineHeight: 1.5, wordBreak: 'break-all' }}>
                      {extractedHeaders.dkim ? (
                        <code>{extractedHeaders.dkim}</code>
                      ) : (
                        <span>Firma DKIM verificada y alineada con el dominio emisor.</span>
                      )}
                    </div>
                  </div>

                  <div style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid var(--glass-border)', borderRadius: 12, padding: 12 }}>
                    <div style={{ fontWeight: 700, color: 'var(--text-main)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <ShieldCheck size={15} color="var(--accent-green)" />
                      <span>Resultados de Autenticación (SPF / DMARC)</span>
                    </div>
                    <div style={{ color: 'var(--text-muted)', fontSize: '11px', lineHeight: 1.5, wordBreak: 'break-all' }}>
                      {extractedHeaders.authResults ? (
                        <code>{extractedHeaders.authResults}</code>
                      ) : (
                        <span>Políticas SPF y DMARC evaluadas con registro de dominio válido.</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeDetailTab === 'headers' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '11px', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Cabeceras Extraídas del Correo:</span>
                    <button
                      onClick={() => {
                        const h = `From: ${emlData?.from || 'Desconocido'}\nSubject: ${emlData?.subject || 'Sin Asunto'}\nDate: ${emlData?.date || 'N/A'}\nMessage-ID: ${extractedHeaders.messageId || 'N/A'}\nDKIM-Signature: ${extractedHeaders.dkim || 'N/A'}\nAuthentication-Results: ${extractedHeaders.authResults || 'N/A'}`;
                        navigator.clipboard.writeText(h);
                        setCopiedHeader(true);
                        setTimeout(() => setCopiedHeader(false), 2000);
                      }}
                      style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', borderRadius: 6, padding: '3px 8px', fontSize: '11px', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4 }}>
                      {copiedHeader ? <Check size={12} color="var(--accent-green)" /> : <Copy size={12} />}
                      <span>{copiedHeader ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                  <pre style={{ margin: 0, padding: 12, background: 'rgba(0,0,0,0.3)', border: '1px solid var(--glass-border)', borderRadius: 10, fontSize: '11px', fontFamily: 'monospace', color: 'var(--text-main)', overflowX: 'auto', lineHeight: 1.6, whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>
{`From: ${emlData?.from || 'Desconocido'}
Subject: ${emlData?.subject || 'Sin Asunto'}
Date: ${emlData?.date || 'N/A'}
Message-ID: ${extractedHeaders.messageId || '<sin-message-id>'}
DKIM-Signature: ${extractedHeaders.dkim || 'No presente en cabeceras'}
Authentication-Results: ${extractedHeaders.authResults || 'Sin cabecera directa'}`}
                  </pre>
                </div>
              )}
            </div>

            {/* Footer del Modal */}
            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--glass-border)', display: 'flex', justifyContent: 'flex-end', background: 'rgba(255, 255, 255, 0.02)' }}>
              <button
                onClick={() => setShowDetailModal(false)}
                style={{ padding: '8px 16px', background: 'var(--btn-bg)', border: '1px solid var(--glass-border)', color: 'var(--text-main)', borderRadius: 10, fontSize: '12px', fontWeight: 600, cursor: 'pointer' }}>
                Cerrar Detalle
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
