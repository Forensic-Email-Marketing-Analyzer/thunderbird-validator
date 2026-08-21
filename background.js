// background.js - Service Worker (Manifest V3)

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  
  if (request.action === "fetchAndAnalyzeGmail") {
    const msgId = request.data.msgId;
    const ikParam = request.data.ik ? `&ik=${request.data.ik}` : '';
    fetch(`https://mail.google.com/mail/u/0/?view=om&th=${msgId}${ikParam}`, { credentials: 'include' })
      .then(response => {
        if (!response.ok) throw new Error("No se pudo obtener el mensaje original de Gmail");
        return response.text();
      })
      .then(html => {
        let rawEml = html;
        const preMatch = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
        if (preMatch) {
          rawEml = preMatch[1]
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"');
        }
        return fetch("http://127.0.0.1:8000/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ raw_email: rawEml, enrich: true })
        });
      })
      .then(response => {
        if (!response.ok) throw new Error("Error en core-framework API");
        return response.json();
      })
      .then(data => {
        if (request.data.isAuto) {
          showNotification(data, request.data.subject);
        }
        sendResponse({ success: true, result: data });
      })
      .catch(error => {
        console.error("Error analizando correo real de Gmail:", error);
        sendResponse({ success: false, error: error.message });
      });

    return true;
  }

  if (request.action === "showNotification") {
    showNotification(request.data.result, request.data.subject);
    sendResponse({ success: true });
    return true;
  }

  if (request.action === "analyzeEmail" || request.action === "autoAnalyzeEmail") {
    const rawHeaders = request.data.raw;
    const isAuto = request.action === "autoAnalyzeEmail";
    
    fetch("http://127.0.0.1:8000/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ raw_email: rawHeaders, enrich: true })
    })
    .then(response => {
      if (!response.ok) throw new Error("API Error");
      return response.json();
    })
    .then(data => {
      if (isAuto) {
        showNotification(data, request.data.subject);
      } else {
        sendResponse({ success: true, result: data });
      }
    })
    .catch(error => {
      console.error("Error contactando core-framework:", error);
      if (isAuto) {
        showNotification({ eti: "N/A", label: "ERROR_API" }, request.data.subject);
      } else {
        sendResponse({ success: false, error: "No se pudo contactar al API local en http://localhost:8000" });
      }
    });
    
    return true; 
  }
});

function showNotification(data, subject) {
  let title = `ETI Score: ${data.eti} [${(data.label || "").toUpperCase()}]`;
  const safeSubject = typeof subject === 'string' ? subject : 'Sin Asunto';
  let message = `El correo "${safeSubject.substring(0,30)}..." fue analizado automáticamente.`;
  
  let iconUrl = "icon.png"; // Usar el logo predeterminado de las extensiones si no hay icono propio

  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icon.png"),
    title: title,
    message: message,
    priority: 2
  });
}
