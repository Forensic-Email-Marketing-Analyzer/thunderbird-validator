export default function ConfigView() {
  return (
    <div id="view-config" style={{ paddingTop: 20 }}>
      <div className="card panel-card" style={{ maxWidth: 600, margin: '0 auto' }}>
        <div className="panel-title" style={{ fontSize: 20 }}>Configuración del Plugin</div>
        <div className="panel-sub">Ajusta los parámetros de conexión con el motor matemático ETI.</div>
        
        <div style={{ marginTop: 24 }}>
          <label style={{ fontSize: 13, color: 'var(--text-muted)', fontWeight: 500, display: 'block', marginBottom: 8 }}>
            Servidor ETI (Backend API)
          </label>
          <input 
            type="text" 
            defaultValue="http://localhost:8000" 
            style={{ 
              width: '100%', background: 'rgba(0,0,0,0.2)', border: '1px solid var(--glass-border)', 
              padding: '12px 16px', borderRadius: 12, color: 'var(--text-main)', 
              fontFamily: 'Inter', fontSize: 14, outline: 'none' 
            }} 
          />
          <div style={{ fontSize: 11, color: 'var(--text-dim)', marginTop: 8 }}>
            Debe apuntar a la URL donde se ejecuta `core-framework`.
          </div>
        </div>

        <div style={{ marginTop: 30, display: 'flex', justifyContent: 'flex-end' }}>
          <button style={{ 
            background: 'var(--accent-blue)', color: '#fff', border: 'none', 
            padding: '10px 24px', borderRadius: 10, fontWeight: 600, cursor: 'pointer', 
            transition: 'background 0.2s' 
          }}>
            Guardar Cambios
          </button>
        </div>
      </div>
    </div>
  );
}
