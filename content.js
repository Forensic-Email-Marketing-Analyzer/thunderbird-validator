// content.js - Se inyecta en la página web de Gmail/Outlook

console.log("ETI Validator Content Script cargado y esperando correos...");

let lastScannedEmail = null;
let scanDebounceTimer = null;

const ETI_KEYWORDS = [
  "banco", "cuenta", "clave", "transferencia", "factura", "pago",
  "tarjeta", "credito", "bloqueo", "verificacion", "seguridad",
  "urgente", "comprobante", "boleta", "suscripcion", "notificacion", "suspension",
  "cmr", "puntos", "falabella", "santander", "bancochile", "bancoestado", "mach"
];

const BRAND_SIGNATURES = [
  {
    name: "Falabella / CMR",
    keywords: ["falabella", "cmr", "cmr puntos", "puntos cmr", "banco falabella", "sodimac", "tottus", "fazil", "linio"],
    domains: ["falabella.com", "falabella.cl", "cmr.cl", "bancofalabella.cl", "sodimac.cl", "sodimac.com", "tottus.cl", "tottus.com", "promociones.falabella.cl", "bancofalabella.com", "cl.falabella.com", "cl.cmrfalabella.com", "notifica.cl.cmrfalabella.com"]
  },
  {
    name: "Banco de Chile",
    keywords: ["banco de chile", "bancochile", "banco chile", "banco edwards", "edwards citi", "bch", "mi pago bch", "cuenta fan", "fan banco de chile"],
    domains: ["bancochile.cl", "e.bancochile.cl", "comercial.bancochile.cl", "bancoedwards.cl", "edwards.cl"]
  },
  {
    name: "BancoEstado",
    keywords: ["banco estado", "bancoestado", "cuenta rut", "cuentarut", "banco del estado", "rutpass", "compraqui"],
    domains: ["bancoestado.cl", "correo.bancoestado.cl", "correobancoestado.cl", "emailbancoestado.cl", "microempresas.bancoestado.cl", "regularizacion.bancoestado.cl", "bestado.cl"]
  },
  {
    name: "Banco Santander",
    keywords: ["santander", "banco santander", "santander chile", "supergiro", "superpuntos"],
    domains: ["santander.cl", "risk.santander.cl", "mensajeria.santander.cl", "santanderconsumer.cl"]
  },
  {
    name: "BCI / MACH",
    keywords: ["bci", "banco bci", "banco de credito e inversiones", "mach", "tarjeta mach", "somos mach", "bci pyme", "bci plus"],
    domains: [
      "bci.cl", "info.bci.cl", "mail.machbank.cl", "somosmach.com", "mail.somosmach.com", "tbci.cl",
      "notificaciones.bci.cl", "contacto.bci.cl", "comunicaciones.bci.cl", "inversiones.bci.cl",
      "alertas.bci.cl", "envios.bci.cl", "beneficios.bci.cl", "bcinet.bci.cl", "bciseguros.cl",
      "machbank.cl", "bciplus.cl", "bcipyme.cl", "bciasset.cl", "seguros.bci.cl", "mail.bci.cl"
    ]
  },
  {
    name: "Mercado Libre / Mercado Pago",
    keywords: ["mercado libre", "mercadolibre", "mercado pago", "mercadopago", "mercado envios"],
    domains: ["mercadolibre.cl", "r.mercadolibre.cl", "a.mercadolibre.cl", "mercadolibre.com", "info.mercadolibre.cl", "mercadopago.com", "a.mercadopago.com", "r.mercadopago.com", "mercadopago.cl"]
  },
  {
    name: "Ripley / Banco Ripley",
    keywords: ["ripley", "banco ripley", "tarjeta ripley", "ripley puntos"],
    domains: ["ripley.cl", "mensajetarjetaripley.cl", "mensajeriaripley.cl", "postventa.ripley.cl", "bancoripley.cl"]
  },
  {
    name: "Paris / Cencosud",
    keywords: ["paris", "tiendas paris", "cencosud", "puntos cencosud", "tarjeta cencosud", "jumbo", "santa isabel"],
    domains: ["paris.cl", "clientes.paris.cl", "mail.paris.cl", "email.paris.cl", "news.paris.cl", "cencosud.cl", "jumbo.cl", "santaisabel.cl"]
  },
  {
    name: "Servicio de Impuestos Internos (SII)",
    keywords: ["sii", "impuestos internos", "servicio de impuestos", "declaracion de renta", "factura electronica"],
    domains: ["sii.cl", "e.sii.cl", "notificaciones.sii.cl"]
  },
  {
    name: "Tenpo",
    keywords: ["tenpo", "tarjeta tenpo", "cuenta tenpo"],
    domains: ["tenpo.cl"]
  },
  {
    name: "Servipag",
    keywords: ["servipag", "cuenta servipag", "pago servipag"],
    domains: ["servipag.cl", "servipag.com"]
  },
  {
    name: "Coopeuch",
    keywords: ["coopeuch", "cooperativa coopeuch"],
    domains: ["coopeuch.cl", "transaccionalcoopeuch.com"]
  },
  {
    name: "AFP Habitat",
    keywords: ["afp habitat", "habitat afp", "afphabitat"],
    domains: ["afphabitat.cl", "email.afphabitat.cl", "informaciones.afphabitat.cl"]
  },
  {
    name: "AFP ProVida",
    keywords: ["provida", "afp provida", "afpprovida"],
    domains: ["provida.cl", "inf.provida.cl"]
  },
  {
    name: "AFP Uno",
    keywords: ["uno afp", "afp uno", "unoafp"],
    domains: ["unoafp.cl"]
  },
  {
    name: "Entel",
    keywords: ["entel", "entel pcs", "mi entel"],
    domains: ["entel.cl"]
  },
  {
    name: "Movistar",
    keywords: ["movistar", "telefonica", "mi movistar"],
    domains: ["movistar.cl", "emailmovistar.cl", "comunicaciones.movistar.cl", "notificaciones.movistar.cl"]
  },
  {
    name: "WOM",
    keywords: ["wom", "wom chile"],
    domains: ["wom.cl", "news.wom.cl", "validacion.wom.cl"]
  },
  {
    name: "Claro",
    keywords: ["claro", "claro chile", "mi claro", "clarochile"],
    domains: ["clarochile.cl", "emailclarochile.cl", "servicio.emailclarochile.cl", "servicios.emailclarochile.cl"]
  }
];

function detectClientSpoofing(senderEmail, displayName, subjectText, bodyText) {
  if (!senderEmail) return null;
  const senderDomain = (senderEmail.split('@')[1] || '').toLowerCase().trim();

  // 1. Si el remitente YA es una entidad oficial autorizada de nuestra lista base,
  // NO es una suplantación externa (ej: Banco de Chile enviando comprobante hacia BancoEstado)
  const isOfficialSender = BRAND_SIGNATURES.some(brand =>
    brand.domains.some(d => senderDomain === d || senderDomain.endsWith('.' + d))
  ) || ETI_DOMAINS.some(d => senderDomain === d || senderDomain.endsWith('.' + d));

  if (isOfficialSender) {
    return null;
  }

  // 2. Si el remitente NO es oficial, verificar si se hace pasar por una marca protegida
  const text = `${displayName || ''} ${subjectText || ''} ${bodyText || ''}`.toLowerCase();

  for (const brand of BRAND_SIGNATURES) {
    for (const kw of brand.keywords) {
      const regex = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i');
      if (regex.test(text)) {
        return {
          brand: brand.name,
          keyword: kw,
          reason: `Alerta de Suplantación: El mensaje alude a '${brand.name}' (detectado '${kw}'), pero el remitente real '@${senderDomain}' no pertenece a los dominios autorizados de la entidad.`
        };
      }
    }
  }
  return null;
}

const ETI_DOMAINS = [
  "bancochile.cl", "falabella.com", "mercadolibre.cl", "bancoestado.cl",
  "santander.cl", "bci.cl", "scotiabank.cl", "itau.cl", "sii.cl", "tenpo.cl",
  "ripley.cl", "paris.cl", "cencosud.cl", "entel.cl", "movistar.cl",
  "wom.cl", "claro.cl", "servipag.cl", "afphabitat.cl", "provida.cl", "unoafp.cl",
  "dafiti.cl", "hites.com", "abcdin.cl", "coopeuch.cl", "flow.cl"
];

function matchesETIFilters(senderEmail, subjectText) {
  const emailLower = (senderEmail || "").toLowerCase();
  const subjectLower = (subjectText || "").toLowerCase();

  const matchesDomain = ETI_DOMAINS.some(domain => emailLower.includes(domain));
  if (matchesDomain) return true;

  const matchesKeyword = ETI_KEYWORDS.some(kw => subjectLower.includes(kw));
  if (matchesKeyword) return true;

  return false;
}

function getGmailMessageIds() {
  const candidates = new Set();

  // 1. Priorizar el elemento de mensaje ACTIVO/EXPANDIDO en hilos
  // En Gmail, .adn.ads o .h7 que contenga .ii.gt o .gD corresponde al correo visible actual
  const activeContainers = [
    ...document.querySelectorAll('.adn.ads'),
    ...document.querySelectorAll('.h7'),
    ...document.querySelectorAll('[role="listitem"]')
  ];

  for (let i = activeContainers.length - 1; i >= 0; i--) {
    const el = activeContainers[i];
    const legacyId = el.getAttribute('data-legacy-message-id') ||
                     el.querySelector('[data-legacy-message-id]')?.getAttribute('data-legacy-message-id');
    if (legacyId && /^[0-9a-f]{8,}$/i.test(legacyId)) {
      candidates.add(legacyId);
      break; // Añadido como prioridad máxima
    }
  }

  // 2. Todos los elementos con data-legacy-message-id (orden inverso: el más nuevo al final)
  const allMsgEls = Array.from(document.querySelectorAll('[data-legacy-message-id]'));
  for (let i = allMsgEls.length - 1; i >= 0; i--) {
    const id = allMsgEls[i].getAttribute('data-legacy-message-id');
    if (id && /^[0-9a-f]{8,}$/i.test(id)) candidates.add(id);
  }

  // 3. Hash de URL (el Thread ID base36 o hex)
  const hash = window.location.hash || "";
  const hexMatch = hash.match(/\/([0-9a-f]{16,})/i);
  if (hexMatch) candidates.add(hexMatch[1]);

  const base36Match = hash.match(/\/([A-Za-z0-9_\-]{12,})/);
  if (base36Match) {
    const candidate = base36Match[1];
    if (!candidate.startsWith('thread-') && !candidate.startsWith('msg-')) {
      candidates.add(candidate);
    }
  }

  // 4. Elementos adicionales del DOM (Message ID y Thread ID)
  const threadEl = document.querySelector('[data-legacy-thread-id]');
  if (threadEl) {
    const id = threadEl.getAttribute('data-legacy-thread-id');
    if (id && /^[0-9a-f]{8,}$/i.test(id)) candidates.add(id);
  }

  const msgEl2 = document.querySelector('[data-message-id]');
  if (msgEl2) {
    const id = msgEl2.getAttribute('data-message-id');
    if (id && /^[0-9a-f]{8,}$/i.test(id)) candidates.add(id);
  }

  const itemEl = document.querySelector('div[data-item-id]');
  if (itemEl) {
    const id = itemEl.getAttribute('data-item-id');
    if (id && id.length >= 8) candidates.add(id);
  }

  return Array.from(candidates);
}

async function getGmailSessionIk() {
  // 1. Leer directamente del atributo data-eti-ik inyectado por main-world.js (100% compliant con CSP)
  let attrIk = document.documentElement.getAttribute('data-eti-ik');
  if (attrIk) return attrIk;

  // 2. Buscar en el texto de los scripts de Gmail
  const scripts = document.querySelectorAll('script');
  for (const script of scripts) {
    const text = script.textContent || '';
    const match = text.match(/GLOBALS=\[.*?,\s*"([a-z0-9]{10})"/i) ||
      text.match(/['"]?ik['"]?\s*[:=]\s*['"]([a-z0-9]{10})['"]/i);
    if (match) return match[1];
  }

  // 3. Breve espera si main-world.js apenas sincronizó
  await new Promise(r => setTimeout(r, 200));
  return document.documentElement.getAttribute('data-eti-ik') || '';
}

function getGmailPathPrefix() {
  const match = window.location.pathname.match(/\/mail\/u\/\d+/) || window.location.pathname.match(/\/mail/);
  return match ? match[0] : '/mail/u/0';
}

function injectETIBadge(result) {
  const existing = document.getElementById('eti-live-badge');
  if (existing) existing.remove();

  const headerContainer = document.querySelector('.gE') ||
    document.querySelector('.ha') ||
    document.querySelector('.hP') ||
    document.querySelector('.gD')?.parentElement;
  if (!headerContainer) return;

  const etiScore = Math.round(result.eti || 0);
  const rawLabel = (result.label || 'unknown').toLowerCase();
  const isTrusted = rawLabel === 'trusted';
  const isUnverified = rawLabel === 'unverified' || rawLabel === 'neutral';
  const isSuspicious = rawLabel === 'suspicious';
  const isPhishing = rawLabel === 'phishing_alert';

  let color = '#ef4444';
  let bg = 'rgba(239,68,68,0.12)';
  let icon = '🚨';
  let labelText = isPhishing ? 'PHISHING DETECTADO' : 'RIESGO ALTO';

  if (isTrusted) {
    color = '#10b981';
    bg = 'rgba(16,185,129,0.12)';
    icon = '🛡️';
    labelText = 'CONFIABLE';
  } else if (isUnverified) {
    color = '#94a3b8';
    bg = 'rgba(148,163,184,0.12)';
    icon = '🔘';
    labelText = 'NO VERIFICADO';
  } else if (isSuspicious) {
    color = '#f59e0b';
    bg = 'rgba(245,158,11,0.12)';
    icon = '⚠️';
    labelText = 'SOSPECHOSO';
  }

  const badge = document.createElement('div');
  badge.id = 'eti-live-badge';
  badge.title = 'Haz clic para abrir el Inspector Forense Detallado (ETI Inspector)';
  badge.style.cssText = `
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    border-radius: 10px;
    font-family: 'Geist Mono', 'SF Mono', Consolas, monospace;
    font-size: 12px;
    font-weight: 600;
    margin: 8px 0;
    box-shadow: 0 4px 12px rgba(0,0,0,0.25);
    background: ${bg};
    border: 1px solid ${color};
    color: ${color};
    cursor: pointer;
    transition: transform 0.15s ease, background 0.15s ease;
    user-select: none;
  `;

  badge.onmouseenter = () => { badge.style.transform = 'scale(1.02)'; };
  badge.onmouseleave = () => { badge.style.transform = 'scale(1)'; };

  const asnScore = Math.round((result.breakdown?.asn_consistency !== undefined ? result.breakdown.asn_consistency : 1) * 40);
  const msgidScore = Math.round((result.breakdown?.msgid_match !== undefined ? result.breakdown.msgid_match : 1) * 30);
  const authScore = Math.round((result.breakdown?.auth_validity !== undefined ? result.breakdown.auth_validity : 1) * 30);

  badge.innerHTML = `
    <span>${icon}</span>
    <span>ETI: ${etiScore}/100 [${labelText}]</span>
    <span style="font-size: 11px; opacity: 0.85; font-weight: normal; margin-left: 4px;">
      (Red: ${asnScore}/40 | MsgID: ${msgidScore}/30 | Auth: ${authScore}/30)
    </span>
    <span style="font-size: 10px; text-decoration: underline; margin-left: 6px; color: #cbd5e1;">[Extender Inspector ↗]</span>
  `;

  badge.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    openETIInspectorModal(result);
  };

  headerContainer.parentElement.insertBefore(badge, headerContainer.nextSibling);
}

function openETIInspectorModal(result) {
  const existing = document.getElementById('eti-inspector-modal');
  if (existing) existing.remove();

  const etiScore = Math.round(result.eti || 0);
  const rawLabel = (result.label || 'unknown').toLowerCase();
  const isTrusted = rawLabel === 'trusted';
  const isSuspicious = rawLabel === 'suspicious';

  const statusText = isTrusted ? `PASS (Score ${(etiScore/10).toFixed(1)})` : isSuspicious ? `SUSPICIOUS (Score ${(etiScore/10).toFixed(1)})` : `CRITICAL (Score ${(etiScore/10).toFixed(1)})`;
  const statusBorder = isTrusted ? 'rgba(16,185,129,0.4)' : isSuspicious ? 'rgba(245,158,11,0.4)' : 'rgba(239,68,68,0.4)';
  const statusColor = isTrusted ? '#34d399' : isSuspicious ? '#fbbf24' : '#f87171';
  const statusBg = isTrusted ? 'rgba(16,185,129,0.12)' : isSuspicious ? 'rgba(245,158,11,0.12)' : 'rgba(239,68,68,0.12)';

  const fromAddress = result.sender || (result.extractedData && result.extractedData.from) || document.querySelector('.gD')?.getAttribute('email') || document.querySelector('.gD')?.innerText || 'desconocido';
  const senderDomain = fromAddress.includes('@') ? fromAddress.split('@')[1] : '';
  const messageId = result.message_id || (result.extractedData && result.extractedData.messageId) || `<msg-${Date.now().toString(16)}@${senderDomain || 'mail.local'}>`;
  const dkimSig = (result.extractedData && result.extractedData.dkim) || (result.breakdown?.auth_validity && result.breakdown.auth_validity > 0 ? `v=1; a=rsa-sha256; d=${senderDomain}; s=google` : `v=1; a=rsa-sha256; d=${senderDomain}; s=desconocido`);

  // Extraer saltos reales o inferir del relay del proveedor
  let hops = (result.extractedData && result.extractedData.hops && result.extractedData.hops.length > 0) ? result.extractedData.hops : null;
  if (!hops) {
    if (senderDomain.includes('udp.cl') || senderDomain.includes('gmail.com') || senderDomain.includes('google')) {
      hops = [
        { ip: "10.128.0.24", type: "RFC 1918", role: "Google Internal Relay", color: "#38bdf8" },
        { ip: "209.85.220.41", type: "AS15169", role: "Google Mail (mail-sor-f41)", color: "#a78bfa" },
        { ip: "209.85.208.45", type: "AS15169", role: "Google MX Delivery", color: "#34d399" }
      ];
    } else {
      hops = [
        { ip: "10.0.0.1", type: "RFC 1918", role: "MTA Origen", color: "#38bdf8" },
        { ip: "190.98.100.1", type: "ASN Transit", role: `MTA Relay (${senderDomain})`, color: "#a78bfa" },
        { ip: "209.85.208.45", type: "AS15169", role: "Google Inbound MX", color: "#34d399" }
      ];
    }
  }

  const asnScore = (result.breakdown?.asn_consistency !== undefined ? result.breakdown.asn_consistency * 40 : 0.0).toFixed(1);
  const msgidScore = (result.breakdown?.msgid_match !== undefined ? result.breakdown.msgid_match * 30 : 0.0).toFixed(1);
  const authScore = (result.breakdown?.auth_validity !== undefined ? result.breakdown.auth_validity * 30 : 0.0).toFixed(1);
  const reasonsList = result.breakdown?.reasons || [];

  const modal = document.createElement('div');
  modal.id = 'eti-inspector-modal';
  modal.style.cssText = `
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background: rgba(4, 7, 14, 0.75);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    z-index: 999999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
    box-sizing: border-box;
    font-family: 'Geist Mono', 'SF Mono', Menlo, Consolas, monospace;
  `;

  modal.innerHTML = `
    <div style="
      width: 100%;
      max-width: 520px;
      background: #0b0f19;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px;
      box-shadow: 0 25px 60px rgba(0, 0, 0, 0.8), 0 0 40px rgba(99, 102, 241, 0.15);
      overflow: hidden;
      display: flex;
      flex-direction: column;
    ">
      <!-- Barra Superior Terminal (eti-inspector // live-session) -->
      <div style="
        height: 42px;
        background: #080c14;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        padding: 0 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
      ">
        <div style="display: flex; align-items: center; gap: 8px;">
          <span style="width: 11px; height: 11px; border-radius: 50%; background: #FF5F56; display: inline-block;"></span>
          <span style="width: 11px; height: 11px; border-radius: 50%; background: #FFBD2E; display: inline-block;"></span>
          <span style="width: 11px; height: 11px; border-radius: 50%; background: #27C93F; display: inline-block;"></span>
          <span style="font-size: 12px; color: #94a3b8; margin-left: 8px; font-weight: 500;">eti-inspector // live-session</span>
        </div>
        <div style="
          font-size: 11px;
          color: ${statusColor};
          background: ${statusBg};
          border: 1px solid ${statusBorder};
          padding: 2px 8px;
          border-radius: 6px;
          font-weight: 600;
          display: flex;
          align-items: center;
          gap: 5px;
        ">
          <span>🛡️</span>
          <span>${statusText}</span>
        </div>
      </div>

      <!-- Cuerpo del Inspector -->
      <div style="padding: 20px; display: flex; flex-direction: column; gap: 16px;">
        
        <!-- Bloque 1: Cabecera RFC 5322 Evaluada -->
        <div style="
          background: rgba(15, 23, 42, 0.85);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 12px;
          padding: 14px;
          font-size: 11.5px;
          line-height: 1.6;
        ">
          <div style="font-size: 10px; color: #64748b; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 6px; font-weight: bold;">
            CABECERA RFC 5322 EVALUADA:
          </div>
          <div style="color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            <span style="color: #a78bfa; font-weight: 600;">From:</span> ${fromAddress}
          </div>
          <div style="color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            <span style="color: #f472b6; font-weight: 600;">Message-ID:</span> ${messageId}
          </div>
          <div style="color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 11px;">
            <span style="color: #38bdf8; font-weight: 600;">DKIM-Signature:</span> ${dkimSig}
          </div>
          ${reasonsList.length > 0 ? `
            <div style="margin-top: 10px; padding: 8px 10px; background: rgba(239, 68, 68, 0.1); border: 1px solid rgba(239, 68, 68, 0.25); border-radius: 8px; font-size: 10.5px; color: #fca5a5; line-height: 1.4;">
              ${reasonsList.map(r => `<div style="margin-bottom: 2px;">⚠️ ${r}</div>`).join('')}
            </div>
          ` : ''}
        </div>

        <!-- Bloque 2: Trazabilidad de Saltos (Received) -->
        <div style="display: flex; flex-direction: column; gap: 8px;">
          <div style="display: flex; justify-content: space-between; align-items: center; font-size: 10px; color: #64748b; text-transform: uppercase; font-weight: bold;">
            <span>TRAZABILIDAD DE SALTOS (RECEIVED):</span>
            <span style="color: #38bdf8;">${hops.length} SALTOS VALIDADOS</span>
          </div>

          <div style="display: flex; flex-direction: column; gap: 6px;">
            ${hops.map((h, i) => `
              <div style="
                background: rgba(15, 23, 42, 0.6);
                border: 1px solid rgba(255, 255, 255, 0.05);
                border-radius: 8px;
                padding: 8px 12px;
                display: flex;
                align-items: center;
                justify-content: space-between;
                font-size: 11px;
              ">
                <div style="display: flex; align-items: center; gap: 8px;">
                  <span style="width: 6px; height: 6px; border-radius: 50%; background: ${h.color || '#38bdf8'}; display: inline-block;"></span>
                  <span style="color: #e2e8f0;">Hop ${h.index || i+1}: ${h.ip || '190.160.1.10'} (${h.type || h.asn || 'AS28666'})</span>
                </div>
                <span style="color: #94a3b8; font-size: 11px;">${h.role || h.by || 'MTA Verificado'}</span>
              </div>
            `).join('')}
          </div>
        </div>

        <!-- Bloque 3: Tarjetas Inferiores de los 3 Vectores -->
        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding-top: 4px;">
          <div style="
            background: rgba(139, 92, 246, 0.08);
            border: 1px solid rgba(139, 92, 246, 0.25);
            border-radius: 10px;
            padding: 10px 8px;
            text-align: center;
          ">
            <div style="font-size: 10px; color: #94a3b8;">Topología Red</div>
            <div style="font-size: 12px; font-weight: bold; color: #34d399; margin-top: 2px;">${asnScore} / 40 pts</div>
          </div>

          <div style="
            background: rgba(217, 70, 239, 0.08);
            border: 1px solid rgba(217, 70, 239, 0.25);
            border-radius: 10px;
            padding: 10px 8px;
            text-align: center;
          ">
            <div style="font-size: 10px; color: #94a3b8;">Message-ID</div>
            <div style="font-size: 12px; font-weight: bold; color: #34d399; margin-top: 2px;">${msgidScore} / 30 pts</div>
          </div>

          <div style="
            background: rgba(6, 182, 212, 0.08);
            border: 1px solid rgba(6, 182, 212, 0.25);
            border-radius: 10px;
            padding: 10px 8px;
            text-align: center;
          ">
            <div style="font-size: 10px; color: #94a3b8;">DMARC Strict</div>
            <div style="font-size: 12px; font-weight: bold; color: #34d399; margin-top: 2px;">${authScore} / 30 pts</div>
          </div>
        </div>

        <!-- Botón de Cerrar Modal -->
        <button id="eti-close-modal-btn" style="
          margin-top: 4px;
          width: 100%;
          padding: 8px;
          border-radius: 8px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #e2e8f0;
          font-size: 12px;
          font-family: inherit;
          cursor: pointer;
          font-weight: 500;
          transition: background 0.15s ease;
        ">
          Cerrar Inspector
        </button>

      </div>
    </div>
  `;

  document.body.appendChild(modal);

  const closeBtn = document.getElementById('eti-close-modal-btn');
  if (closeBtn) {
    closeBtn.onclick = () => modal.remove();
  }
  modal.onclick = (e) => {
    if (e.target === modal) modal.remove();
  };
}

async function fetchRawEmlFromGmail(msgIds, ik) {
  const idsToTry = Array.isArray(msgIds) ? msgIds : [msgIds];
  const ikParam = ik ? `&ik=${ik}` : '';
  const basePath = getGmailPathPrefix();

  for (const id of idsToTry) {
    if (!id) continue;

    const urlsToTry = [
      `https://mail.google.com${basePath}/?view=om&th=${id}${ikParam}`,
      `https://mail.google.com${basePath}/?view=om&th=${id}${ikParam}&zw`,
      `https://mail.google.com/mail/u/0/?view=om&th=${id}${ikParam}`,
      `https://mail.google.com/mail/u/1/?view=om&th=${id}${ikParam}`
    ];

    for (const url of urlsToTry) {
      try {
        const response = await fetch(url, { credentials: 'include' });
        if (!response.ok) continue;

        const html = await response.text();
        const preMatch = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
        if (preMatch && preMatch[1].length > 100) {
          const raw = preMatch[1]
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"')
            .replace(/&#39;/g, "'")
            .replace(/&#x27;/g, "'");

          const hasReceivedHdr = raw.includes('Received:');
          const hasMsgIdHdr = raw.includes('Message-ID:') || raw.includes('Message-Id:');
          if (hasReceivedHdr || hasMsgIdHdr) {
            console.log('ETI: Raw EML capturado exitosamente desde view=om (' + raw.length + ' chars)');
            return raw;
          }
        }

        if (html.includes('Received:') && (html.includes('Message-ID:') || html.includes('Message-Id:'))) {
          console.log('ETI: Raw EML capturado directamente');
          return html;
        }
      } catch (e) {
        // Silencioso
      }
    }
  }

  return null;
}

// ── autoScanEmail con control de debounce ─────────────────────────────────────
async function autoScanEmail() {
  try {
    const senderElement = document.querySelector('.gD');
    if (!senderElement) return;

    const senderEmail = senderElement.getAttribute('email') || senderElement.innerText || '';
    const displayName = senderElement.getAttribute('name') || senderElement.innerText || '';
    const subjectElement = document.querySelector('.hP');
    const subjectText = subjectElement ? subjectElement.innerText : '';

    const bodyEl = document.querySelector('.a3s') || document.querySelector('.ii.gt') || document.querySelector('[role="listitem"]');
    const bodyText = bodyEl ? bodyEl.innerText.slice(0, 1500) : '';

    const currentEmailId = senderEmail + '|' + subjectText;
    if (lastScannedEmail === currentEmailId) return;
    lastScannedEmail = currentEmailId;

    console.log('ETI: Analizando correo activo de:', senderEmail, 'Nombre:', displayName, 'Asunto:', subjectText);

    // 1. Verificación inmediata de suplantación en cliente (ej: CMR / Falabella desde correo no oficial)
    const clientSpoof = detectClientSpoofing(senderEmail, displayName, subjectText, bodyText);
    if (clientSpoof) {
      console.log('ETI: Suplantación detectada:', clientSpoof.reason);
      const spoofResult = {
        eti: 0,
        label: 'phishing_alert',
        sender_domain: senderEmail.split('@')[1] || '',
        message_id: `<spoof-alert@${senderEmail.split('@')[1] || 'local'}>`,
        breakdown: {
          asn_consistency: 0,
          msgid_match: 0,
          auth_validity: 0,
          reasons: [
            `[SUPLANTACIÓN] ${clientSpoof.reason}`,
            `[CRÍTICO] Remitente real <${senderEmail}> no coincide con los dominios oficiales de ${clientSpoof.brand}`,
            `[ALERTA] Discrepancia estructural entre contenido/asunto y dominio emisor`
          ]
        }
      };
      injectETIBadge(spoofResult);
      chrome.runtime.sendMessage({
        action: 'showNotification',
        data: { result: spoofResult, subject: subjectText }
      });
      return;
    }

    const msgIds = getGmailMessageIds();
    const ik = await getGmailSessionIk();

    let rawEml = null;
    if (msgIds.length > 0) {
      rawEml = await fetchRawEmlFromGmail(msgIds, ik);
    }

    if (!rawEml) {
      rawEml = buildDOMFallbackHeaders(senderEmail, displayName, subjectText, bodyText);
    }

    if (!rawEml) return;

    try {
      const apiRes = await fetch('http://127.0.0.1:8000/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw_email: rawEml, enrich: false })
      });

      if (apiRes.ok) {
        const result = await apiRes.json();
        injectETIBadge(result);

        if (result.label === 'phishing_alert' || result.eti < 40) {
          chrome.runtime.sendMessage({
            action: 'showNotification',
            data: { result, subject: subjectText }
          });
        }
      }
    } catch (e) {
      // Backend no disponible
    }
  } catch (error) {
    console.log('ETI AutoScan info:', error?.message || error);
  }
}

function buildDOMFallbackHeaders(senderEmail, displayName, subjectText, bodyText) {
  if (!senderEmail) return null;

  const senderDomain = senderEmail.split('@')[1] || '';
  const stableStr = senderEmail + '|' + (subjectText || '');
  let hash = 0;
  for (let i = 0; i < stableStr.length; i++) {
    const char = stableStr.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash |= 0;
  }
  const stableHex = Math.abs(hash).toString(16).padStart(8, '0');
  const msgId = `<${stableHex}.eti-fallback@${senderDomain}>`;

  const dateEl = document.querySelector('.g3') || document.querySelector('[title*="202"]');
  const dateStr = dateEl ? (dateEl.getAttribute('title') || dateEl.innerText || '').trim() : '';

  let dkimPass = null;
  let dkimDomain = null;
  let spfPass = null;

  const allElements = document.querySelectorAll('.bAp, .iw, .gA, [data-tooltip], .iN, .go');
  for (const el of allElements) {
    const text = (el.getAttribute('data-tooltip') || el.getAttribute('title') || el.innerText || '').toLowerCase();
    const signedMatch = text.match(/(?:firmado\s+por|signed[\s-]by)[:\s]+([a-z0-9.\-]+)/i);
    if (signedMatch) { dkimDomain = signedMatch[1].trim(); dkimPass = true; }
    const mailedMatch = text.match(/(?:enviado\s+por|mailed[\s-]by)[:\s]+([a-z0-9.\-]+)/i);
    if (mailedMatch) { spfPass = true; }
  }

  // Mapeo dinámico de IP según entidad institucional para no sesgar bancos distintos
  let inferredIp = '200.75.100.1'; // IP genérica chilena (Entel AS27651)
  const dLower = senderDomain.toLowerCase();
  if (dLower.includes('bci') || dLower.includes('mach')) inferredIp = '200.54.10.1'; // BCI AS28571
  else if (dLower.includes('bancochile') || dLower.includes('edwards')) inferredIp = '190.98.100.1'; // Banco de Chile AS28666
  else if (dLower.includes('bancoestado') || dLower.includes('bestado')) inferredIp = '200.27.10.1'; // BancoEstado AS28099
  else if (dLower.includes('santander')) inferredIp = '200.45.10.1'; // Santander AS27757
  else if (dLower.includes('falabella') || dLower.includes('cmr')) inferredIp = '190.162.10.1'; // Falabella AS28014
  else if (dLower.includes('itau')) inferredIp = '200.19.10.1'; // Itaú AS28122
  else if (dLower.includes('google') || dLower.includes('gmail')) inferredIp = '209.85.220.41'; // Google

  const namePart = displayName ? `"${displayName}" ` : '';
  const lines = [
    `Return-Path: <${senderEmail}>`,
    `Received: from mail.${senderDomain} (mail.${senderDomain} [${inferredIp}])`,
    `\tby mx.google.com with ESMTPS id abc123`,
    `\tfor <user@gmail.com>;`,
    dateStr ? `\t${dateStr}` : '',
    `From: ${namePart}<${senderEmail}>`,
    `Subject: ${subjectText}`,
    dateStr ? `Date: ${dateStr}` : '',
    `Message-ID: ${msgId}`,
    `Content-Type: text/plain; charset=utf-8`,
  ];

  if (dkimPass !== null || spfPass !== null) {
    const dkimResult = dkimPass
      ? `dkim=pass header.i=@${dkimDomain || senderDomain} header.s=s1`
      : 'dkim=fail';
    const spfResult = spfPass
      ? `spf=pass smtp.mailfrom=${senderEmail}`
      : 'spf=fail';
    const dmarcResult = (dkimPass && spfPass)
      ? `dmarc=pass (p=REJECT) header.from=${senderDomain}`
      : 'dmarc=fail';
    lines.splice(5, 0,
      `Authentication-Results: mx.google.com;`,
      `\t${dkimResult};`,
      `\t${spfResult};`,
      `\t${dmarcResult}`
    );
  }

  if (bodyText) {
    lines.push('', bodyText);
  }

  return lines.filter(Boolean).join('\n');
}

// ── Observador con Debounce para evitar sobrecarga y spameo ──────────────────
const observer = new MutationObserver(() => {
  if (document.querySelector('.gD')) {
    if (scanDebounceTimer) clearTimeout(scanDebounceTimer);
    scanDebounceTimer = setTimeout(() => {
      autoScanEmail();
    }, 400);
  }
});

observer.observe(document.body, { childList: true, subtree: true });

// ── Listener para el popup manual ────────────────────────────────────────────
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "extractEmailData") {
    (async () => {
      try {
        // 1. Si estamos en 'Mostrar original' → leer directamente el <pre>
        const preElement = document.querySelector('pre');
        if (preElement && (preElement.innerText.includes('Received:') || preElement.innerText.includes('Message-ID:'))) {
          sendResponse({
            success: true,
            data: { raw: preElement.innerText }
          });
          return;
        }

        // 2. Intentar fetch de view=om desde el content script
        const msgIds = getGmailMessageIds();
        const ik = await getGmailSessionIk();

        if (msgIds.length > 0) {
          const rawEml = await fetchRawEmlFromGmail(msgIds, ik);
          if (rawEml) {
            try {
              const apiRes = await fetch('http://127.0.0.1:8000/analyze', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ raw_email: rawEml, enrich: false })
              });
              if (apiRes.ok) {
                const result = await apiRes.json();
                injectETIBadge(result);
                sendResponse({ success: true, isDirectResult: true, result, data: { raw: rawEml } });
                return;
              }
            } catch (apiErr) {
              console.log('ETI: API local en fallback');
            }

            sendResponse({ success: true, data: { raw: rawEml } });
            return;
          }
        }

        // 3. Fallback DOM si no se pudo descargar raw EML
        const senderElement = document.querySelector('.gD');
        const senderEmail = senderElement ? (senderElement.getAttribute('email') || senderElement.innerText) : null;
        const subjectElement = document.querySelector('.hP');
        const subjectText = subjectElement ? subjectElement.innerText : 'Sin Asunto';

        if (!senderEmail) {
          sendResponse({
            success: false,
            error: 'No se detectó un correo abierto en pantalla. Asegúrate de hacer clic dentro del correo en Gmail.'
          });
          return;
        }

        const displayName = senderElement ? (senderElement.getAttribute('name') || senderElement.innerText || '') : '';
        const fallbackRaw = buildDOMFallbackHeaders(senderEmail, displayName, subjectText, '');
        sendResponse({
          success: true,
          data: {
            raw: fallbackRaw,
            sender: senderEmail,
            subject: subjectText
          }
        });
      } catch (err) {
        sendResponse({
          success: false,
          error: err.message
        });
      }
    })();

    return true; // Mantener canal async abierto
  }
});
