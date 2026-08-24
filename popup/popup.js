// popup.js - Lógica de la interfaz de la extensión en Chrome/Firefox

// Manejo del Tema Automático/Manual
const themeToggle = document.getElementById('theme-toggle');

// Leer preferencia guardada
chrome.storage.local.get(['theme'], (result) => {
  if (result.theme) {
    document.documentElement.setAttribute('data-theme', result.theme);
  } else {
    // Autodetectar sistema si no hay preferencia
    if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      document.documentElement.setAttribute('data-theme', 'dark');
    }
  }
});

themeToggle.addEventListener('click', () => {
  const currentTheme = document.documentElement.getAttribute('data-theme');
  const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
  
  document.documentElement.setAttribute('data-theme', newTheme);
  chrome.storage.local.set({ theme: newTheme });
});

// Abrir Panel Profesional
document.getElementById('panel-btn').addEventListener('click', () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("react-ui/dist/index.html") });
});

// Toggle sección de pegar cabeceras
const togglePasteBtn = document.getElementById('toggle-paste-btn');
const pasteSection = document.getElementById('paste-section');
if (togglePasteBtn && pasteSection) {
  togglePasteBtn.addEventListener('click', () => {
    pasteSection.style.display = pasteSection.style.display === 'none' ? 'flex' : 'none';
  });
}

// Analizar texto crudo pegado
const analyzeRawBtn = document.getElementById('analyze-raw-btn');
if (analyzeRawBtn) {
  analyzeRawBtn.addEventListener('click', () => {
    const rawText = document.getElementById('raw-headers-input').value.trim();
    if (!rawText) {
      alert("Por favor pega el contenido o cabeceras del correo.");
      return;
    }
    analyzeRawHeaders(rawText);
  });
}

// Cargar archivo .eml real
const uploadEmlBtn = document.getElementById('upload-eml-btn');
const emlFileInput = document.getElementById('eml-file-input');
if (uploadEmlBtn && emlFileInput) {
  uploadEmlBtn.addEventListener('click', () => {
    emlFileInput.click();
  });

  emlFileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target.result;
      analyzeRawHeaders(content);
    };
    reader.readAsText(file);
  });
}

function analyzeRawHeaders(rawEmailText) {
  const spinner = document.getElementById('loading');
  const resultsDiv = document.getElementById('results');

  spinner.style.display = 'block';
  resultsDiv.style.display = 'none';

  chrome.runtime.sendMessage({
    action: "analyzeEmail",
    data: { raw: rawEmailText }
  }, (bgResponse) => {
    spinner.style.display = 'none';

    if (bgResponse && bgResponse.success) {
      showResults(bgResponse.result);
    } else {
      alert("Error de análisis: No se pudo contactar al servidor local en http://localhost:8000\n" + (bgResponse ? bgResponse.error : ""));
    }
  });
}

// Lógica de Análisis de pestaña activa
document.getElementById('analyze-btn').addEventListener('click', async () => {
  const btn = document.getElementById('analyze-btn');
  const spinner = document.getElementById('loading');
  const resultsDiv = document.getElementById('results');

  btn.disabled = true;
  spinner.style.display = 'block';
  resultsDiv.style.display = 'none';

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    
    if (!tab) throw new Error("No se pudo detectar la pestaña activa.");
    
    chrome.tabs.sendMessage(tab.id, { action: "extractEmailData" }, (contentResponse) => {
      if (chrome.runtime.lastError) {
        spinner.style.display = 'none';
        btn.disabled = false;
        alert("Error de conexión. Asegúrate de estar en Gmail o recarga la página.\n" + chrome.runtime.lastError.message);
        return;
      }
      
      if (!contentResponse || !contentResponse.success) {
        spinner.style.display = 'none';
        btn.disabled = false;
        alert("Error extrayendo datos del correo: " + (contentResponse ? contentResponse.error : "Unknown error"));
        return;
      }

      if (contentResponse.isDirectResult && contentResponse.result) {
        spinner.style.display = 'none';
        btn.disabled = false;
        showResults(contentResponse.result);
        return;
      }

      chrome.runtime.sendMessage({
        action: "analyzeEmail",
        data: contentResponse.data
      }, (bgResponse) => {
        spinner.style.display = 'none';
        btn.disabled = false;

        if (bgResponse && bgResponse.success) {
          showResults(bgResponse.result);
        } else {
          alert("Error de análisis: No se pudo contactar al servidor local.");
        }
      });
    });

  } catch (error) {
    console.error(error);
    spinner.style.display = 'none';
    btn.disabled = false;
    alert("Error general: " + error.message);
  }
});

function showResults(data) {
  const resultsDiv = document.getElementById('results');
  const scoreVal = document.getElementById('score-val');
  const statusLabel = document.getElementById('status-label');
  const scoreCircle = document.getElementById('score-circle');
  
  resultsDiv.style.display = 'block';

  // Map API response
  const etiScore = Math.round(data.eti || 0);
  const rawLabel = (data.label || 'UNKNOWN').toLowerCase();
  const asnScore = Math.round((data.breakdown?.asn_consistency || 0) * 40);
  const msgidScore = Math.round((data.breakdown?.msgid_match || 0) * 30);
  const authScore = Math.round((data.breakdown?.auth_validity || 0) * 30);

  // Map label to display text
  const labelMap = {
    'trusted': 'CONFIABLE',
    'unverified': 'NO VERIFICADO',
    'neutral': 'SIN VERIFICAR',
    'suspicious': 'SOSPECHOSO',
    'anomalous': 'RIESGO ALTO',
    'phishing_alert': '🚨 PHISHING DETECTADO',
  };
  const statusStr = labelMap[rawLabel] || rawLabel.toUpperCase();

  scoreVal.textContent = etiScore;
  statusLabel.textContent = statusStr;

  // Resetear clases
  scoreVal.className = 'score';
  statusLabel.className = 'score-status';
  scoreCircle.className = 'score-circle';
  
  if (rawLabel === 'phishing_alert') {
    scoreCircle.classList.add('anomalous');
    scoreVal.classList.add('anomalous');
    statusLabel.classList.add('anomalous');
    statusLabel.style.fontSize = '11px';
    statusLabel.style.letterSpacing = '0.5px';
    // Alerta visible al usuario
    chrome.notifications && chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icon.png'),
      title: '🚨 ALERTA: Posible Phishing Detectado',
      message: `Este correo intenta suplantar a una entidad conocida. ETI: ${etiScore}/100`,
      priority: 2,
    });
  } else if (rawLabel === 'trusted') {
    scoreCircle.classList.add('trusted');
    scoreVal.classList.add('trusted');
    statusLabel.classList.add('trusted');
  } else if (rawLabel === 'unverified' || rawLabel === 'neutral') {
    scoreCircle.classList.add('unverified');
    scoreVal.classList.add('unverified');
    statusLabel.classList.add('unverified');
  } else if (rawLabel === 'suspicious') {
    scoreCircle.classList.add('suspicious');
    scoreVal.classList.add('suspicious');
    statusLabel.classList.add('suspicious');
  } else {
    scoreCircle.classList.add('anomalous');
    scoreVal.classList.add('anomalous');
    statusLabel.classList.add('anomalous');
  }

  // Actualizar breakdown
  const asnEl = document.getElementById('asn-score');
  const msgidEl = document.getElementById('msgid-score');
  const authEl = document.getElementById('auth-score');
  if (asnEl) asnEl.textContent = `${asnScore} / 40`;
  if (msgidEl) msgidEl.textContent = `${msgidScore} / 30`;
  if (authEl) authEl.textContent = `${authScore} / 30`;

  // Fallback IDs usados en el HTML anterior
  const asnEl2 = document.getElementById('score-asn');
  const msgidEl2 = document.getElementById('score-msgid');
  const authEl2 = document.getElementById('score-auth');
  if (asnEl2) asnEl2.textContent = asnScore + ' / 40';
  if (msgidEl2) msgidEl2.textContent = msgidScore + ' / 30';
  if (authEl2) authEl2.textContent = authScore + ' / 30';
}

