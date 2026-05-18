import { useState, useEffect, useCallback, useRef } from "react";

// ================================================================
// FIREBASE CONFIG — Replace with YOUR project keys
// Steps:
// 1. Go to https://console.firebase.google.com
// 2. Create project → Add Web App → copy config below
// 3. Authentication → Sign-in method → Email/Password → Enable
// 4. Firestore Database → Create database → Test mode
// ================================================================
const FIREBASE_CONFIG = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// ── Firebase functions (populated after init) ──
let _auth, _db;
let _signIn, _signUp, _signOut, _onAuthChange, _resetPassword;
let _getWatchlist, _addToWatchlist, _removeFromWatchlist;

async function initFirebase() {
  const { initializeApp } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js");
  const {
    getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword,
    signOut, onAuthStateChanged, sendPasswordResetEmail, updateProfile
  } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js");
  const {
    getFirestore, doc, getDoc, setDoc, updateDoc, arrayUnion, arrayRemove
  } = await import("https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js");

  const app = initializeApp(FIREBASE_CONFIG);
  _auth = getAuth(app);
  _db   = getFirestore(app);

  _signIn  = (email, password) => signInWithEmailAndPassword(_auth, email, password);
  _signUp  = async (email, password, displayName) => {
    const cred = await createUserWithEmailAndPassword(_auth, email, password);
    await updateProfile(cred.user, { displayName });
    await setDoc(doc(_db, "users", cred.user.uid), { displayName, email, watchlist: [], createdAt: new Date().toISOString() });
    return cred;
  };
  _signOut       = () => signOut(_auth);
  _onAuthChange  = (cb) => onAuthStateChanged(_auth, cb);
  _resetPassword = (email) => sendPasswordResetEmail(_auth, email);

  _getWatchlist = async (uid) => {
    const snap = await getDoc(doc(_db, "users", uid));
    if (snap.exists()) return snap.data().watchlist || [];
    await setDoc(doc(_db, "users", uid), { watchlist: [] });
    return [];
  };
  _addToWatchlist    = (uid, sym) => setDoc(doc(_db, "users", uid), { watchlist: arrayUnion(sym) },  { merge: true });
  _removeFromWatchlist = (uid, sym) => updateDoc(doc(_db, "users", uid), { watchlist: arrayRemove(sym) });
}

// ── Stock data helpers ──────────────────────────────────────────
const NIFTY50 = ["RELIANCE","TCS","HDFCBANK","INFY","ICICIBANK","HINDUNILVR","SBIN","BHARTIARTL","ITC","KOTAKBANK","LT","AXISBANK","ASIANPAINT","MARUTI","SUNPHARMA","TITAN","BAJFINANCE","WIPRO","ULTRACEMCO","NESTLEIND","TECHM","POWERGRID","NTPC","ONGC","HCLTECH","JSWSTEEL","TATAMOTORS","TATASTEEL","ADANIENT","ADANIPORTS","BAJAJFINSV","BPCL","BRITANNIA","CIPLA","COALINDIA","DIVISLAB","DRREDDY","EICHERMOT","GRASIM","HEROMOTOCO","HINDALCO","INDUSINDBK","LTIM","M&M","APOLLOHOSP","TATACONSUM","SHREECEM","SBILIFE","HDFCLIFE","UPL"];
const BSE_LIST = ["PIDILITIND","MUTHOOTFIN","BERGEPAINT","DABUR","MARICO","GODREJCP","VOLTAS","HAVELLS","SIEMENS","ABB","CUMMINSIND","BOSCHLTD","MOTHERSON","CHOLAFIN","BAJAJ-AUTO","TORNTPHARM","LUPIN","AUROPHARMA","BIOCON","BANKBARODA","CANBK","PNB","FEDERALBNK","IDFCFIRSTB"];
const ALL_STOCKS = [...NIFTY50, ...BSE_LIST];

function seededRand(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) & 0xffffffff; return (s >>> 0) / 0xffffffff; };
}

function genStock(symbol, dk) {
  const r = seededRand(symbol.split("").reduce((a,c) => a + c.charCodeAt(0), 0) + dk);
  const base = 200 + r() * 4800, hi = base*(1.05+r()*0.15), lo = base*(0.80+r()*0.12);
  const close = lo + (hi-lo)*(0.3+r()*0.4);
  const pivot = (hi+lo+close)/3, s1 = 2*pivot-hi, s2 = pivot-(hi-lo), r1 = 2*pivot-lo, r2 = pivot+(hi-lo);
  const nearS1 = r()>0.55, nearS2 = !nearS1 && r()>0.65;
  const cmp = nearS1 ? s1*(0.97+r()*0.06) : nearS2 ? s2*(0.97+r()*0.06) : s1+(pivot-s1)*(0.3+r()*0.6);
  const d1 = ((cmp-s1)/s1)*100, d2 = ((cmp-s2)/s2)*100;
  const rsi = 20+r()*60, vr = 0.5+r()*2.5, vol = Math.floor((500000+r()*9500000)*vr);
  const chg = (r()-0.48)*6, trend = rsi>55?"Bullish":rsi<40?"Bearish":"Neutral";
  let signal = "HOLD";
  if (nearS2&&rsi<35&&vr>1.5) signal="STRONG BUY";
  else if (nearS1&&rsi<45&&vr>1.2) signal="BUY";
  else if (Math.abs(d1)<2&&rsi<45) signal="BUY";
  else if (nearS1&&rsi>60) signal="SELL";
  return { symbol, exchange: NIFTY50.includes(symbol)?"NSE":"BSE", cmp, pivot, s1, s2, r1, r2, distFromS1:d1, distFromS2:d2, rsi, volume:vol, volRatio:vr, change:chg, trend, signal };
}

function buildData() {
  const dk = new Date(); const dateKey = dk.getFullYear()*10000+(dk.getMonth()+1)*100+dk.getDate();
  const all = ALL_STOCKS.map(s => genStock(s, dateKey));
  return {
    s1: all.filter(s=>Math.abs(s.distFromS1)<=5).sort((a,b)=>Math.abs(a.distFromS1)-Math.abs(b.distFromS1)),
    s2: all.filter(s=>Math.abs(s.distFromS2)<=5).sort((a,b)=>Math.abs(a.distFromS2)-Math.abs(b.distFromS2)),
    all
  };
}

const fmt  = (n,d=2) => n?.toLocaleString("en-IN",{minimumFractionDigits:d,maximumFractionDigits:d}) ?? "-";
const fmtV = v => v>=1e7?(v/1e7).toFixed(2)+"Cr":v>=1e5?(v/1e5).toFixed(2)+"L":v.toLocaleString();

// ── Firebase error → human message ─────────────────────────────
function fbErr(code) {
  const map = {
    "auth/user-not-found":     "No account found with this email.",
    "auth/wrong-password":     "Incorrect password. Please try again.",
    "auth/email-already-in-use": "This email is already registered. Please sign in.",
    "auth/weak-password":      "Password must be at least 6 characters.",
    "auth/invalid-email":      "Please enter a valid email address.",
    "auth/too-many-requests":  "Too many attempts. Please wait and try again.",
    "auth/network-request-failed": "Network error. Check your connection.",
    "auth/invalid-credential": "Invalid email or password.",
  };
  return map[code] || "Something went wrong. Please try again.";
}

// ════════════════════════════════════════════════════════════════
//  AUTH SCREEN
// ════════════════════════════════════════════════════════════════
function AuthScreen({ fbReady, onAuth }) {
  const [mode, setMode] = useState("login"); // login | register | forgot
  const [name, setName]         = useState("");
  const [email, setEmail]       = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm]   = useState("");
  const [showPw, setShowPw]     = useState(false);
  const [loading, setLoading]   = useState(false);
  const [error, setError]       = useState("");
  const [success, setSuccess]   = useState("");

  const reset = () => { setError(""); setSuccess(""); };

  const handleSubmit = async () => {
    reset();
    if (!email.trim()) { setError("Email is required."); return; }
    if (mode !== "forgot" && !password) { setError("Password is required."); return; }
    if (mode === "register") {
      if (!name.trim()) { setError("Display name is required."); return; }
      if (password.length < 6) { setError("Password must be at least 6 characters."); return; }
      if (password !== confirm) { setError("Passwords do not match."); return; }
    }
    setLoading(true);
    try {
      if (mode === "login") {
        const cred = await _signIn(email.trim(), password);
        onAuth(cred.user);
      } else if (mode === "register") {
        const cred = await _signUp(email.trim(), password, name.trim());
        onAuth(cred.user);
      } else {
        await _resetPassword(email.trim());
        setSuccess("Reset email sent! Check your inbox.");
      }
    } catch (e) {
      setError(fbErr(e.code));
    }
    setLoading(false);
  };

  const inputStyle = {
    width: "100%", padding: "11px 14px", borderRadius: 8, fontSize: 14,
    background: "#0c0a09", border: "1px solid #292524", color: "#e7e5e4",
    boxSizing: "border-box", fontFamily: "'Space Grotesk', sans-serif", outline: "none"
  };
  const labelStyle = { fontSize: 12, color: "#78716c", marginBottom: 5, display: "block", fontFamily: "'Space Grotesk', sans-serif" };

  return (
    <div style={{ minHeight: "100vh", background: "#0c0a09", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, fontFamily: "'Space Grotesk', sans-serif" }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@400;500;600;700&display=swap');
        @keyframes fadeUp { from { opacity:0; transform:translateY(16px); } to { opacity:1; transform:translateY(0); } }
        @keyframes spin   { to { transform: rotate(360deg); } }
        .auth-input:focus { border-color: #22d3ee !important; }
        .auth-link { color: #22d3ee; cursor: pointer; text-decoration: underline; background: none; border: none; font-size: 13px; font-family: 'Space Grotesk', sans-serif; }
        .auth-link:hover { opacity: 0.8; }
      `}</style>

      <div style={{ width: "100%", maxWidth: 420, animation: "fadeUp 0.4s ease" }}>
        {/* Brand */}
        <div style={{ textAlign: "center", marginBottom: 32 }}>
          <div style={{ fontSize: 40, color: "#22d3ee", fontFamily: "'JetBrains Mono', monospace", marginBottom: 8 }}>◈</div>
          <div style={{ fontSize: 26, fontWeight: 700, color: "#22d3ee", letterSpacing: -0.5, marginBottom: 4 }}>PIVOT SCANNER</div>
          <div style={{ fontSize: 13, color: "#57534e" }}>NSE · BSE · Monthly S1/S2 Levels</div>
        </div>

        {/* Card */}
        <div style={{ background: "#1c1917", border: "1px solid #292524", borderRadius: 16, padding: 28 }}>

          {/* Tab switcher */}
          {mode !== "forgot" && (
            <div style={{ display: "flex", background: "#0c0a09", borderRadius: 8, padding: 4, marginBottom: 24 }}>
              {[["login","Sign In"],["register","Create Account"]].map(([m, label]) => (
                <button key={m} onClick={() => { setMode(m); reset(); }} style={{
                  flex: 1, padding: "8px 0", borderRadius: 6, border: "none", cursor: "pointer",
                  fontWeight: 600, fontSize: 13,
                  background: mode === m ? "#1c1917" : "transparent",
                  color: mode === m ? "#22d3ee" : "#57534e"
                }}>{label}</button>
              ))}
            </div>
          )}

          {mode === "forgot" && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: "#e7e5e4", marginBottom: 4 }}>Reset Password</div>
              <div style={{ fontSize: 13, color: "#78716c" }}>We'll send a reset link to your email.</div>
            </div>
          )}

          {/* Fields */}
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            {mode === "register" && (
              <div>
                <label style={labelStyle}>Display Name</label>
                <input className="auth-input" value={name} onChange={e => setName(e.target.value)}
                  placeholder="e.g. King Cobra" style={inputStyle} />
              </div>
            )}

            <div>
              <label style={labelStyle}>Email Address</label>
              <input className="auth-input" type="email" value={email} onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com" style={inputStyle}
                onKeyDown={e => e.key === "Enter" && handleSubmit()} />
            </div>

            {mode !== "forgot" && (
              <div>
                <label style={labelStyle}>Password</label>
                <div style={{ position: "relative" }}>
                  <input className="auth-input" type={showPw ? "text" : "password"}
                    value={password} onChange={e => setPassword(e.target.value)}
                    placeholder={mode === "register" ? "Min 6 characters" : "Your password"}
                    style={{ ...inputStyle, paddingRight: 44 }}
                    onKeyDown={e => e.key === "Enter" && handleSubmit()} />
                  <button onClick={() => setShowPw(!showPw)} style={{
                    position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)",
                    background: "none", border: "none", color: "#57534e", cursor: "pointer", fontSize: 16
                  }}>{showPw ? "🙈" : "👁"}</button>
                </div>
              </div>
            )}

            {mode === "register" && (
              <div>
                <label style={labelStyle}>Confirm Password</label>
                <input className="auth-input" type={showPw ? "text" : "password"}
                  value={confirm} onChange={e => setConfirm(e.target.value)}
                  placeholder="Repeat password" style={inputStyle}
                  onKeyDown={e => e.key === "Enter" && handleSubmit()} />
              </div>
            )}
          </div>

          {/* Forgot link */}
          {mode === "login" && (
            <div style={{ textAlign: "right", marginTop: 8 }}>
              <button className="auth-link" onClick={() => { setMode("forgot"); reset(); }}>Forgot password?</button>
            </div>
          )}

          {/* Error / Success */}
          {error   && <div style={{ marginTop: 14, padding: "10px 14px", background: "#450a0a", border: "1px solid #991b1b", borderRadius: 8, color: "#fca5a5", fontSize: 13 }}>⚠ {error}</div>}
          {success && <div style={{ marginTop: 14, padding: "10px 14px", background: "#052e16", border: "1px solid #16a34a", borderRadius: 8, color: "#4ade80", fontSize: 13 }}>✓ {success}</div>}

          {!fbReady && (
            <div style={{ marginTop: 14, padding: "10px 14px", background: "#1c1400", border: "1px solid #92400e", borderRadius: 8, fontSize: 12, color: "#fbbf24", lineHeight: 1.6 }}>
              ⚠ Firebase not configured yet.<br />
              Replace <code style={{ color: "#22d3ee" }}>FIREBASE_CONFIG</code> at the top of the file with your project keys from <strong>console.firebase.google.com</strong>
            </div>
          )}

          {/* Submit */}
          <button onClick={handleSubmit} disabled={loading || !fbReady} style={{
            width: "100%", marginTop: 18, padding: "13px 0", borderRadius: 10, border: "none",
            background: fbReady ? "#22d3ee" : "#292524",
            color: fbReady ? "#0c0a09" : "#57534e",
            fontWeight: 700, fontSize: 15, cursor: fbReady && !loading ? "pointer" : "default",
            display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
            fontFamily: "'Space Grotesk', sans-serif"
          }}>
            {loading
              ? <><span style={{ animation: "spin 0.8s linear infinite", display: "inline-block", fontSize: 18 }}>◌</span> Please wait…</>
              : mode === "login" ? "Sign In" : mode === "register" ? "Create Account" : "Send Reset Email"
            }
          </button>

          {/* Back to login */}
          {mode === "forgot" && (
            <div style={{ textAlign: "center", marginTop: 14 }}>
              <button className="auth-link" onClick={() => { setMode("login"); reset(); }}>← Back to sign in</button>
            </div>
          )}
        </div>

        {/* Security note */}
        <div style={{ marginTop: 16, textAlign: "center", fontSize: 11, color: "#44403c", lineHeight: 1.7 }}>
          🔒 Passwords are verified by Firebase Auth — never stored in code.<br />
          Watchlist syncs to Firestore across all your devices.
        </div>
      </div>
    </div>
  );
}

// ════════════════════════════════════════════════════════════════
//  MAIN DASHBOARD
// ════════════════════════════════════════════════════════════════
export default function App() {
  const [fbReady, setFbReady]       = useState(false);
  const [user, setUser]             = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [stockData, setStockData]   = useState({ s1:[], s2:[], all:[] });
  const [activeTab, setActiveTab]   = useState("s1");
  const [showWL, setShowWL]         = useState(false);
  const [search, setSearch]         = useState("");
  const [sigFilter, setSigFilter]   = useState("ALL");
  const [exFilter, setExFilter]     = useState("ALL");
  const [sortCol, setSortCol]       = useState("distFromS1");
  const [sortDir, setSortDir]       = useState("asc");
  const [watchlist, setWatchlist]   = useState([]);
  const [wlLoading, setWlLoading]   = useState(false);
  const [selected, setSelected]     = useState(null);
  const [nextRef, setNextRef]       = useState(300);
  const [lastRef, setLastRef]       = useState(new Date());
  const [notif, setNotif]           = useState(null);
  const [telegram, setTelegram]     = useState(false);
  const timerRef = useRef(null);

  // Init Firebase
  useEffect(() => {
    initFirebase().then(() => {
      setFbReady(true);
      _onAuthChange(async u => {
        setUser(u);
        setAuthLoading(false);
        if (u) {
          setWlLoading(true);
          try { setWatchlist(await _getWatchlist(u.uid)); } catch(e) {}
          setWlLoading(false);
        }
      });
    }).catch(() => setAuthLoading(false));
  }, []);

  const notify = (msg, type="success") => {
    setNotif({ msg, type });
    setTimeout(() => setNotif(null), 3000);
  };

  const refresh = useCallback(() => {
    setStockData(buildData());
    setLastRef(new Date());
    setNextRef(300);
  }, []);

  useEffect(() => { refresh(); }, []);

  useEffect(() => {
    timerRef.current = setInterval(() =>
      setNextRef(p => { if (p<=1) { refresh(); return 300; } return p-1; }), 1000);
    return () => clearInterval(timerRef.current);
  }, [refresh]);

  const toggleWL = async (sym) => {
    const inList = watchlist.includes(sym);
    const next = inList ? watchlist.filter(s=>s!==sym) : [...watchlist, sym];
    setWatchlist(next);
    try {
      if (inList) await _removeFromWatchlist(user.uid, sym);
      else await _addToWatchlist(user.uid, sym);
      notify(inList ? `${sym} removed` : `${sym} added to watchlist`);
    } catch { setWatchlist(watchlist); notify("Firestore update failed","error"); }
  };

  const exportCSV = (stocks) => {
    const h = "Symbol,Exchange,CMP,Pivot,S1,S2,Dist S1%,Dist S2%,RSI,Volume,Vol×,Change%,Trend,Signal\n";
    const rows = stocks.map(s =>
      `${s.symbol},${s.exchange},${s.cmp.toFixed(2)},${s.pivot.toFixed(2)},${s.s1.toFixed(2)},${s.s2.toFixed(2)},${s.distFromS1.toFixed(2)},${s.distFromS2.toFixed(2)},${s.rsi.toFixed(1)},${s.volume},${s.volRatio.toFixed(2)},${s.change.toFixed(2)},${s.trend},${s.signal}`
    ).join("\n");
    const a = Object.assign(document.createElement("a"),{ href: URL.createObjectURL(new Blob([h+rows],{type:"text/csv"})), download:`pivot_${Date.now()}.csv` });
    a.click(); notify("CSV exported!");
  };

  const display = (() => {
    let list = showWL ? stockData.all.filter(s=>watchlist.includes(s.symbol))
                      : activeTab==="s1" ? stockData.s1 : stockData.s2;
    if (search)             list = list.filter(s=>s.symbol.toLowerCase().includes(search.toLowerCase()));
    if (sigFilter!=="ALL")  list = list.filter(s=>s.signal===sigFilter);
    if (exFilter!=="ALL")   list = list.filter(s=>s.exchange===exFilter);
    return [...list].sort((a,b) => {
      let va=a[sortCol], vb=b[sortCol];
      if (typeof va==="string") { va=va.toLowerCase(); vb=vb.toLowerCase(); }
      return sortDir==="asc" ? (va>vb?1:-1) : (va<vb?1:-1);
    });
  })();

  const sort = col => { if (sortCol===col) setSortDir(d=>d==="asc"?"desc":"asc"); else { setSortCol(col); setSortDir("asc"); } };

  const sigStyle = s => ({
    "STRONG BUY": { background:"#052e16", color:"#4ade80", border:"1px solid #16a34a" },
    "BUY":        { background:"#052e16", color:"#86efac", border:"1px solid #15803d" },
    "SELL":       { background:"#450a0a", color:"#fca5a5", border:"1px solid #991b1b" },
    "HOLD":       { background:"#1c1917", color:"#a8a29e", border:"1px solid #44403c" },
  }[s] || {});

  const rsiBar = rsi => {
    const c = rsi<30?"#4ade80":rsi>70?"#f87171":rsi<50?"#86efac":"#fbbf24";
    return <div style={{display:"flex",alignItems:"center",gap:6}}>
      <div style={{flex:1,height:4,background:"#292524",borderRadius:2,overflow:"hidden",minWidth:40}}>
        <div style={{width:`${rsi}%`,height:"100%",background:c,borderRadius:2}} />
      </div>
      <span style={{fontSize:12,color:c,minWidth:28}}>{rsi.toFixed(0)}</span>
    </div>;
  };

  const SortIco = ({col}) => <span style={{marginLeft:3,color:sortCol===col?"#22d3ee":"#57534e"}}>{sortCol===col?(sortDir==="asc"?"↑":"↓"):"⇅"}</span>;

  // ── Loading ──
  if (authLoading) return (
    <div style={{minHeight:"100vh",background:"#0c0a09",display:"flex",alignItems:"center",justifyContent:"center",color:"#22d3ee",fontFamily:"monospace",fontSize:14}}>
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}`}</style>
      <span style={{animation:"spin 1s linear infinite",display:"inline-block",marginRight:10,fontSize:20}}>◌</span> Loading…
    </div>
  );

  // ── Auth Screen ──
  if (!user) return <AuthScreen fbReady={fbReady} onAuth={u => setUser(u)} />;

  // ── Dashboard ──
  const s1n = stockData.s1.length, s2n = stockData.s2.length;
  const buyN = [...stockData.s1,...stockData.s2].filter(s=>s.signal.includes("BUY")).length;
  const sbN  = stockData.s2.filter(s=>s.signal==="STRONG BUY").length;

  return (
    <div style={{minHeight:"100vh",background:"#0c0a09",color:"#e7e5e4",fontFamily:"'JetBrains Mono',monospace"}}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@300;400;500;600&family=Space+Grotesk:wght@400;500;600;700&display=swap');
        ::-webkit-scrollbar{width:6px;height:6px} ::-webkit-scrollbar-track{background:#1c1917} ::-webkit-scrollbar-thumb{background:#44403c;border-radius:3px}
        .rh:hover{background:#1c1917!important;cursor:pointer}
        .pulse{animation:pulse 2s infinite} @keyframes pulse{0%,100%{opacity:1}50%{opacity:.4}}
        @keyframes spin{to{transform:rotate(360deg)}}
        @keyframes fadeIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:translateY(0)}}
        .fn{animation:fadeIn .25s ease} input,select{outline:none} input::placeholder{color:#57534e}
        button{font-family:'Space Grotesk',sans-serif}
      `}</style>

      {/* Toast */}
      {notif && <div className="fn" style={{position:"fixed",top:20,right:20,zIndex:1000,background:notif.type==="success"?"#052e16":"#450a0a",border:`1px solid ${notif.type==="success"?"#16a34a":"#991b1b"}`,color:notif.type==="success"?"#4ade80":"#fca5a5",padding:"10px 18px",borderRadius:8,fontSize:13,fontFamily:"'Space Grotesk',sans-serif"}}>{notif.msg}</div>}

      {/* Detail Modal */}
      {selected && (
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,.85)",zIndex:999,display:"flex",alignItems:"center",justifyContent:"center",padding:20}} onClick={()=>setSelected(null)}>
          <div style={{background:"#1c1917",border:"1px solid #292524",borderRadius:12,padding:28,maxWidth:520,width:"100%",fontFamily:"'Space Grotesk',sans-serif"}} onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:20}}>
              <div>
                <div style={{fontSize:22,fontWeight:700}}>{selected.symbol}</div>
                <div style={{fontSize:13,color:"#78716c"}}>{selected.exchange} · Monthly Pivot Analysis</div>
              </div>
              <button onClick={()=>setSelected(null)} style={{background:"#292524",border:"none",color:"#a8a29e",width:32,height:32,borderRadius:6,cursor:"pointer",fontSize:16}}>×</button>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:20}}>
              {[["CMP",`₹${fmt(selected.cmp)}`],["Change",`${selected.change>0?"+":""}${selected.change.toFixed(2)}%`,selected.change>0?"#4ade80":"#f87171"],["Pivot",`₹${fmt(selected.pivot)}`],["R1",`₹${fmt(selected.r1)}`],["S1",`₹${fmt(selected.s1)}`],["S2",`₹${fmt(selected.s2)}`],["RSI (14)",selected.rsi.toFixed(1)],["Vol Ratio",`${selected.volRatio.toFixed(2)}×`]].map(([l,v,c])=>(
                <div key={l} style={{background:"#0c0a09",borderRadius:8,padding:"10px 14px"}}>
                  <div style={{fontSize:11,color:"#78716c",marginBottom:4}}>{l}</div>
                  <div style={{fontSize:16,fontWeight:600,color:c||"#e7e5e4"}}>{v}</div>
                </div>
              ))}
            </div>
            <div style={{display:"flex",gap:8}}>
              <button onClick={()=>toggleWL(selected.symbol)} style={{flex:1,padding:"10px 0",borderRadius:8,border:"1px solid #44403c",background:watchlist.includes(selected.symbol)?"#292524":"#052e16",color:watchlist.includes(selected.symbol)?"#a8a29e":"#4ade80",cursor:"pointer",fontSize:13,fontWeight:500}}>
                {watchlist.includes(selected.symbol)?"★ In Watchlist":"☆ Add to Watchlist"}
              </button>
              <button onClick={()=>exportCSV([selected])} style={{flex:1,padding:"10px 0",borderRadius:8,border:"1px solid #44403c",background:"#1c1917",color:"#a8a29e",cursor:"pointer",fontSize:13,fontWeight:500}}>⬇ Export</button>
            </div>
          </div>
        </div>
      )}

      <div style={{maxWidth:1400,margin:"0 auto",padding:"0 16px"}}>
        {/* Header */}
        <div style={{padding:"14px 0 12px",borderBottom:"1px solid #1c1917",display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:12}}>
          <div>
            <div style={{fontFamily:"'Space Grotesk',sans-serif",fontSize:22,fontWeight:700,color:"#22d3ee",letterSpacing:-0.5}}>◈ PIVOT SCANNER</div>
            <div style={{fontSize:11,color:"#57534e",marginTop:2}}>NSE · BSE · Monthly S1/S2 · Firebase Auth + Firestore</div>
          </div>
          <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}>
            <div style={{fontSize:11,color:"#57534e",display:"flex",alignItems:"center",gap:5}}>
              <span className="pulse" style={{width:6,height:6,borderRadius:"50%",background:"#22d3ee",display:"inline-block"}} />
              {Math.floor(nextRef/60)}:{String(nextRef%60).padStart(2,"0")}
            </div>
            <button onClick={refresh} style={{background:"#1c1917",border:"1px solid #292524",color:"#a8a29e",padding:"6px 12px",borderRadius:6,fontSize:12,cursor:"pointer"}}>↺ Refresh</button>
            <button onClick={()=>{setTelegram(!telegram);notify(telegram?"Telegram off":"Telegram on (demo)");}} style={{background:telegram?"#0c2942":"#1c1917",border:`1px solid ${telegram?"#1d4ed8":"#292524"}`,color:telegram?"#60a5fa":"#a8a29e",padding:"6px 12px",borderRadius:6,fontSize:12,cursor:"pointer"}}>✈ Telegram</button>
            <button onClick={()=>exportCSV(display)} style={{background:"#1c1917",border:"1px solid #292524",color:"#a8a29e",padding:"6px 12px",borderRadius:6,fontSize:12,cursor:"pointer"}}>⬇ CSV</button>
            {/* User */}
            <div style={{display:"flex",alignItems:"center",gap:8,paddingLeft:4,borderLeft:"1px solid #292524"}}>
              <div style={{width:30,height:30,borderRadius:"50%",background:"#0c2942",border:"2px solid #22d3ee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:700,color:"#22d3ee",fontFamily:"'Space Grotesk',sans-serif"}}>
                {(user.displayName||user.email||"U")[0].toUpperCase()}
              </div>
              <div>
                <div style={{fontSize:12,color:"#e7e5e4",fontFamily:"'Space Grotesk',sans-serif",maxWidth:100,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{user.displayName||user.email?.split("@")[0]}</div>
                <div style={{fontSize:10,color:"#22d3ee"}}>🔒 Firebase Auth</div>
              </div>
              <button onClick={async()=>{await _signOut();setUser(null);setWatchlist([]);}} style={{background:"#1c1917",border:"1px solid #292524",color:"#78716c",padding:"4px 10px",borderRadius:6,fontSize:11,cursor:"pointer"}}>Sign out</button>
            </div>
          </div>
        </div>

        {/* Stats */}
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(120px,1fr))",gap:8,padding:"14px 0"}}>
          {[{l:"Near S1",v:s1n,c:"#22d3ee",s:"stocks"},{l:"Near S2",v:s2n,c:"#818cf8",s:"stocks"},{l:"Buy Signals",v:buyN,c:"#4ade80",s:"total"},{l:"Strong Buy",v:sbN,c:"#86efac",s:"S2 zone"},{l:"Watchlist",v:watchlist.length,c:"#fbbf24",s:wlLoading?"syncing…":"firestore"},{l:"Updated",v:lastRef.toLocaleTimeString("en-IN",{hour:"2-digit",minute:"2-digit"}),c:"#f87171",s:"today"}].map(({l,v,c,s})=>(
            <div key={l} style={{background:"#1c1917",borderRadius:8,padding:"12px 14px",border:"1px solid #292524"}}>
              <div style={{fontSize:10,color:"#78716c",fontFamily:"'Space Grotesk',sans-serif",marginBottom:4}}>{l.toUpperCase()}</div>
              <div style={{fontSize:20,fontWeight:600,color:c,fontFamily:"'Space Grotesk',sans-serif"}}>{v}</div>
              <div style={{fontSize:10,color:"#57534e",marginTop:2}}>{s}</div>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:12,alignItems:"center"}}>
          <div style={{position:"relative",flex:1,minWidth:160}}>
            <span style={{position:"absolute",left:10,top:"50%",transform:"translateY(-50%)",color:"#57534e"}}>⌕</span>
            <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search symbol…" style={{width:"100%",paddingLeft:28,paddingRight:12,height:34,background:"#1c1917",border:"1px solid #292524",borderRadius:6,color:"#e7e5e4",fontSize:13,boxSizing:"border-box"}} />
          </div>
          {[[sigFilter,setSigFilter,["ALL","STRONG BUY","BUY","HOLD","SELL"]],[exFilter,setExFilter,["ALL","NSE","BSE"]]].map(([v,set,opts],i)=>(
            <select key={i} value={v} onChange={e=>set(e.target.value)} style={{height:34,padding:"0 10px",background:"#1c1917",border:"1px solid #292524",borderRadius:6,color:"#e7e5e4",fontSize:12,cursor:"pointer"}}>
              {opts.map(o=><option key={o} value={o}>{o}</option>)}
            </select>
          ))}
        </div>

        {/* Tabs */}
        <div style={{display:"flex",gap:4,marginBottom:12,background:"#1c1917",padding:4,borderRadius:8,width:"fit-content"}}>
          {[{id:"s1",label:`S1 Zone (${s1n})`,wl:false},{id:"s2",label:`S2 Zone (${s2n})`,wl:false},{id:"wl",label:`★ Watchlist (${watchlist.length})`,wl:true}].map(({id,label,wl})=>{
            const active = wl?showWL:(!showWL&&activeTab===id);
            return <button key={id} onClick={()=>{setShowWL(wl);if(!wl)setActiveTab(id);}} style={{padding:"7px 14px",borderRadius:6,border:"none",cursor:"pointer",fontFamily:"'Space Grotesk',sans-serif",fontSize:13,fontWeight:500,background:active?"#0c0a09":"transparent",color:active?"#22d3ee":"#78716c"}}>{label}</button>;
          })}
        </div>

        {/* Table */}
        <div style={{background:"#1c1917",borderRadius:10,border:"1px solid #292524",overflow:"hidden",marginBottom:24}}>
          <div style={{overflowX:"auto"}}>
            <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
              <thead>
                <tr style={{background:"#0c0a09",borderBottom:"1px solid #292524"}}>
                  {[["symbol","SYMBOL","left"],["cmp","CMP ₹","right"],["pivot","PIVOT","right"],["s1","S1","right"],["s2","S2","right"],["distFromS1","DIST S1%","right"],["distFromS2","DIST S2%","right"],["rsi","RSI","right"],["volume","VOLUME","right"],["volRatio","VOL×","right"],["change","CHG%","right"],["trend","TREND","center"],["signal","SIGNAL","center"]].map(([col,label,align])=>(
                    <th key={col} onClick={()=>sort(col)} style={{padding:"10px 12px",textAlign:align,cursor:"pointer",color:sortCol===col?"#22d3ee":"#57534e",fontWeight:500,whiteSpace:"nowrap",userSelect:"none",fontSize:10,letterSpacing:.8}}>
                      {label}<SortIco col={col}/>
                    </th>
                  ))}
                  <th style={{padding:"10px 12px",color:"#57534e",fontSize:10}}>WL</th>
                </tr>
              </thead>
              <tbody>
                {display.length===0
                  ? <tr><td colSpan={14} style={{textAlign:"center",padding:"40px 0",color:"#57534e",fontFamily:"'Space Grotesk',sans-serif"}}>{showWL&&watchlist.length===0?"No stocks in watchlist yet.":"No stocks match your filters."}</td></tr>
                  : display.map((s,i)=>(
                  <tr key={s.symbol} className="rh" onClick={()=>setSelected(s)} style={{borderBottom:"1px solid #0c0a09",background:i%2===0?"#1c1917":"#171412"}}>
                    <td style={{padding:"9px 12px",whiteSpace:"nowrap"}}>
                      <div style={{fontWeight:600,color:"#e7e5e4",fontSize:13,fontFamily:"'Space Grotesk',sans-serif"}}>{s.symbol}</div>
                      <div style={{fontSize:10,color:"#57534e"}}>{s.exchange}</div>
                    </td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:"#e7e5e4",fontWeight:500}}>₹{fmt(s.cmp)}</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:"#a8a29e"}}>₹{fmt(s.pivot)}</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:"#60a5fa"}}>₹{fmt(s.s1)}</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:"#818cf8"}}>₹{fmt(s.s2)}</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:Math.abs(s.distFromS1)<2?"#fbbf24":"#a8a29e"}}>{s.distFromS1>0?"+":""}{s.distFromS1.toFixed(2)}%</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:Math.abs(s.distFromS2)<2?"#fbbf24":"#a8a29e"}}>{s.distFromS2>0?"+":""}{s.distFromS2.toFixed(2)}%</td>
                    <td style={{padding:"9px 12px",minWidth:90}}>{rsiBar(s.rsi)}</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:"#a8a29e"}}>{fmtV(s.volume)}</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:s.volRatio>1.5?"#4ade80":s.volRatio<.8?"#f87171":"#a8a29e"}}>{s.volRatio.toFixed(1)}×</td>
                    <td style={{padding:"9px 12px",textAlign:"right",color:s.change>0?"#4ade80":"#f87171"}}>{s.change>0?"+":""}{s.change.toFixed(2)}%</td>
                    <td style={{padding:"9px 12px",textAlign:"center",color:s.trend==="Bullish"?"#4ade80":s.trend==="Bearish"?"#f87171":"#fbbf24"}}>{s.trend==="Bullish"?"▲ ":s.trend==="Bearish"?"▼ ":"◆ "}{s.trend}</td>
                    <td style={{padding:"9px 12px",textAlign:"center"}}><span style={{...sigStyle(s.signal),padding:"3px 8px",borderRadius:5,fontSize:11,fontWeight:600,whiteSpace:"nowrap"}}>{s.signal}</span></td>
                    <td style={{padding:"9px 12px",textAlign:"center"}}>
                      <button onClick={e=>{e.stopPropagation();toggleWL(s.symbol);}} style={{background:"none",border:"none",cursor:"pointer",color:watchlist.includes(s.symbol)?"#fbbf24":"#44403c",fontSize:16}}>
                        {watchlist.includes(s.symbol)?"★":"☆"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{padding:"10px 14px",borderTop:"1px solid #292524",display:"flex",justifyContent:"space-between"}}>
            <div style={{fontSize:11,color:"#57534e"}}>Showing {display.length} stocks · Click row for details</div>
            <div style={{fontSize:11,color:"#57534e"}}>Signed in as {user.email} · Firestore watchlist sync ✓</div>
          </div>
        </div>

        <div style={{textAlign:"center",fontSize:10,color:"#292524",paddingBottom:20,fontFamily:"'Space Grotesk',sans-serif"}}>
          ⚠ Educational purposes only · Not financial advice · Integrate live NSE/BSE API for real prices
        </div>
      </div>
    </div>
  );
}
