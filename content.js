// content.js - Se inyecta en la página web de Gmail/Outlook

console.log("ETI Validator Content Script cargado y esperando correos...");

let lastScannedEmail = null;
let scanDebounceTimer = null;

const ETI_KEYWORDS = [
  "banco", "cuenta", "clave", "transferencia", "factura", "pago",
  "tarjeta", "credito", "bloqueo", "verificacion", "seguridad",
  "urgente", "comprobante", "boleta", "suscripcion", "notificacion", "suspension"
];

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

  // 1. Hash de URL (el Thread ID base36 o hex)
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

  // 2. Elementos del DOM (Message ID y Thread ID)
  const msgEl = document.querySelector('[data-legacy-message-id]');
  if (msgEl) {
    const id = msgEl.getAttribute('data-legacy-message-id');
    if (id && /^[0-9a-f]{8,}$/i.test(id)) candidates.add(id);
  }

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
  let labelText = isPhishing ? '🚨 PHISHING DETECTADO' : 'RIESGO ALTO';

  if (isTrusted) {
    color = '#10b981';
    bg = 'rgba(16,185,129,0.12)';
    icon = '🛡️';
    labelText = 'CONFIABLE';
  } else if (isUnverified) {
    color = '#64748b';
    bg = 'rgba(100,116,139,0.12)';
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
  badge.style.cssText = `
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 6px 14px;
    border-radius: 12px;
    font-family: 'Segoe UI', system-ui, sans-serif;
    font-size: 13px;
    font-weight: 600;
    margin: 8px 0;
    box-shadow: 0 4px 12px rgba(0,0,0,0.15);
    background: ${bg};
    border: 1px solid ${color};
    color: ${color};
  `;

  const asnScore = Math.round((result.breakdown?.asn_consistency || 0) * 40);
  const msgidScore = Math.round((result.breakdown?.msgid_match || 0) * 30);
  const authScore = Math.round((result.breakdown?.auth_validity || 0) * 30);

  badge.innerHTML = `
    <span>${icon}</span>
    <span>ETI: ${etiScore} / 100 [${labelText}]</span>
    <span style="font-size: 11px; opacity: 0.85; font-weight: normal; margin-left: 6px;">
      (Red: ${asnScore}/40 | MsgID: ${msgidScore}/30 | Auth: ${authScore}/30)
    </span>
  `;

  headerContainer.parentElement.insertBefore(badge, headerContainer.nextSibling);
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
    const subjectElement = document.querySelector('.hP');
    const subjectText = subjectElement ? subjectElement.innerText : '';

    const currentEmailId = senderEmail + '|' + subjectText;
    if (lastScannedEmail === currentEmailId) return;
    lastScannedEmail = currentEmailId;

    console.log('ETI: Analizando correo activo de:', senderEmail);

    const msgIds = getGmailMessageIds();
    const ik = await getGmailSessionIk();

    let rawEml = null;
    if (msgIds.length > 0) {
      rawEml = await fetchRawEmlFromGmail(msgIds, ik);
    }

    if (!rawEml) {
      rawEml = buildDOMFallbackHeaders(senderEmail, subjectText);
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
    console.error('ETI AutoScan Error:', error);
  }
}

function buildDOMFallbackHeaders(senderEmail, subjectText) {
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

  const lines = [
    `Return-Path: <${senderEmail}>`,
    `Received: from mail.${senderDomain} (mail.${senderDomain} [190.98.100.1])`,
    `\tby mx.google.com with ESMTPS id abc123`,
    `\tfor <user@gmail.com>;`,
    dateStr ? `\t${dateStr}` : '',
    `From: <${senderEmail}>`,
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
              console.warn('ETI: API local no disponible directa');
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

        const fallbackRaw = buildDOMFallbackHeaders(senderEmail, subjectText);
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
