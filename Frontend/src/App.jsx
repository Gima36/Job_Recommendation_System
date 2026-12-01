import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDownRight, ArrowLeft, ArrowRight, Bell, BriefcaseBusiness, Building2,
  CalendarDays, ChartNoAxesCombined, Check, ChevronDown, CircleHelp, Compass,
  FileText, LayoutDashboard, LockKeyhole, LogOut, Mail, Menu, Search, Settings,
  ShieldCheck, Sparkles, Trash2, Users, X, Pencil, Download, ImagePlus,
  Bookmark, BookmarkCheck, GraduationCap, Star, UserRound, FileUser, ClipboardList,
  MapPin, Wallet, Clock, Video, Eye, EyeOff, Phone, Inbox,
} from 'lucide-react';

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000';

// Hash-based routes (#/login, #/app/find-jobs, ...) so the browser's Back, Forward and
// refresh buttons work without any server configuration.
function parseRoute() {
  const raw = decodeURIComponent(window.location.hash.replace(/^#/, '')) || '/';
  const [path, queryString = ''] = raw.split('?');
  return { path: path.replace(/\/+$/, '') || '/', params: new URLSearchParams(queryString) };
}

function useRoute() {
  const [route, setRoute] = useState(parseRoute);
  useEffect(() => {
    const update = () => setRoute(parseRoute());
    window.addEventListener('popstate', update);
    window.addEventListener('hashchange', update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('hashchange', update); };
  }, []);
  const go = useCallback((path, { replace = false } = {}) => {
    const url = `#${path}`;
    if (window.location.hash !== url) window.history[replace ? 'replaceState' : 'pushState'](null, '', url);
    setRoute(parseRoute());
  }, []);
  return [route, go];
}

const PAGE_TITLES = { '/': 'Find your next chapter', '/login': 'Sign in', '/signup': 'Create an account', '/forgot-password': 'Reset your password' };
const roles = [
  { id: 'applier', title: 'Find your next role', detail: 'Job & internship appliers', icon: Compass },
  { id: 'company', title: 'Meet your next hire', detail: 'Companies & hiring teams', icon: Building2 },
];

async function request(path, body, token, method) {
  const response = await fetch(`${API_URL}${path}`, {
    method: method || (body ? 'POST' : 'GET'),
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = Array.isArray(data.detail)
      ? data.detail.map(item => `${(item.loc || []).slice(-1)[0] || 'Field'}: ${item.msg}`).join(' · ')
      : data.detail;
    throw new Error(detail || 'Something went wrong. Please try again.');
  }
  return data;
}

async function downloadFile(path, token, fallbackName) {
  const response = await fetch(`${API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.detail || 'Unable to download this file.');
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fallbackName;
  link.click();
  URL.revokeObjectURL(url);
}

// Loads an image from an endpoint that needs the auth header (so it can't be a plain <img src>).
function useAuthImage(path, token, version, enabled = true) {
  const [imageUrl, setImageUrl] = useState('');
  useEffect(() => {
    if (!enabled || !token) { setImageUrl(''); return undefined; }
    let active = true;
    let objectUrl = '';
    fetch(`${API_URL}${path}${version ? `?v=${version}` : ''}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(response => response.ok ? response.blob() : null)
      .then(blob => {
        if (!active) return;
        if (blob) { objectUrl = URL.createObjectURL(blob); setImageUrl(objectUrl); } else setImageUrl('');
      }).catch(() => {});
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [path, token, version, enabled]);
  return imageUrl;
}
const useCompanyLogo = (token, version, enabled = true) => useAuthImage('/api/company/logo', token, version, enabled);

function AuthenticatedCompanyLogo({ token, version }) {
  const logoUrl = useCompanyLogo(token, version);
  return logoUrl ? <img className="company-logo-image" src={logoUrl} alt="Company logo" /> : <span className="company-monogram"><Building2 size={20} /></span>;
}

// Round account avatar: the company logo or the job seeker's photo when uploaded, otherwise the first initial.
function AccountAvatar({ user, token, logoVersion, className = '' }) {
  const imagePath = user.role === 'company' ? '/api/company/logo' : '/api/my/photo';
  const logoUrl = useAuthImage(imagePath, token, logoVersion, user.role === 'company' || user.role === 'applier');
  const initial = (user.company_name || user.name || '?').trim().slice(0, 1).toUpperCase();
  return <span className={`profile-avatar ${logoUrl ? 'has-logo' : ''} ${user.role === 'applier' ? 'is-photo' : ''} ${className}`}>{logoUrl ? <img src={logoUrl} alt="" /> : initial}</span>;
}

function Brand({ onClick }) {
  return <button className="brand" onClick={onClick} aria-label="JobSphere home"><span className="brand-mark"><Compass size={21} strokeWidth={2.5} /></span><span>job<span className="brand-accent">sphere</span></span></button>;
}

function Home({ onAuth }) {
  return <main className="home-page">
    <header className="topbar home-topbar">
      <Brand onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
      <nav className="top-nav"><a href="#how">How it works</a><a href="#opportunity">Explore opportunities</a></nav>
      <div className="top-actions"><button className="text-button" onClick={() => onAuth('login', 'applier')}>Log in</button><button className="button button-dark button-small" onClick={() => onAuth('signup', 'applier')}>Get started <ArrowRight size={15} /></button></div>
    </header>
    <section className="hero-shell">
      <div className="hero-copy">
        <div className="eyebrow"><span className="eyebrow-dot" /> A little closer to what’s next</div>
        <h1>Make work<br />feel like <em>your</em> thing.</h1>
        <p className="hero-lede">Good work starts with the right connection. Find a role that fits your ambition, or the person who brings your next idea to life.</p>
        <div className="hero-actions"><button className="button button-green" onClick={() => onAuth('signup', 'applier')}>Find opportunities <ArrowRight size={17} /></button><button className="button button-outline" onClick={() => onAuth('signup', 'company')}>I’m hiring <ArrowDownRight size={16} /></button></div>
        <div className="hero-proof"><div className="avatar-stack"><span>J</span><span>M</span><span>A</span><span>+</span></div><div><strong>Good things start here</strong><small>For people and the teams they build</small></div></div>
      </div>
      <div className="hero-visual" role="img" aria-label="A creative team talking around a table">
        <div className="photo-shade" />
        <div className="visual-note"><span className="note-icon"><Sparkles size={16} /></span><span><strong>More than a match</strong><small>A place to find your people</small></span><ArrowUpRightIcon /></div>
        <div className="visual-index">01 <span /> 03</div>
      </div>
      <div className="hero-side-note"><span>01 / PEOPLE FIRST</span><p>A better way to move<br />your career forward.</p></div>
    </section>
    <section className="ticker" id="opportunity"><div className="ticker-label">A world of possibility</div><div className="ticker-items"><span>Early careers</span><i /> <span>Thoughtful teams</span><i /> <span>Real opportunity</span><i /> <span>What’s next?</span></div></section>
    <section className="how-section" id="how"><div className="section-heading"><div><span className="eyebrow">A better kind of beginning</span><h2>Find your place<br />in the <em>picture.</em></h2></div><p>Whether you’re starting out or building something great, JobSphere helps the right people find each other.</p></div><div className="path-grid">{roles.map((role, index) => <button key={role.id} className={`path-item path-${role.id}`} onClick={() => onAuth('signup', role.id)}><span className="path-number">0{index + 1}</span><role.icon size={24} /><span className="path-title">{role.id === 'applier' ? 'Find a role that feels right.' : 'Build a team that clicks.'}</span><span className="path-description">{role.id === 'applier' ? 'Discover jobs and internships shaped around your next step.' : 'Meet motivated people ready to make an impact.'}</span><span className="path-link">{role.id === 'applier' ? 'Explore opportunities' : 'Find your next hire'} <ArrowRight size={16} /></span></button>)}</div></section>
    <footer className="site-footer"><Brand onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })} /><span>Make your next move a good one.</span><small>© 2026 JobSphere</small></footer>
  </main>;
}

function ArrowUpRightIcon() { return <ArrowRight size={17} className="note-arrow" />; }

/* ---------- Password & verification helpers ---------- */

function PasswordInput({ wrapClassName = 'password-field', icon = null, ...props }) {
  const [visible, setVisible] = useState(false);
  return <div className={`${wrapClassName} has-eye`}>
    {icon}
    <input {...props} type={visible ? 'text' : 'password'} />
    <button type="button" className="eye-toggle" onClick={() => setVisible(current => !current)} aria-label={visible ? 'Hide password' : 'Show password'} aria-pressed={visible} title={visible ? 'Hide password' : 'Show password'}>{visible ? <EyeOff size={16} /> : <Eye size={16} />}</button>
  </div>;
}

// Sri Lankan mobile number input: fixed +94 prefix, 9 digits starting with 7.
function PhoneInput({ name, defaultValue = '', wrapClassName = 'phone-field', id, required = false, onValueChange }) {
  const [digits, setDigits] = useState(() => (defaultValue || '').replace(/^\+94/, ''));
  function change(event) {
    let value = event.target.value.replace(/\D/g, '');
    if (value.startsWith('94') && value.length > 9) value = value.slice(2);
    if (value.startsWith('0')) value = value.slice(1);
    value = value.slice(0, 9);
    setDigits(value);
    onValueChange?.(value ? `+94${value}` : '');
  }
  return <div className={wrapClassName}>
    <span className="phone-prefix" aria-hidden="true"><Phone size={15} />+94</span>
    <input id={id} value={digits} onChange={change} inputMode="numeric" autoComplete="tel-national" placeholder="71 234 5678" pattern="7[0-9]{8}" title="Sri Lankan mobile number: 9 digits starting with 7, e.g. 712345678" required={required} aria-label="Mobile number without the +94 country code" />
    {name && <input type="hidden" name={name} value={digits ? `+94${digits}` : ''} />}
  </div>;
}

function useCountdown() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (seconds <= 0) return undefined;
    const timer = setTimeout(() => setSeconds(current => current - 1), 1000);
    return () => clearTimeout(timer);
  }, [seconds]);
  return [seconds, setSeconds];
}

function CodeInput(props) {
  return <input className="code-input" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength="6" placeholder="••••••" title="The 6-digit code we sent you" required {...props} onChange={event => { event.target.value = event.target.value.replace(/\D/g, '').slice(0, 6); props.onChange?.(event); }} />;
}

function ForgotPassword({ onBack, onDone }) {
  const [step, setStep] = useState('request');
  const [channel, setChannel] = useState('email');
  const [identifier, setIdentifier] = useState('');
  const [sentTo, setSentTo] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useCountdown();

  async function sendCode(value) {
    setError(''); setBusy(true);
    try {
      const result = await request('/api/auth/password-reset/request', { channel, identifier: value });
      setIdentifier(value);
      setSentTo(result.destination);
      setResendIn(result.resend_after || 60);
      setStep('verify');
    } catch (requestError) { setError(requestError.message); } finally { setBusy(false); }
  }

  function submitRequest(event) {
    event.preventDefault();
    const value = new FormData(event.currentTarget).get('identifier');
    if (!value) { setError(channel === 'phone' ? 'Enter your mobile number.' : 'Enter your email address.'); return; }
    sendCode(value);
  }

  async function submitReset(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (values.new_password !== values.confirm_password) { setError('The two passwords don’t match.'); return; }
    setError(''); setBusy(true);
    try {
      const result = await request('/api/auth/password-reset/confirm', { channel, identifier, code: values.code, new_password: values.new_password });
      onDone(result.message, channel === 'email' ? identifier : '');
    } catch (requestError) { setError(requestError.message); } finally { setBusy(false); }
  }

  if (step === 'request') return <>
    <div className="auth-kicker">RESET YOUR PASSWORD</div><h2>Forgot your password?</h2>
    <p className="auth-subtitle">We’ll send a 6-digit verification code to your email or mobile number.</p>
    <div className="role-switch channel-switch" role="tablist" aria-label="Where to send the code">
      {[['email', 'Email', Mail], ['phone', 'Mobile number', Phone]].map(([id, label, Icon]) => <button key={id} type="button" role="tab" aria-selected={channel === id} className={channel === id ? 'role-option selected' : 'role-option'} onClick={() => { setChannel(id); setError(''); }}><Icon size={17} /><span>{label}</span><span className="role-check"><Check size={12} /></span></button>)}
    </div>
    <form className="auth-form" onSubmit={submitRequest} key={channel}>
      {channel === 'email'
        ? <><label className="field-label" htmlFor="reset-email">Email address</label><div className="input-wrap"><Mail size={17} /><input id="reset-email" name="identifier" type="email" placeholder="you@example.com" autoComplete="email" required defaultValue={identifier.includes('@') ? identifier : ''} /></div></>
        : <><label className="field-label" htmlFor="reset-phone">Mobile number</label><PhoneInput id="reset-phone" name="identifier" wrapClassName="input-wrap phone-wrap" required defaultValue={identifier.startsWith('+94') ? identifier : ''} /><p className="field-help">Sri Lankan mobile numbers only (+94).</p></>}
      {error && <div role="alert" className="form-error">{error}</div>}
      <button className="button button-green auth-submit" disabled={busy}>{busy ? 'Sending code…' : 'Send code'} <ArrowRight size={17} /></button>
    </form>
    <p className="auth-switch">Remembered it? <button onClick={onBack}>Back to sign in</button></p>
  </>;

  return <>
    <div className="auth-kicker">CHECK YOUR {channel === 'email' ? 'INBOX' : 'MESSAGES'}</div><h2>Enter your code</h2>
    <p className="auth-subtitle">If an account matches, we sent a 6-digit code to <strong>{sentTo}</strong>. It expires in 10 minutes.</p>
    <form className="auth-form" onSubmit={submitReset}>
      <label className="field-label" htmlFor="reset-code">Verification code</label><div className="input-wrap"><ShieldCheck size={17} /><CodeInput id="reset-code" autoFocus /></div>
      <label className="field-label" htmlFor="reset-new">New password</label><PasswordInput id="reset-new" name="new_password" wrapClassName="input-wrap" icon={<LockKeyhole size={17} />} placeholder="At least 8 characters" minLength={8} autoComplete="new-password" required />
      <label className="field-label" htmlFor="reset-confirm">Confirm new password</label><PasswordInput id="reset-confirm" name="confirm_password" wrapClassName="input-wrap" icon={<LockKeyhole size={17} />} placeholder="Type it again" minLength={8} autoComplete="new-password" required />
      {error && <div role="alert" className="form-error">{error}</div>}
      <button className="button button-green auth-submit" disabled={busy}>{busy ? 'Resetting…' : 'Reset password'} <ArrowRight size={17} /></button>
    </form>
    <p className="auth-switch">Didn’t get it? {resendIn > 0 ? <span className="resend-wait">Resend in {resendIn}s</span> : <button onClick={() => sendCode(identifier)} disabled={busy}>Resend code</button>}</p>
    <p className="auth-switch"><button onClick={() => { setStep('request'); setError(''); }}>Use a different {channel === 'email' ? 'email' : 'number'}</button> · <button onClick={onBack}>Back to sign in</button></p>
  </>;
}

function maskEmail(email) {
  const [name, domain] = (email || '').split('@');
  return domain ? `${name.slice(0, 2)}${'*'.repeat(Math.max(1, name.length - 2))}@${domain}` : email;
}
function maskPhone(phone) { return phone ? `${phone.slice(0, 5)} *** ${phone.slice(-4)}` : ''; }
function formatPhone(phone) { return phone ? `+94 ${phone.slice(3, 5)} ${phone.slice(5, 8)} ${phone.slice(8)}` : ''; }

function PhoneSettings({ token, phone, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(event, remove = false) {
    event.preventDefault();
    const form = event.currentTarget.form || event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    if (!values.password) { setError('Enter your password to confirm.'); return; }
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await request('/api/account/phone', { phone: remove ? '' : values.phone, password: values.password }, token, 'PUT');
      onSaved(result.phone); setMessage(result.message); setEditing(false);
    } catch (saveError) { setError(saveError.message); } finally { setBusy(false); }
  }
  return <section className="settings-box"><div className="settings-box-head"><div><h2>Mobile number</h2><p>Used to send verification codes by SMS. Sri Lankan numbers (+94) only.</p></div><Phone size={18} /></div>
    {message && <div className="success-notice" role="status"><Check size={16} />{message}</div>}
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    {editing ? <form className="settings-password-form phone-form" onSubmit={save}>
      <label>Mobile number<PhoneInput name="phone" defaultValue={phone} required /></label>
      <label>Confirm with your password<PasswordInput name="password" autoComplete="current-password" required /></label>
      <div className="form-actions-row"><button className="button button-outline small-action" disabled={busy}>{busy ? 'Saving…' : 'Save number'}</button>{phone && <button type="button" className="text-button danger-text" disabled={busy} onClick={event => save(event, true)}>Remove number</button>}<button type="button" className="text-button" onClick={() => { setEditing(false); setError(''); }}>Cancel</button></div>
    </form> : <div className="setting-field"><span>{phone ? formatPhone(phone) : 'No mobile number added'}</span><button className="more-button" onClick={() => { setEditing(true); setMessage(''); }}>{phone ? 'Change' : 'Add number'} <ArrowRight size={14} /></button></div>}
  </section>;
}

function ChangePassword({ token, email, phone, onChanged }) {
  const [step, setStep] = useState('send');
  const [channel, setChannel] = useState('email');
  const [sentTo, setSentTo] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendIn, setResendIn] = useCountdown();
  async function sendCode() {
    setBusy(true); setError('');
    try {
      const result = await request('/api/account/password/code', { channel }, token);
      setSentTo(result.destination); setResendIn(result.resend_after || 60); setStep('verify');
    } catch (sendError) { setError(sendError.message); } finally { setBusy(false); }
  }
  async function submit(event) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget).entries());
    if (values.new_password !== values.confirm_password) { setError('The two new passwords don’t match.'); return; }
    setBusy(true); setError('');
    try {
      const result = await request('/api/account/password', { code: values.code, current_password: values.current_password, new_password: values.new_password }, token, 'PUT');
      setMessage(result.message); event.currentTarget?.reset?.();
      window.setTimeout(onChanged, 1800);
    } catch (changeError) { setError(changeError.message); } finally { setBusy(false); }
  }
  return <section className="settings-box security-box"><div className="settings-box-head"><div><h2>Change password</h2><p>For your security, we’ll send a verification code before changing your password.</p></div><LockKeyhole size={18} /></div>
    {message && <div className="success-notice" role="status"><Check size={16} />{message}</div>}
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    {step === 'send' ? <div className="code-channel">
      <span className="code-channel-label">Send the code to</span>
      <label className="check-option"><input type="radio" name="code-channel" checked={channel === 'email'} onChange={() => setChannel('email')} />Email · {maskEmail(email)}</label>
      <label className={`check-option ${phone ? '' : 'disabled'}`}><input type="radio" name="code-channel" checked={channel === 'phone'} disabled={!phone} onChange={() => setChannel('phone')} />{phone ? `SMS · ${maskPhone(phone)}` : 'SMS · add a mobile number first'}</label>
      <button className="button button-outline small-action" onClick={sendCode} disabled={busy}>{busy ? 'Sending…' : 'Send code'}</button>
    </div> : <form className="settings-password-form change-password-form" onSubmit={submit}>
      <p className="form-full code-sent-note">We sent a 6-digit code to <strong>{sentTo}</strong>. {resendIn > 0 ? <span className="resend-wait">Resend in {resendIn}s</span> : <button type="button" className="link-button" onClick={sendCode} disabled={busy}>Resend code</button>} · <button type="button" className="link-button" onClick={() => { setStep('send'); setError(''); }}>Change where it’s sent</button></p>
      <label>Verification code<CodeInput /></label>
      <label>Current password<PasswordInput name="current_password" autoComplete="current-password" required /></label>
      <label>New password<PasswordInput name="new_password" minLength={8} autoComplete="new-password" required placeholder="At least 8 characters" /></label>
      <label>Confirm new password<PasswordInput name="confirm_password" minLength={8} autoComplete="new-password" required /></label>
      <button className="button button-outline small-action" disabled={busy}>{busy ? 'Updating…' : 'Update password'}</button>
    </form>}
  </section>;
}

function AuthPage({ mode, initialRole, onBack, onSuccess, onModeChange }) {
  const signup = mode === 'signup';
  const forgot = mode === 'forgot';
  const [role, setRole] = useState(initialRole || 'applier');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [prefillEmail, setPrefillEmail] = useState('');
  useEffect(() => { setRole(initialRole || 'applier'); setError(''); }, [mode, initialRole]);

  async function submit(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    if (signup) payload.role = role;
    if (!payload.phone) delete payload.phone;
    try {
      const result = await request(`/api/auth/${signup ? 'signup' : 'login'}`, payload);
      onSuccess(result);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return <main className="auth-page">
    <aside className="auth-art"><button className="back-home" onClick={onBack}><ArrowLeft size={17} /> Back to JobSphere</button><div className="auth-art-content"><div className="auth-stamp"><Sparkles size={15} /> YOUR NEXT CHAPTER</div><h1>There’s a place<br />for <em>what’s next.</em></h1><p>Make meaningful connections. Find the work, and the people, that move you forward.</p><div className="auth-quote"><span>“</span><p>Big things begin with one good connection.</p></div></div><div className="auth-art-footer"><span>People first. Always.</span><span>JOBSPHERE / 2026</span></div></aside>
    <section className="auth-panel"><div className="auth-panel-top"><Brand onClick={onBack} /><button className="icon-button auth-close" aria-label="Return home" onClick={onBack}><X size={20} /></button></div><div className="auth-form-wrap">{forgot ? <ForgotPassword onBack={() => { setError(''); onModeChange('login'); }} onDone={(doneMessage, email) => { setNotice(doneMessage); setPrefillEmail(email); onModeChange('login'); }} /> : <><div className="auth-kicker">{signup ? 'A GOOD PLACE TO BEGIN' : 'WELCOME BACK'}</div><h2>{signup ? 'Create your account' : 'Good to see you again.'}</h2><p className="auth-subtitle">{signup ? 'Choose your path and let’s get you started.' : 'Sign in to pick up where you left off.'}</p>
      {signup && <div className="role-switch" role="tablist" aria-label="Choose account type">{roles.map((item) => <button key={item.id} role="tab" aria-selected={role === item.id} className={role === item.id ? 'role-option selected' : 'role-option'} onClick={() => { setRole(item.id); setError(''); }}><item.icon size={17} /><span>{item.id === 'applier' ? 'I’m looking' : 'I’m hiring'}</span><span className="role-check"><Check size={12} /></span></button>)}</div>}
      <form className="auth-form" onSubmit={submit}>
        {signup && <><label className="field-label" htmlFor="name">{role === 'company' ? 'Your name' : 'Full name'}</label><div className="input-wrap"><Users size={17} /><input id="name" name="name" placeholder="e.g. Alex Morgan" required minLength="2" autoComplete="name" /></div>{role === 'company' && <><label className="field-label" htmlFor="company_name">Company name</label><div className="input-wrap"><Building2 size={17} /><input id="company_name" name="company_name" placeholder="e.g. Northstar Studio" required /></div></>}</>}
        <label className="field-label" htmlFor="email">Email address</label><div className="input-wrap"><Mail size={17} /><input id="email" name="email" type="email" placeholder="you@example.com" autoComplete="email" required defaultValue={prefillEmail} key={prefillEmail} /></div>
        {signup && <><label className="field-label" htmlFor="phone">Mobile number <span className="optional">(optional)</span></label><PhoneInput id="phone" name="phone" wrapClassName="input-wrap phone-wrap" /><p className="field-help">Sri Lankan number (+94). Lets you get password codes by SMS.</p></>}
        <div className="password-label"><label className="field-label" htmlFor="password">Password</label>{!signup && <button type="button" className="forgot-link" onClick={() => { setError(''); setNotice(''); onModeChange('forgot'); }}>Forgot password?</button>}</div><PasswordInput id="password" name="password" wrapClassName="input-wrap" icon={<LockKeyhole size={17} />} placeholder={signup ? 'At least 8 characters' : 'Enter your password'} minLength={signup ? 8 : undefined} autoComplete={signup ? 'new-password' : 'current-password'} required />
        {notice && !signup && <div role="status" className="form-success"><Check size={15} />{notice}</div>}
        {error && <div role="alert" className="form-error">{error}</div>}
        <button className="button button-green auth-submit" disabled={busy}>{busy ? 'Just a moment…' : signup ? 'Create account' : 'Sign in'} <ArrowRight size={17} /></button>
      </form>
      <p className="auth-switch">{signup ? 'Already have an account?' : 'New to JobSphere?'} <button onClick={() => { setError(''); setNotice(''); onModeChange(signup ? 'login' : 'signup'); }}>{signup ? 'Sign in' : 'Create an account'}</button></p>
      <p className="auth-terms">By continuing, you agree to our <button>Terms</button> and <button>Privacy Policy</button>.</p></>}
    </div><div className="auth-panel-foot"><span>Thoughtful work starts here.</span><CircleHelp size={17} /></div></section>
  </main>;
}

const companyNavGroups = [
  { title: 'WORKSPACE', items: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ] },
  { title: 'RECRUITMENT', items: [
    { id: 'jobs', label: 'Job Postings', icon: BriefcaseBusiness },
    { id: 'internships', label: 'Internship Postings', icon: Compass },
    { id: 'applications', label: 'Applications', icon: FileText },
    { id: 'shortlisted', label: 'Shortlisted Candidates', icon: Check },
    { id: 'interviews', label: 'Interviews', icon: CalendarDays },
  ] },
  { title: 'COMPANY MANAGEMENT', items: [
    { id: 'company-profile', label: 'Company Profile', icon: Building2 },
    { id: 'analytics', label: 'Analytics & Reports', icon: ChartNoAxesCombined },
    { id: 'settings', label: 'Settings', icon: Settings },
  ] },
];

const personalNavGroups = [
  { title: 'WORKSPACE', items: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'support-inbox', label: 'Support inbox', icon: Inbox },
    { id: 'settings', label: 'Settings', icon: Settings },
  ] },
];

const applierNavGroups = [
  { title: 'WORKSPACE', items: [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'notifications', label: 'Notifications', icon: Bell },
  ] },
  { title: 'JOB DISCOVERY', items: [
    { id: 'find-jobs', label: 'Find Jobs', icon: Search },
    { id: 'find-internships', label: 'Find Internships', icon: GraduationCap },
    { id: 'recommended', label: 'Recommended Jobs', icon: Star },
    { id: 'saved', label: 'Saved Jobs', icon: Bookmark },
  ] },
  { title: 'MY APPLICATIONS', items: [
    { id: 'my-applications', label: 'My Applications', icon: ClipboardList },
    { id: 'my-interviews', label: 'Interviews', icon: CalendarDays },
  ] },
  { title: 'MY ACCOUNT', items: [
    { id: 'profile', label: 'My Profile', icon: UserRound },
    { id: 'resume', label: 'My Resume / CV', icon: FileUser },
    { id: 'settings', label: 'Settings', icon: Settings },
    { id: 'logout', label: 'Log Out', icon: LogOut },
  ] },
];

/* ---------- Workspace search (topbar magnifier / Ctrl+K) ---------- */

// Scrolls to and briefly highlights the record a search result pointed at.
function useFocusScroll(focusId, ready) {
  useEffect(() => {
    if (!focusId || !ready) return undefined;
    const timer = setTimeout(() => {
      const element = document.querySelector(`[data-focus-id="${CSS.escape(focusId)}"]`);
      if (!element) return;
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
      element.classList.remove('search-hit');
      void element.offsetWidth;
      element.classList.add('search-hit');
    }, 120);
    return () => clearTimeout(timer);
  }, [focusId, ready]);
}

const SEARCH_TYPE_ICONS = { job: BriefcaseBusiness, internship: GraduationCap, application: ClipboardList, candidate: Users, interview: CalendarDays, support: Mail };

function SearchPanel({ token, pages, placeholder, onSelect, onClose }) {
  const [query, setQuery] = useState('');
  const [groups, setGroups] = useState([]);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const debounced = useDebounced(query, 250);
  const listRef = useRef(null);

  useEffect(() => {
    const term = debounced.trim();
    if (!term) { setGroups([]); setLoading(false); return undefined; }
    let cancelled = false;
    setLoading(true);
    request(`/api/search?q=${encodeURIComponent(term)}`, null, token)
      .then(result => { if (!cancelled) setGroups(result.groups || []); })
      .catch(() => { if (!cancelled) setGroups([]); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [debounced, token]);

  const needle = query.trim().toLowerCase();
  const pageMatches = pages.filter(page => !needle || page.label.toLowerCase().includes(needle) || (page.keywords || '').includes(needle)).slice(0, needle ? 5 : 8);
  const allGroups = [
    ...(pageMatches.length ? [{ id: 'pages', label: needle ? 'Pages' : 'Go to', items: pageMatches.map(page => ({ id: `page-${page.id}`, type: 'page', title: page.label, subtitle: page.hint || '', section: page.id, icon: page.icon })) }] : []),
    ...groups,
  ];
  const flat = allGroups.flatMap(group => group.items);
  useEffect(() => { setActive(0); }, [query, groups.length]);
  useEffect(() => { listRef.current?.querySelector('[data-active="true"]')?.scrollIntoView({ block: 'nearest' }); }, [active]);

  function keyDown(event) {
    if (event.key === 'Escape') { event.preventDefault(); onClose(); }
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive(index => Math.min(index + 1, flat.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive(index => Math.max(index - 1, 0)); }
    else if (event.key === 'Enter' && flat[active]) { event.preventDefault(); onSelect(flat[active]); }
  }

  let index = -1;
  return <div className="dialog-backdrop search-backdrop" onMouseDown={onClose}>
    <div className="search-panel" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={event => event.stopPropagation()}>
      <div className="search-panel-input"><Search size={18} /><input autoFocus value={query} onChange={event => setQuery(event.target.value)} onKeyDown={keyDown} placeholder={placeholder} aria-label="Search" role="combobox" aria-expanded="true" aria-controls="search-results" aria-activedescendant={flat[active] ? `search-option-${active}` : undefined} />{loading ? <span className="search-spinner" aria-hidden="true" /> : <kbd>Esc</kbd>}</div>
      <div className="search-results" id="search-results" role="listbox" ref={listRef}>
        {allGroups.map(group => <div className="search-group" key={group.id}>
          <div className="search-group-label">{group.label}</div>
          {group.items.map(item => { index += 1; const position = index; const Icon = item.icon || SEARCH_TYPE_ICONS[item.type] || Search; return <button key={`${group.id}-${item.id}`} id={`search-option-${position}`} role="option" aria-selected={position === active} data-active={position === active} className={`search-result ${position === active ? 'active' : ''}`} onMouseEnter={() => setActive(position)} onClick={() => onSelect(item)}><span className="search-result-icon"><Icon size={16} /></span><span className="search-result-text"><strong>{item.title}</strong>{item.subtitle && <small>{item.subtitle}</small>}</span>{position === active && <ArrowRight size={14} />}</button>; })}
        </div>)}
        {needle && !loading && debounced.trim() === query.trim() && groups.length === 0 && <div className="search-empty">No results for “{query.trim()}”.</div>}
      </div>
      <div className="search-panel-foot"><span><kbd>↑</kbd><kbd>↓</kbd> to move</span><span><kbd>Enter</kbd> to open</span><span><kbd>Ctrl</kbd><kbd>K</kbd> to search anywhere</span></div>
    </div>
  </div>;
}

function Dashboard({ user, section, onNavigate, onLogout }) {
  const setSection = useCallback(next => onNavigate(next), [onNavigate]);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [logoVersion, setLogoVersion] = useState(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchTarget, setSearchTarget] = useState(null);
  useEffect(() => {
    const onKey = event => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  function openSearchResult(item) {
    setSearchOpen(false);
    setMobileMenu(false);
    setSearchTarget(item.type === 'page' ? null : { section: item.section, query: item.query || '', focusId: item.id, nonce: Date.now() });
    setSection(item.section);
  }
  function navigate(target) { setSearchTarget(null); setSection(target); }
  // A search result only applies to the page it was opened on.
  const target = searchTarget?.section === section ? searchTarget : null;
  const token = localStorage.getItem('jobsphere_token');
  const profileSection = user.role === 'company' ? 'company-profile' : user.role === 'applier' ? 'profile' : 'settings';
  const profileLabel = user.role === 'company' ? 'Open company profile' : user.role === 'applier' ? 'Open my profile' : 'Open settings';
  const openProfile = () => { setSection(profileSection); setMobileMenu(false); };
  const roleLabel = user.role === 'admin' ? 'Administrator' : user.role === 'company' ? 'Company' : 'Job seeker';
  const greeting = user.name?.split(' ')[0] || 'there';
  const navGroups = user.role === 'company' ? companyNavGroups : user.role === 'applier' ? applierNavGroups : personalNavGroups;
  const allItems = navGroups.flatMap(group => group.items);
  const activeItem = allItems.find(item => item.id === section);
  const validSections = new Set([...allItems.map(item => item.id).filter(id => id !== 'logout'), 'help']);
  // Unknown or not-allowed addresses (e.g. a company opening #/app/find-jobs) go to the dashboard.
  useEffect(() => { if (!validSections.has(section)) onNavigate('dashboard', { replace: true }); }, [section]);
  useEffect(() => {
    setMobileMenu(false);
    window.scrollTo(0, 0);
    document.title = `JobSphere | ${section === 'help' ? 'Help & support' : activeItem?.label || 'Dashboard'}`;
  }, [section]);
  useEffect(() => {
    request('/api/notifications', null, localStorage.getItem('jobsphere_token'))
      .then(items => setUnreadCount(items.filter(item => !item.read).length))
      .catch(() => setUnreadCount(0));
  }, [user.id, section]);
  return <main className="dashboard-layout">
    <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}><div className="sidebar-brand"><Brand onClick={() => setSection('dashboard')} /><button className="icon-button sidebar-close" onClick={() => setMobileMenu(false)} aria-label="Close menu"><X size={19} /></button></div><div className="workspace-switch"><span className="workspace-icon"><BriefcaseBusiness size={17} /></span><span><strong>JobSphere</strong><small>{roleLabel} workspace</small></span><ChevronDown size={15} /></div><nav className="side-nav grouped-nav">{navGroups.map(group => <div className="side-nav-group" key={group.title}><div className="sidebar-label">{group.title}</div>{group.items.map(item => <button key={item.id} className={`side-link ${section === item.id ? 'active' : ''}`} onClick={() => { if (item.id === 'logout') { onLogout(); return; } navigate(item.id); setMobileMenu(false); }}><item.icon size={18} /><span>{item.label}</span>{item.id === 'notifications' && unreadCount > 0 && <span className="notification-count">{unreadCount}</span>}</button>)}</div>)}</nav><div className="sidebar-bottom"><button className={`side-link help-link ${section === 'help' ? 'active' : ''}`} onClick={() => { setSection('help'); setMobileMenu(false); }}><CircleHelp size={18} /><span>Help & support</span></button>{user.role !== 'applier' && <button className="side-link logout-link" onClick={onLogout}><LogOut size={18} /><span>Log out</span></button>}<button className="profile-row" onClick={openProfile} title={profileLabel} aria-label={profileLabel}><AccountAvatar user={user} token={token} logoVersion={logoVersion} /><span><strong>{user.role === 'company' && user.company_name ? user.company_name : user.name}</strong><small>{user.email}</small></span><ChevronDown size={15} /></button></div></aside>
    {mobileMenu && <button className="sidebar-scrim" onClick={() => setMobileMenu(false)} aria-label="Close navigation" />}
    <section className="dashboard-main"><header className="dashboard-topbar"><button className="icon-button mobile-menu-button" onClick={() => setMobileMenu(true)} aria-label="Open menu"><Menu size={21} /></button><div className="breadcrumbs">Workspace <span>/</span> <strong>{section === 'help' ? 'Help & support' : activeItem?.label || 'Dashboard'}</strong></div><div className="dashboard-tools"><button className="icon-button search-button" aria-label="Search (Ctrl+K)" title="Search (Ctrl+K)" onClick={() => setSearchOpen(true)}><Search size={18} /></button><button className="icon-button notification-button" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`} onClick={() => setSection('notifications')}><Bell size={18} />{unreadCount > 0 && <i />}</button><span className="topbar-divider" /><button className="avatar-button" onClick={openProfile} title={profileLabel} aria-label={profileLabel}><AccountAvatar user={user} token={token} logoVersion={logoVersion} className="top-avatar" /></button></div></header>
      {searchOpen && <SearchPanel token={localStorage.getItem('jobsphere_token')} pages={[...allItems.filter(item => item.id !== 'logout'), { id: 'help', label: 'Help & support', icon: CircleHelp, keywords: 'faq contact support' }]} placeholder={user.role === 'company' ? 'Search postings, candidates, interviews or pages' : user.role === 'applier' ? 'Search jobs, internships, your applications or pages' : 'Search support requests or pages'} onSelect={openSearchResult} onClose={() => setSearchOpen(false)} />}
      <div className="dashboard-content">{section === 'dashboard' ? <DashboardHome user={user} greeting={greeting} roleLabel={roleLabel} onNavigate={setSection} onExplore={() => setSection(user.role === 'company' ? 'jobs' : user.role === 'applier' ? 'recommended' : 'notifications')} /> : section === 'notifications' ? <Notifications token={localStorage.getItem('jobsphere_token')} role={user.role} onUnreadCount={setUnreadCount} onNavigate={target => target && setSection(target)} /> : section === 'support-inbox' && user.role === 'admin' ? <SupportInbox key={target?.nonce || 0} token={localStorage.getItem('jobsphere_token')} initialSearch={target?.query} focusId={target?.focusId} /> : section === 'help' ? <HelpSupport user={user} token={localStorage.getItem('jobsphere_token')} onNavigate={setSection} /> : section === 'settings' ? <SettingsPanel user={user} token={localStorage.getItem('jobsphere_token')} onDelete={onLogout} /> : user.role === 'company' ? <CompanyWorkspace key={target?.nonce || 0} section={section} token={localStorage.getItem('jobsphere_token')} initialSearch={target?.query} focusId={target?.focusId} onLogoChange={() => setLogoVersion(Date.now())} /> : user.role === 'applier' && opportunityViews[section] ? <ApplierOpportunities key={`${section}-${target?.nonce || 0}`} view={section} token={localStorage.getItem('jobsphere_token')} onNavigate={navigate} initialQuery={target?.query} focusId={target?.focusId} /> : user.role === 'applier' && section === 'my-applications' ? <MyApplications key={target?.nonce || 0} token={localStorage.getItem('jobsphere_token')} focusId={target?.focusId} /> : user.role === 'applier' && section === 'my-interviews' ? <MyInterviews key={target?.nonce || 0} token={localStorage.getItem('jobsphere_token')} /> : user.role === 'applier' && section === 'profile' ? <MyProfile user={user} token={localStorage.getItem('jobsphere_token')} photoVersion={logoVersion} onPhotoChange={() => setLogoVersion(Date.now())} onEditResume={() => setSection('resume')} /> : user.role === 'applier' && section === 'resume' ? <MyResume token={localStorage.getItem('jobsphere_token')} /> : <SettingsPanel user={user} token={localStorage.getItem('jobsphere_token')} onDelete={onLogout} />}</div>
    </section>
  </main>;
}

function DashboardHome({ user, greeting, roleLabel, onExplore, onNavigate }) {
  const company = user.role === 'company';
  const admin = user.role === 'admin';
  const [companySummary, setCompanySummary] = useState(null);
  useEffect(() => {
    if (!company) return;
    const token = localStorage.getItem('jobsphere_token');
    request('/api/company/dashboard', null, token).then(setCompanySummary).catch(() => setCompanySummary({ metrics: {}, activities: [] }));
  }, [company]);
  if (user.role === 'applier') return <SeekerDashboard user={user} greeting={greeting} token={localStorage.getItem('jobsphere_token')} onNavigate={onNavigate} />;

  const cards = admin
    ? [['Total members', '1,284', '+12.8%', Users], ['Open opportunities', '348', '+8.2%', BriefcaseBusiness], ['New this week', '96', '+18.4%', Sparkles]]
    : company
      ? [['Total job posts', companySummary ? companySummary.metrics.total_job_posts || 0 : '…', 'All job listings', BriefcaseBusiness], ['Applications', companySummary ? companySummary.metrics.total_applications || 0 : '…', 'Candidate submissions', Users], ['Active internships', companySummary ? companySummary.metrics.active_internships || 0 : '…', 'Currently accepting applications', Compass], ['Pending interviews', companySummary ? companySummary.metrics.pending_interviews || 0 : '…', 'Upcoming scheduled interviews', CalendarDays]]
      : [['Recommended roles', '24', '+6 new today', Compass], ['Saved opportunities', '08', '2 closing soon', FileText], ['Profile strength', '82%', 'Looking good', Sparkles]];
  const companyActivity = (companySummary?.activities || []).slice(0, 8).map(activity => [
    activity.kind === 'application' ? 'New candidate activity' : activity.kind === 'interview' ? 'Interview update' : 'Posting update',
    activity.message,
    activity.created_at ? new Date(activity.created_at).toLocaleString() : 'Recently',
    activity.kind === 'application' ? 'AP' : activity.kind === 'interview' ? 'IV' : 'JS',
  ]);
  const activity = admin
    ? [['Maya Patel', 'Created a new applier account', '2 min ago', 'MP'], ['Brightside Labs', 'Posted a product design role', '18 min ago', 'BL'], ['Ethan Cole', 'Saved a software internship', '1 hr ago', 'EC']]
    : company
      ? companyActivity
      : [['Product design intern', 'Northstar Studio · Remote', '94% match', 'NS'], ['Junior frontend developer', 'Brightside Labs · Hybrid', '88% match', 'BL'], ['Content & community intern', 'Goodside Collective · Remote', '85% match', 'GC']];

  return <><div className="welcome-row"><div><div className="auth-kicker">{roleLabel.toUpperCase()} WORKSPACE</div><h1>Good morning, {greeting}<span className="heading-period">.</span></h1><p>{admin ? 'Here’s what’s happening across JobSphere today.' : company ? 'Your next great teammate could be one search away.' : 'A few possibilities picked just for you.'}</p></div><button className="button button-dark dashboard-cta" onClick={onExplore}>{admin ? 'Manage members' : company ? 'Post a new role' : 'Explore matches'} <ArrowRight size={16} /></button></div><div className={`metric-grid ${company ? 'metric-grid-company' : ''}`}>{cards.map(([label, value, note, Icon]) => <div className="metric" key={label}><div className="metric-top"><span>{label}</span><Icon size={18} /></div><strong>{value}</strong><small>{company ? null : <span className="metric-trend"><ArrowDownRight size={13} /></span>}{note}</small></div>)}</div><div className="dashboard-lower"><section className="activity-panel"><div className="panel-heading"><div><span className="auth-kicker">YOUR OVERVIEW</span><h2>{admin ? 'Platform activity' : company ? 'Recent activities' : 'Picked for you'}</h2></div><button className="more-button" onClick={onExplore}>View all <ArrowRight size={15} /></button></div>{activity.length ? activity.map(([title, detail, time, initials], index) => <div className="activity-row" key={`${title}-${time}`}><span className={`activity-avatar activity-${index % 3}`}>{initials}</span><span className="activity-text"><strong>{title}</strong><small>{detail}</small></span><span className="activity-time">{time}</span><ArrowRight size={15} className="activity-arrow" /></div>) : <div className="activity-empty">{companySummary ? 'No company activity yet. New applications and hiring updates will appear here.' : 'Loading your latest applications…'}</div>}</section><aside className="tip-panel"><div className="tip-orbit"><Sparkles size={22} /></div><span className="auth-kicker">A SMALL NUDGE</span><h3>{company ? 'Let your team story shine.' : 'Good things happen when you show up.'}</h3><p>{company ? 'Add a little more about your culture to help the right people picture themselves here.' : 'A complete profile helps us find opportunities that feel a little more like you.'}</p><button className="tip-link" onClick={onExplore}>{company ? 'Update company profile' : 'Strengthen your profile'} <ArrowRight size={15} /></button><span className="tip-decoration">J.</span></aside></div></>;
}

// Monthly salary ranges for job postings (Sri Lankan rupees).
const SALARY_RANGES = [
  'Below LKR 50,000',
  'LKR 50,000 - 100,000',
  'LKR 100,000 - 150,000',
  'LKR 150,000 - 250,000',
  'LKR 250,000 - 400,000',
  'LKR 400,000 - 600,000',
  'Above LKR 600,000',
  'Negotiable',
];

// Monthly internship allowance ranges (Sri Lankan rupees).
const ALLOWANCE_RANGES = [
  'Unpaid',
  'Below LKR 15,000',
  'LKR 15,000 - 25,000',
  'LKR 25,000 - 40,000',
  'LKR 40,000 - 60,000',
  'LKR 60,000 - 100,000',
  'Above LKR 100,000',
  'Negotiable',
];

function SavedDialog({ dialog, onClose, onAnother }) {
  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return <div className="dialog-backdrop" onClick={onClose}>
    <div className="saved-dialog" role="dialog" aria-modal="true" aria-labelledby="saved-dialog-title" onClick={event => event.stopPropagation()}>
      <span className={`saved-dialog-icon ${dialog.tone || ''}`}><Check size={22} /></span>
      <h2 id="saved-dialog-title">{dialog.title}</h2>
      <p>{dialog.message}</p>
      {dialog.details?.length > 0 && <dl className="saved-dialog-details">{dialog.details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>}
      <div className="saved-dialog-actions"><button className="button button-green" onClick={onClose} autoFocus>Done</button>{onAnother && <button className="button button-outline" onClick={onAnother}>Add another</button>}</div>
    </div>
  </div>;
}

// Applicant's profile photo as seen by a company, via one of that company's applications.
function CandidateAvatar({ token, applicationId, name, hasPhoto, className = '' }) {
  const photoUrl = useAuthImage(`/api/company/applications/${applicationId}/photo`, token, 0, Boolean(hasPhoto && applicationId));
  return <span className={`candidate-avatar ${photoUrl ? 'has-photo' : ''} ${className}`}>{photoUrl ? <img src={photoUrl} alt={`${name || 'Applicant'}'s profile photo`} /> : (name || 'A').slice(0, 1).toUpperCase()}</span>;
}

function CompanyWorkspace({ section, token, onLogoChange, initialSearch = '', focusId }) {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [profile, setProfile] = useState(null);
  const [selectedApplication, setSelectedApplication] = useState(null);
  const [editingPosting, setEditingPosting] = useState(null);
  const [applicationStatus, setApplicationStatus] = useState('');
  const [applicationSearch, setApplicationSearch] = useState(section === 'applications' ? initialSearch || '' : '');
  const [compareCandidates, setCompareCandidates] = useState([]);
  const [refresh, setRefresh] = useState(0);
  const [savedDialog, setSavedDialog] = useState(null);
  useFocusScroll(focusId, !loading);

  const endpoints = {
    jobs: '/api/company/postings?kind=job',
    internships: '/api/company/postings?kind=internship',
    applications: '/api/company/applications',
    shortlisted: '/api/company/applications',
    interviews: '/api/company/interviews',
    'company-profile': '/api/company/profile',
    analytics: '/api/company/analytics',
  };

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const query = new URLSearchParams();
    if (section === 'applications' && applicationStatus) query.set('status', applicationStatus);
    if (section === 'applications' && applicationSearch.trim()) query.set('search', applicationSearch.trim());
    const endpoint = query.size ? `${endpoints[section]}?${query.toString()}` : endpoints[section];
    request(endpoint, null, token).then(result => {
      if (!active) return;
      if (section === 'company-profile') setProfile(result);
      else setData(result);
    }).catch(loadError => { if (active) setError(loadError.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [section, token, refresh, applicationStatus, applicationSearch]);

  async function mutate(path, body, method = 'POST') {
    setError('');
    setNotice('');
    try {
      const result = await request(path, body, token, method);
      setNotice(result.message || 'Changes saved.');
      setRefresh(value => value + 1);
      return result;
    } catch (actionError) {
      setError(actionError.message);
      return null;
    }
  }

  const sectionTitles = {
    jobs: ['JOB RECRUITMENT', 'Job postings'],
    internships: ['EARLY CAREERS', 'Internship postings'],
    applications: ['CANDIDATE PIPELINE', 'Applications'],
    shortlisted: ['CANDIDATE PIPELINE', 'Shortlisted candidates'],
    interviews: ['MEET YOUR CANDIDATES', 'Interviews'],
    'company-profile': ['COMPANY MANAGEMENT', 'Company profile'],
    analytics: ['COMPANY MANAGEMENT', 'Analytics & reports'],
  };
  const [eyebrow, title] = sectionTitles[section] || ['', ''];
  const applicationRecords = Array.isArray(data) ? data : [];
  const visibleApplications = section === 'shortlisted' ? applicationRecords.filter(item => item.status === 'shortlisted' || item.status === 'interview') : applicationRecords;
  const comparedApplications = visibleApplications.filter(item => compareCandidates.includes(item.id));

  function toggleCandidateComparison(application) {
    setCompareCandidates(current => current.includes(application.id)
      ? current.filter(id => id !== application.id)
      : current.length < 3 ? [...current, application.id] : current);
  }

  async function submitPosting(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    values.kind = section === 'jobs' ? 'job' : 'internship';
    // Only some forms have a skills field; leave skills untouched when it's absent.
    if (typeof values.skills === 'string') values.skills = values.skills.split(',').map(skill => skill.trim()).filter(Boolean);
    else delete values.skills;
    const nextStatus = values.status;
    delete values.status;
    const kindLabel = values.kind === 'job' ? 'Job' : 'Internship';
    const statusLabels = { draft: 'Draft', active: 'Published', paused: 'Paused', closed: 'Closed' };
    const details = [['Role', values.title], ['Location', values.location], ['Type', values.employment_type]];
    if (values.compensation) details.push(['Salary', values.compensation]);
    if (values.duration) details.push(['Duration', values.duration]);
    if (values.allowance) details.push(['Allowance', values.allowance]);
    details.push(['Status', statusLabels[nextStatus] || nextStatus]);
    if (editingPosting) {
      const result = await mutate(`/api/company/postings/${editingPosting.id}`, values, 'PUT');
      if (!result) return;
      if (nextStatus !== editingPosting.status && !(await mutate(`/api/company/postings/${editingPosting.id}/status?status_value=${nextStatus}`, null, 'PATCH'))) return;
      setSavedDialog({ title: 'Changes saved', message: `Your changes to “${values.title}” have been saved.`, details });
    } else {
      values.status = nextStatus;
      const result = await mutate('/api/company/postings', values);
      if (!result) return;
      setSavedDialog(nextStatus === 'active'
        ? { title: `${kindLabel} posting published`, message: `“${values.title}” is now live. Job seekers can find it and apply, and candidates who match will get a job alert.`, details, isNew: true }
        : { title: 'Saved as a draft', message: `“${values.title}” has been saved but isn’t visible to job seekers yet. Change its status to Published when you’re ready.`, details, isNew: true, tone: 'draft' });
    }
    setNotice('');
    setEditingPosting(null);
    setShowForm(false);
  }

  return <div className="company-page">
    <div className="company-page-heading"><div><div className="auth-kicker">{eyebrow}</div><h1>{title}<span className="heading-period">.</span></h1><p className="page-lede">{section === 'company-profile' ? 'Share your story and keep your company details current.' : section === 'analytics' ? 'A live view of your hiring activity.' : 'Manage your hiring activity from one place.'}</p></div>{['jobs', 'internships'].includes(section) && <button className="button button-dark dashboard-cta" onClick={() => { setEditingPosting(null); setShowForm(!showForm); }}>{showForm ? 'Close form' : 'Create posting'} <ArrowRight size={15} /></button>}</div>
    {notice && <div className="success-notice" role="status"><Check size={16} />{notice}</div>}
    {savedDialog && <SavedDialog dialog={savedDialog} onClose={() => setSavedDialog(null)} onAnother={savedDialog.isNew ? () => { setSavedDialog(null); setEditingPosting(null); setShowForm(true); } : null} />}
    {error && <div className="form-error company-error" role="alert">{error}</div>}
    {loading ? <div className="workspace-loading">Loading your workspace…</div> : null}
    {!loading && ['jobs', 'internships'].includes(section) && <>
      {showForm && <form className="workspace-form posting-form" onSubmit={submitPosting}>
        <div className="form-grid"><label>Role title<input name="title" required minLength="3" defaultValue={editingPosting?.title || ''} placeholder={section === 'jobs' ? 'e.g. Product Designer' : 'e.g. Software Engineering Intern'} /></label><label>Location<input name="location" required defaultValue={editingPosting?.location || ''} placeholder="City or Remote" /></label><label>Employment type<select name="employment_type" defaultValue={editingPosting?.employment_type || 'Full-time'}><option>Full-time</option><option>Part-time</option><option>Contract</option><option>Remote</option></select></label>{section === 'jobs' ? <><label>Compensation (monthly)<select name="compensation" defaultValue={editingPosting?.compensation || ''}><option value="">Not specified</option>{SALARY_RANGES.map(range => <option key={range} value={range}>{range}</option>)}{editingPosting?.compensation && !SALARY_RANGES.includes(editingPosting.compensation) && <option value={editingPosting.compensation}>{editingPosting.compensation}</option>}</select></label><label>Required skills<input name="skills" defaultValue={(editingPosting?.skills || []).join(', ')} placeholder="React, SQL, communication" /></label></> : <><label>Duration<input name="duration" defaultValue={editingPosting?.duration || ''} placeholder="e.g. 12 weeks" required /></label><label>Allowance / stipend (monthly)<select name="allowance" defaultValue={editingPosting?.allowance || ''}><option value="">Not specified</option>{ALLOWANCE_RANGES.map(range => <option key={range} value={range}>{range}</option>)}{editingPosting?.allowance && !ALLOWANCE_RANGES.includes(editingPosting.allowance) && <option value={editingPosting.allowance}>{editingPosting.allowance}</option>}</select></label><label>Required skills<input name="skills" defaultValue={(editingPosting?.skills || []).join(', ')} placeholder="React, communication, research" /></label><label>Eligibility<input name="eligibility" defaultValue={editingPosting?.eligibility || ''} placeholder="e.g. Current undergraduate students" /></label></>}<label>Status<select name="status" defaultValue={editingPosting?.status || 'draft'}><option value="draft">Save as draft</option><option value="active">Publish now</option><option value="paused">Paused</option><option value="closed">Closed</option></select></label><label className="form-full">Role description<textarea name="description" required minLength="20" rows="4" defaultValue={editingPosting?.description || ''} placeholder="Describe the role, responsibilities, and what makes your team a good place to work." /></label></div><div className="posting-form-actions"><button className="button button-green" disabled={loading}>{editingPosting ? 'Save changes' : 'Save posting'} <Check size={16} /></button><button type="button" className="button button-outline" onClick={() => { setEditingPosting(null); setShowForm(false); }}>Cancel</button></div></form>}
      <div className="record-list">{data.length ? data.map(item => <article className="record-card" key={item.id} data-focus-id={item.id}><span className="record-icon"><BriefcaseBusiness size={18} /></span><div className="record-main"><div className="record-title-line"><h2>{item.title}</h2><span className={`status-pill status-${item.status}`}>{item.status}</span></div><p>{item.location} · {item.employment_type}{item.compensation ? ` · ${item.compensation}` : ''}{item.allowance ? ` · ${item.allowance}` : ''}{item.duration ? ` · ${item.duration}` : ''}</p>{section === 'internships' && <><small>Skills: {item.skills?.length ? item.skills.join(', ') : 'Not specified'}</small><small>Eligibility: {item.eligibility || 'Not specified'}</small></>}<small>Posted {new Date(item.created_at).toLocaleDateString()}</small></div><div className="record-actions"><select aria-label={`Change status for ${item.title}`} value={item.status} onChange={event => mutate(`/api/company/postings/${item.id}/status?status_value=${event.target.value}`, null, 'PATCH')}><option value="draft">Draft</option><option value="active">Published</option><option value="paused">Paused</option><option value="closed">Closed</option></select><button className="icon-button" title="Edit posting" aria-label={`Edit ${item.title}`} onClick={() => { setEditingPosting(item); setShowForm(true); }}><Pencil size={15} /></button><button className="icon-button danger-icon" title="Delete posting" aria-label={`Delete ${item.title}`} onClick={() => window.confirm(`Delete “${item.title}”? Associated applications and interviews will also be removed.`) && mutate(`/api/company/postings/${item.id}`, null, 'DELETE')}><Trash2 size={16} /></button></div></article>) : <EmptyState title="No postings yet" copy="Create your first role to start meeting candidates." />}</div>
    </>}
    {!loading && ['applications', 'shortlisted'].includes(section) && <>
      {section === 'applications' && <div className="application-filters"><label><Search size={16} /><input value={applicationSearch} onChange={event => setApplicationSearch(event.target.value)} placeholder="Search candidates or roles" /></label><select aria-label="Filter applications by status" value={applicationStatus} onChange={event => setApplicationStatus(event.target.value)}><option value="">All statuses</option><option value="new">New</option><option value="reviewing">Reviewing</option><option value="shortlisted">Shortlisted</option><option value="interview">Interview</option><option value="rejected">Rejected</option></select></div>}
      {section === 'shortlisted' && <div className="compare-hint">Select up to three candidates to compare their qualifications side by side.</div>}
      <div className="record-list">{visibleApplications.length ? visibleApplications.map(item => <article className="record-card candidate-card" key={item.id} data-focus-id={item.id}>{section === 'shortlisted' && <label className="compare-select" title="Add candidate to comparison"><input type="checkbox" checked={compareCandidates.includes(item.id)} onChange={() => toggleCandidateComparison(item)} /><span /></label>}<CandidateAvatar token={token} applicationId={item.id} name={item.applicant_name} hasPhoto={item.has_photo} /><div className="record-main"><div className="record-title-line"><h2>{item.applicant_name || 'Applicant'}</h2><span className={`status-pill status-${item.status}`}>{item.status}</span></div><p>{item.posting_title || 'Job application'} · {item.applicant_email || 'Email not provided'}</p><small>Applied {item.created_at ? new Date(item.created_at).toLocaleDateString() : 'recently'}{item.education ? ` · ${item.education}` : ''}</small>{item.skills?.length > 0 && <small>Skills: {item.skills.join(', ')}</small>}{item.experience && <small>Experience: {item.experience}</small>}</div><div className="record-actions"><select aria-label={`Update ${item.applicant_name || 'candidate'} status`} value={item.status} onChange={event => mutate(`/api/company/applications/${item.id}`, { status: event.target.value }, 'PATCH')}><option value="new">New</option><option value="reviewing">Reviewing</option><option value="shortlisted">Shortlisted</option><option value="interview">Interview</option><option value="rejected">Rejected</option></select>{item.has_cv && <button className="icon-button" title="Download CV" aria-label={`Download CV for ${item.applicant_name}`} onClick={() => downloadFile(`/api/company/applications/${item.id}/cv`, token, `${item.applicant_name || 'candidate'}-cv`).catch(downloadError => setError(downloadError.message))}><Download size={16} /></button>}<button className="button button-outline small-action" onClick={() => setSelectedApplication(selectedApplication === item.id ? null : item.id)}>Schedule interview</button></div>{selectedApplication === item.id && <form className="interview-inline" onSubmit={async event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries()); values.scheduled_at = new Date(values.scheduled_at).toISOString(); const result = await mutate(`/api/company/applications/${item.id}/interviews`, values); if (result) setSelectedApplication(null); }}><label>Date & time<input name="scheduled_at" type="datetime-local" required /></label><label>Format<select name="format"><option>Video call</option><option>In person</option><option>Phone</option></select></label><label>Notes<input name="notes" placeholder="Optional details for the candidate" /></label><button className="button button-green small-action">Confirm interview</button></form>}</article>) : <EmptyState title={section === 'shortlisted' ? 'No shortlisted candidates' : 'No applications found'} copy={section === 'shortlisted' ? 'Move an applicant to shortlisted to review candidates here.' : 'Applications that match your filters will appear here.'} />}</div>
      {section === 'shortlisted' && compareCandidates.length > 0 && <section className="candidate-comparison"><div className="panel-heading"><div><span className="auth-kicker">SIDE-BY-SIDE REVIEW</span><h2>Candidate comparison</h2></div><button className="text-button" onClick={() => setCompareCandidates([])}>Clear</button></div><div className="comparison-scroll"><table><tbody><tr><th>Candidate</th>{comparedApplications.map(candidate => <td key={candidate.id}><span className="compare-candidate"><CandidateAvatar token={token} applicationId={candidate.id} name={candidate.applicant_name} hasPhoto={candidate.has_photo} />{candidate.applicant_name}</span></td>)}</tr><tr><th>Applied role</th>{comparedApplications.map(candidate => <td key={candidate.id}>{candidate.posting_title || 'Role'}</td>)}</tr><tr><th>Education</th>{comparedApplications.map(candidate => <td key={candidate.id}>{candidate.education || 'Not provided'}</td>)}</tr><tr><th>Skills</th>{comparedApplications.map(candidate => <td key={candidate.id}>{candidate.skills?.join(', ') || 'Not provided'}</td>)}</tr><tr><th>Experience</th>{comparedApplications.map(candidate => <td key={candidate.id}>{candidate.experience || 'Not provided'}</td>)}</tr><tr><th>CV</th>{comparedApplications.map(candidate => <td key={candidate.id}>{candidate.has_cv ? <button className="more-button" onClick={() => downloadFile(`/api/company/applications/${candidate.id}/cv`, token, `${candidate.applicant_name}-cv`).catch(downloadError => setError(downloadError.message))}>Download <Download size={14} /></button> : 'Not attached'}</td>)}</tr></tbody></table></div></section>}
    </>}
    {!loading && section === 'interviews' && <div className="record-list">{data.length ? data.map(item => <article className="record-card interview-card" key={item.id} data-focus-id={item.id}><CandidateAvatar token={token} applicationId={item.application_id} name={item.applicant_name} hasPhoto={item.has_photo} /><div className="record-main"><h2>{item.applicant_name || 'Candidate interview'}</h2><p>{new Date(item.scheduled_at).toLocaleString()} · {item.format}</p><small>{item.notes || 'No interview notes'}</small>{item.feedback && <small>Feedback: {item.feedback}</small>}</div><form className="interview-update" onSubmit={event => { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries()); mutate(`/api/company/interviews/${item.id}`, values, 'PATCH'); }}><select name="status" aria-label={`Interview status for ${item.applicant_name}`} defaultValue={item.status}><option value="scheduled">Scheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="no_show">No show</option></select><input name="feedback" defaultValue={item.feedback || ''} placeholder="Interview feedback" aria-label="Interview feedback" /><button className="button button-outline small-action">Save update</button></form></article>) : <EmptyState title="No interviews scheduled" copy="Schedule an interview from an application to manage its status and feedback here." />}</div>}
    {!loading && section === 'company-profile' && profile && <form className="workspace-form profile-form" onSubmit={async event => { event.preventDefault(); const form = event.currentTarget; const values = Object.fromEntries(new FormData(form).entries()); const result = await mutate('/api/company/profile', values, 'PUT'); if (result) setProfile(current => ({ ...current, ...values })); }}>
      <div className="profile-form-heading"><AuthenticatedCompanyLogo token={token} version={profile.logo_version} /><div><h2>{profile.company_name}</h2><p>{profile.email}</p></div><label className="logo-upload-button"><ImagePlus size={16} /> Change logo<input type="file" accept="image/png,image/jpeg,image/webp" onChange={async event => { const file = event.target.files?.[0]; if (!file) return; if (file.size > 5 * 1024 * 1024) { setError('Logo must be 5 MB or smaller.'); return; } const upload = new FormData(); upload.append('file', file); try { const response = await fetch(`${API_URL}/api/company/logo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: upload }); const result = await response.json().catch(() => ({})); if (!response.ok) throw new Error(result.detail || 'Logo upload failed.'); setProfile(current => ({ ...current, logo_version: Date.now() })); onLogoChange?.(); setNotice(result.message); setError(''); } catch (uploadError) { setError(uploadError.message); } event.target.value = ''; }} /></label></div>
      <div className="form-grid"><label>Contact name<input name="name" defaultValue={profile.name} required /></label><label>Company name<input name="company_name" defaultValue={profile.company_name} required /></label><label>Industry<input name="industry" defaultValue={profile.industry} placeholder="e.g. Software & technology" /></label><label>Website<input name="website" defaultValue={profile.website} placeholder="https://yourcompany.com" /></label><label>Location<input name="location" defaultValue={profile.location} placeholder="City, country or remote" /></label><label>Company size<select name="size" defaultValue={profile.size}><option value="">Select team size</option><option>1-10</option><option>11-50</option><option>51-200</option><option>201-500</option><option>501+</option></select></label><label>Contact email<input name="contact_email" type="email" defaultValue={profile.contact_email} placeholder="e.g. contact@yourcompany.com" /></label><label>Contact phone<input name="contact_phone" type="tel" defaultValue={profile.contact_phone} placeholder="e.g. +1 234 567 8901" /></label><label className="form-full">About your company<textarea name="about" rows="5" defaultValue={profile.about} placeholder="Tell candidates about your mission, culture, and the work you do." /></label></div><button className="button button-green">Save company profile <Check size={16} /></button></form>}
    {!loading && section === 'analytics' && <div className="company-analytics">
      <div className="analytics-grid">{[['Total job posts', data.total_job_posts, BriefcaseBusiness], ['Applications', data.total_applications, Users], ['Active internships', data.active_internships, Compass], ['Pending interviews', data.pending_interviews, CalendarDays]].map(([label, value, Icon]) => <article className="metric analytics-metric" key={label}><div className="metric-top"><span>{label}</span><Icon size={18} /></div><strong>{value ?? 0}</strong><small>Current company totals</small></article>)}</div>
      <section className="analytics-panel"><div className="analytics-panel-heading"><div><div className="auth-kicker">LAST 30 DAYS</div><h2>Application trends</h2></div><span className="analytics-total">{data.total_applications || 0} total applications</span></div>{data.application_trend?.some(day => day.count > 0) ? <div className="trend-chart" role="img" aria-label="Daily applications over the last 30 days">{data.application_trend.map(day => { const max = Math.max(1, ...data.application_trend.map(item => item.count)); return <div className="trend-column" key={day.date} title={`${day.date}: ${day.count} applications`}><span className="trend-bar" style={{ height: `${Math.max(3, day.count / max * 100)}%` }} /><small>{new Date(`${day.date}T12:00:00`).getDate() % 5 === 1 ? new Date(`${day.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : ''}</small></div>; })}</div> : <div className="analytics-empty">Application activity will appear here as candidates apply.</div>}</section>
      <section className="analytics-panel"><div className="analytics-panel-heading"><div><div className="auth-kicker">ROLE PERFORMANCE</div><h2>Job performance</h2></div></div>{data.job_performance?.length ? <div className="performance-table"><div className="performance-row performance-header"><span>Posting</span><span>Status</span><span>Applications</span><span>Shortlisted</span><span>Interviews</span></div>{data.job_performance.map((job, index) => <div className="performance-row" key={`${job.title}-${index}`}><span><strong>{job.title}</strong><small>{job.kind}</small></span><span><i className={`status-pill status-${job.status}`}>{job.status}</i></span><span>{job.applications}</span><span>{job.shortlisted}</span><span>{job.interviews}</span></div>)}</div> : <div className="analytics-empty">Publish a role to see its application performance here.</div>}</section>
      <section className="analytics-panel"><div className="analytics-panel-heading"><div><div className="auth-kicker">CANDIDATE PIPELINE</div><h2>Applicant statistics</h2></div></div><div className="applicant-stat-grid">{Object.entries(data.applicant_statistics || {}).map(([label, value]) => <div className="applicant-stat" key={label}><span>{label.replaceAll('_', ' ')}</span><strong>{value}</strong></div>)}</div></section>
    </div>}
  </div>;
}

function EmptyState({ title, copy }) {
  return <div className="empty-state"><span><FileText size={20} /></span><h2>{title}</h2><p>{copy}</p></div>;
}

/* ---------- Job seeker workspace ---------- */

const JOB_TYPES = ['Full-time', 'Part-time', 'Contract', 'Remote'];
const emptyResume = { headline: '', education: '', skills: [], experience: '', fields: [], preferred_kind: 'any', preferred_job_types: [], preferred_locations: [] };
const splitSkills = value => (value || '').split(',').map(skill => skill.trim()).filter(Boolean);

function useResume(token) {
  const [resume, setResume] = useState(emptyResume);
  const [resumeLoaded, setResumeLoaded] = useState(false);
  const [resumeError, setResumeError] = useState('');
  useEffect(() => {
    request('/api/my/resume', null, token).then(data => setResume({ ...emptyResume, ...data })).catch(loadError => setResumeError(loadError.message)).finally(() => setResumeLoaded(true));
  }, [token]);
  return { resume, setResume, resumeLoaded, resumeError };
}

function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => { const timer = setTimeout(() => setDebounced(value), delay); return () => clearTimeout(timer); }, [value, delay]);
  return debounced;
}

function timeAgo(iso) {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)} d ago`;
  return new Date(iso).toLocaleDateString();
}

function dayGreeting() {
  const hour = new Date().getHours();
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

const opportunityViews = {
  'find-jobs': { kicker: 'YOUR NEXT STEP', title: 'Find jobs', lede: 'Search open roles by title, location, salary, job type and skills.', kind: 'job', empty: ['No jobs match these filters', 'Try removing a filter or check back soon for new postings.'] },
  'find-internships': { kicker: 'START SOMEWHERE GOOD', title: 'Find internships', lede: 'Find internships by field, duration, location and eligibility.', kind: 'internship', empty: ['No internships match these filters', 'Try removing a filter or check back soon for new postings.'] },
  recommended: { kicker: 'PICKED FOR YOU', title: 'Recommended jobs', lede: 'Jobs and internships ranked by your skills, education and preferences.', empty: ['No recommendations yet', 'Add skills, education and preferences to your resume to get matched with relevant roles.'] },
  saved: { kicker: 'YOUR SHORTLIST', title: 'Saved jobs', lede: 'Vacancies you bookmarked to apply for later.', empty: ['Nothing saved yet', 'Use the bookmark on any job or internship to save it here.'] },
};
const emptyFilters = { q: '', location: '', job_type: '', salary_min: '', skills: '', field: '', duration: '', eligibility: '' };

function OpportunityFilters({ view, filters, onChange, onReset }) {
  const set = key => event => onChange({ ...filters, [key]: event.target.value });
  const active = Object.values(filters).some(Boolean);
  if (view === 'find-jobs') return <div className="seeker-filters">
    <label className="filter-search"><Search size={15} /><input value={filters.q} onChange={set('q')} placeholder="Job title" aria-label="Job title" /></label>
    <label className="filter-field"><MapPin size={15} /><input value={filters.location} onChange={set('location')} placeholder="Location" aria-label="Location" /></label>
    <select value={filters.job_type} onChange={set('job_type')} aria-label="Job type"><option value="">Any job type</option>{JOB_TYPES.map(type => <option key={type}>{type}</option>)}</select>
    <select value={filters.salary_min} onChange={set('salary_min')} aria-label="Minimum monthly salary"><option value="">Any salary</option>{[50000, 100000, 150000, 250000, 400000, 600000].map(amount => <option key={amount} value={amount}>LKR {amount.toLocaleString('en-US')}+ / month</option>)}</select>
    <label className="filter-field filter-wide"><Sparkles size={15} /><input value={filters.skills} onChange={set('skills')} placeholder="Skills, comma-separated" aria-label="Skills" /></label>
    {active && <button className="text-button filter-reset" onClick={onReset}>Clear filters</button>}
  </div>;
  if (view === 'find-internships') return <div className="seeker-filters">
    <label className="filter-search"><GraduationCap size={15} /><input value={filters.field} onChange={set('field')} placeholder="Field, e.g. design, data" aria-label="Field" /></label>
    <label className="filter-field"><MapPin size={15} /><input value={filters.location} onChange={set('location')} placeholder="Location" aria-label="Location" /></label>
    <select value={filters.duration} onChange={set('duration')} aria-label="Duration"><option value="">Any duration</option><option value="short">Up to 3 months</option><option value="medium">3 to 6 months</option><option value="long">Over 6 months</option></select>
    <label className="filter-field filter-wide"><ShieldCheck size={15} /><input value={filters.eligibility} onChange={set('eligibility')} placeholder="Eligibility, e.g. undergraduate" aria-label="Eligibility" /></label>
    {active && <button className="text-button filter-reset" onClick={onReset}>Clear filters</button>}
  </div>;
  return null;
}

function OpportunityCard({ posting, applied, saved, resume, onToggleSave, onApply }) {
  // data-focus-id lets workspace search scroll to this card
  const details = posting.kind === 'internship'
    ? [posting.duration || 'Duration not listed', posting.allowance ? `Allowance ${posting.allowance}` : 'Allowance not listed']
    : [posting.compensation || 'Salary not listed'];
  return <article className="record-card opportunity-card" data-focus-id={posting.id}>
    <span className="record-icon">{posting.kind === 'internship' ? <GraduationCap size={18} /> : <BriefcaseBusiness size={18} />}</span>
    <div className="record-main">
      <div className="record-title-line"><h2>{posting.title}</h2><span className="status-pill status-active">{posting.kind}</span>{posting.match_score != null && <span className="status-pill match-pill">{posting.match_score}% match</span>}{applied && <span className="status-pill status-shortlisted">Applied</span>}</div>
      <p>{posting.company_name} · {posting.location} · {posting.employment_type}</p>
      <small>{details.join(' · ')} · Posted {new Date(posting.created_at).toLocaleDateString()}</small>
      {posting.skills?.length > 0 && <div className="chip-row">{posting.skills.map(skill => <span className="chip" key={skill}>{skill}</span>)}</div>}
      {posting.kind === 'internship' && <small>Eligibility: {posting.eligibility || 'Not specified'}</small>}
      {posting.match_reasons?.length > 0 && <div className="match-reasons"><Sparkles size={13} />{posting.match_reasons.join(' · ')}</div>}
      <p className="opportunity-description">{posting.description}</p>
      <details className="candidate-application-details"><summary>{applied ? 'You applied to this role' : 'Apply with your details and CV'}</summary>
        <form className="candidate-apply-form" onSubmit={event => { event.preventDefault(); onApply(posting, event.currentTarget); }}>
          <label>Education<input name="education" defaultValue={resume.education} placeholder="Degree, school, or current study" /></label>
          <label>Skills<input name="skills" defaultValue={resume.skills.join(', ')} placeholder="Comma-separated skills" /></label>
          <label className="form-full">Relevant experience<textarea name="experience" rows="2" defaultValue={resume.experience} placeholder="A short summary of relevant experience" /></label>
          <label className="cv-upload-label">CV (PDF, DOC, or DOCX)<input name="cv" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" /></label>
          <button className="button button-green small-action" disabled={applied}>{applied ? 'Applied' : 'Submit application'} <ArrowRight size={14} /></button>
        </form>
      </details>
    </div>
    <div className="record-actions"><button className={`icon-button save-button ${saved ? 'saved' : ''}`} aria-pressed={saved} aria-label={saved ? `Remove ${posting.title} from saved` : `Save ${posting.title}`} title={saved ? 'Saved' : 'Save for later'} onClick={() => onToggleSave(posting.id)}>{saved ? <BookmarkCheck size={16} /> : <Bookmark size={16} />}</button></div>
  </article>;
}

function KindTabs({ value, onChange }) {
  return <div className="seeker-tabs" role="tablist">{[['', 'All'], ['job', 'Jobs'], ['internship', 'Internships']].map(([id, label]) => <button key={label} role="tab" aria-selected={value === id} className={value === id ? 'active' : ''} onClick={() => onChange(id)}>{label}</button>)}</div>;
}

function ApplierOpportunities({ token, view, onNavigate, initialQuery = '', focusId }) {
  const config = opportunityViews[view] || opportunityViews['find-jobs'];
  const [postings, setPostings] = useState([]);
  const [applied, setApplied] = useState([]);
  const [saved, setSaved] = useState([]);
  const [filters, setFilters] = useState(() => initialQuery ? { ...emptyFilters, ...(view === 'find-internships' ? { field: initialQuery } : { q: initialQuery }) } : emptyFilters);
  const [kind, setKind] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const { resume, resumeLoaded } = useResume(token);
  const debouncedFilters = useDebounced(filters);
  useFocusScroll(focusId, !loading && resumeLoaded);

  useEffect(() => {
    request('/api/my/applications', null, token).then(items => setApplied(items.map(item => item.posting_id))).catch(() => {});
    request('/api/my/saved', null, token).then(setSaved).catch(() => {});
  }, [token]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true); setError('');
    const params = new URLSearchParams();
    let path;
    if (view === 'recommended') {
      if (kind) params.set('kind', kind);
      path = '/api/my/recommendations';
    } else {
      const chosenKind = config.kind || kind;
      if (chosenKind) params.set('kind', chosenKind);
      if (config.kind) Object.entries(debouncedFilters).forEach(([key, value]) => { if (String(value).trim()) params.set(key, String(value).trim()); });
      path = '/api/opportunities';
    }
    const query = params.toString();
    request(query ? `${path}?${query}` : path, null, token)
      .then(items => { if (!cancelled) setPostings(items); })
      .catch(loadError => { if (!cancelled) setError(loadError.message); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [token, view, kind, debouncedFilters]);

  async function toggleSave(id) {
    const wasSaved = saved.includes(id);
    setSaved(current => wasSaved ? current.filter(item => item !== id) : [...current, id]);
    try { await request(`/api/my/saved/${id}`, null, token, wasSaved ? 'DELETE' : 'PUT'); }
    catch (saveError) { setSaved(current => wasSaved ? [...current, id] : current.filter(item => item !== id)); setError(saveError.message); }
  }

  async function apply(posting, form) {
    setError(''); setNotice('');
    try {
      const values = Object.fromEntries(new FormData(form).entries());
      const cv = values.cv;
      const application = await request(`/api/opportunities/${posting.id}/apply`, {
        education: values.education,
        skills: splitSkills(values.skills),
        experience: values.experience,
      }, token);
      if (cv?.size) {
        const upload = new FormData();
        upload.append('file', cv);
        const response = await fetch(`${API_URL}/api/applications/${application.id}/cv`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: upload });
        if (!response.ok) {
          const result = await response.json().catch(() => ({}));
          throw new Error(result.detail || 'Application sent, but CV upload failed.');
        }
      }
      setApplied(current => [...current, posting.id]);
      setNotice(`Application sent for ${posting.title}. Track it under My Applications.`);
    } catch (applyError) { setError(applyError.message); }
  }

  const visible = view === 'saved' ? postings.filter(posting => saved.includes(posting.id)) : postings;
  const needsProfile = view === 'recommended' && resumeLoaded && !resume.skills.length && !resume.fields.length && !resume.education;
  return <div className="company-page">
    <div className="company-page-heading"><div><div className="auth-kicker">{config.kicker}</div><h1>{config.title}<span className="heading-period">.</span></h1><p className="page-lede">{config.lede}</p></div></div>
    {needsProfile && <div className="seeker-hint"><Sparkles size={16} /><span>Add your skills, education and preferences to get personalised matches.</span><button className="more-button" onClick={() => onNavigate('resume')}>Update resume <ArrowRight size={14} /></button></div>}
    <OpportunityFilters view={view} filters={filters} onChange={setFilters} onReset={() => setFilters(emptyFilters)} />
    {(view === 'recommended' || view === 'saved') && <KindTabs value={kind} onChange={setKind} />}
    {notice && <div className="success-notice" role="status"><Check size={16} />{notice}</div>}
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    {loading || !resumeLoaded ? <div className="workspace-loading">Finding opportunities…</div> : visible.length ? <>
      <p className="result-count">{visible.length} {visible.length === 1 ? 'opportunity' : 'opportunities'}</p>
      <div className="record-list">{visible.map(posting => <OpportunityCard key={posting.id} posting={posting} applied={applied.includes(posting.id)} saved={saved.includes(posting.id)} resume={resume} onToggleSave={toggleSave} onApply={apply} />)}</div>
    </> : <EmptyState title={config.empty[0]} copy={config.empty[1]} />}
  </div>;
}

const APPLICATION_STEPS = ['new', 'reviewing', 'shortlisted', 'interview'];
const STATUS_LABELS = { new: 'Submitted', reviewing: 'Reviewing', shortlisted: 'Shortlisted', interview: 'Interview', rejected: 'Not selected' };

function ApplicationProgress({ status }) {
  if (status === 'rejected') return <div className="app-progress rejected"><span>Not selected this time</span></div>;
  const current = APPLICATION_STEPS.indexOf(status);
  return <ol className="app-progress">{APPLICATION_STEPS.map((step, index) => <li key={step} className={index <= current ? 'done' : ''}><span />{STATUS_LABELS[step]}</li>)}</ol>;
}

function MyApplications({ token, focusId }) {
  const [items, setItems] = useState([]);
  const [filter, setFilter] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { request('/api/my/applications', null, token).then(setItems).catch(loadError => setError(loadError.message)).finally(() => setLoading(false)); }, [token]);
  useFocusScroll(focusId, !loading);
  const counts = items.reduce((totals, item) => ({ ...totals, [item.status]: (totals[item.status] || 0) + 1 }), {});
  const visible = filter ? items.filter(item => item.status === filter) : items;
  return <div className="company-page"><div className="company-page-heading"><div><div className="auth-kicker">TRACK YOUR PROGRESS</div><h1>My applications<span className="heading-period">.</span></h1><p className="page-lede">Every role you’ve applied for and where it stands.</p></div></div>
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    {!loading && items.length > 0 && <div className="seeker-tabs" role="tablist">{[['', 'All', items.length], ...['new', 'reviewing', 'shortlisted', 'interview', 'rejected'].map(key => [key, STATUS_LABELS[key], counts[key] || 0])].map(([key, label, count]) => <button key={label} role="tab" aria-selected={filter === key} className={filter === key ? 'active' : ''} onClick={() => setFilter(key)}>{label} <i>{count}</i></button>)}</div>}
    {loading ? <div className="workspace-loading">Loading your applications…</div> : visible.length ? <div className="record-list">{visible.map(item => <article className="record-card" key={item.id} data-focus-id={item.id}><span className="record-icon"><FileText size={18} /></span><div className="record-main"><div className="record-title-line"><h2>{item.posting_title || 'Role'}</h2><span className={`status-pill status-${item.status}`}>{STATUS_LABELS[item.status] || item.status}</span></div><p>{[item.company_name, item.location, item.kind].filter(Boolean).join(' · ')}</p><small>Applied {new Date(item.created_at).toLocaleDateString()}{item.has_cv ? ' · CV attached' : ' · No CV attached'}</small><ApplicationProgress status={item.status} /></div></article>)}</div> : <EmptyState title={items.length ? 'No applications with this status' : 'No applications yet'} copy={items.length ? 'Choose another status to see more.' : 'Apply to a job or internship and you can follow its progress here.'} />}
  </div>;
}

function MyInterviews({ token }) {
  const [items, setItems] = useState([]);
  const [tab, setTab] = useState('upcoming');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => { request('/api/my/interviews', null, token).then(setItems).catch(loadError => setError(loadError.message)).finally(() => setLoading(false)); }, [token]);
  const now = Date.now();
  const isUpcoming = item => item.status === 'scheduled' && new Date(item.scheduled_at).getTime() >= now;
  const upcoming = items.filter(isUpcoming);
  const past = items.filter(item => !isUpcoming(item)).reverse();
  const visible = tab === 'upcoming' ? upcoming : past;
  return <div className="company-page"><div className="company-page-heading"><div><div className="auth-kicker">GET READY</div><h1>Interviews<span className="heading-period">.</span></h1><p className="page-lede">Interview invitations with dates, times and details.</p></div></div>
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    <div className="seeker-tabs" role="tablist"><button role="tab" aria-selected={tab === 'upcoming'} className={tab === 'upcoming' ? 'active' : ''} onClick={() => setTab('upcoming')}>Upcoming <i>{upcoming.length}</i></button><button role="tab" aria-selected={tab === 'past'} className={tab === 'past' ? 'active' : ''} onClick={() => setTab('past')}>Past & cancelled <i>{past.length}</i></button></div>
    {loading ? <div className="workspace-loading">Loading interviews…</div> : visible.length ? <div className="record-list">{visible.map(item => { const when = new Date(item.scheduled_at); return <article className="record-card interview-card" key={item.id}><span className="date-block"><small>{when.toLocaleDateString(undefined, { month: 'short' })}</small><strong>{when.getDate()}</strong><small>{when.toLocaleDateString(undefined, { weekday: 'short' })}</small></span><div className="record-main"><div className="record-title-line"><h2>{item.posting_title || 'Interview'}</h2><span className={`status-pill status-${item.status}`}>{item.status.replace('_', ' ')}</span></div><p>{item.company_name || 'Company'}</p><div className="interview-meta"><span><Clock size={13} />{when.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}</span><span><CalendarDays size={13} />{when.toLocaleDateString(undefined, { dateStyle: 'full' })}</span><span><Video size={13} />{item.format || 'Format not specified'}</span></div>{item.notes && <p className="interview-notes">{item.notes}</p>}</div></article>; })}</div> : <EmptyState title={tab === 'upcoming' ? 'No upcoming interviews' : 'No past interviews'} copy={tab === 'upcoming' ? 'When a company invites you to interview, the date, time and details will appear here.' : 'Completed and cancelled interviews will be listed here.'} />}
  </div>;
}

function ProfilePhoto({ user, token, version, onChange }) {
  const photoUrl = useAuthImage('/api/my/photo', token, version);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  async function upload(event) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setMessage(''); setError('');
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) { setError('Choose a PNG, JPEG, or WebP photo.'); return; }
    if (file.size > 5 * 1024 * 1024) { setError('Photo must be 5 MB or smaller.'); return; }
    const body = new FormData();
    body.append('file', file);
    setBusy(true);
    try {
      const response = await fetch(`${API_URL}/api/my/photo`, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.detail || 'Photo upload failed.');
      setMessage(result.message); onChange();
    } catch (uploadError) { setError(uploadError.message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm('Remove your profile photo?')) return;
    setBusy(true); setMessage(''); setError('');
    try { const result = await request('/api/my/photo', null, token, 'DELETE'); setMessage(result.message); onChange(); }
    catch (removeError) { setError(removeError.message); } finally { setBusy(false); }
  }
  const initial = (user.name || '?').trim().slice(0, 1).toUpperCase();
  return <section className="settings-box photo-box">
    <div className="photo-row">
      <span className={`profile-photo ${photoUrl ? 'has-photo' : ''}`}>{photoUrl ? <img src={photoUrl} alt={`${user.name}'s profile photo`} /> : initial}</span>
      <div className="photo-text"><h2>Professional photo</h2><p>A clear, friendly headshot helps companies put a face to your application. PNG, JPEG or WebP, up to 5 MB.</p>
        <div className="photo-actions"><label className={`logo-upload-button ${busy ? 'is-busy' : ''}`}><ImagePlus size={16} /> {busy ? 'Saving…' : photoUrl ? 'Change photo' : 'Upload photo'}<input type="file" accept="image/png,image/jpeg,image/webp" onChange={upload} disabled={busy} /></label>{photoUrl && <button className="text-button danger-text" onClick={remove} disabled={busy}>Remove</button>}</div>
      </div>
    </div>
    {message && <div className="success-notice" role="status"><Check size={16} />{message}</div>}
    {error && <div role="alert" className="form-error company-error">{error}</div>}
  </section>;
}

function MyProfile({ user, token, onEditResume, photoVersion, onPhotoChange }) {
  const { resume, resumeLoaded, resumeError } = useResume(token);
  const show = value => !resumeLoaded ? 'Loading…' : (Array.isArray(value) ? value.join(', ') : value) || 'Not added yet';
  return <div className="content-page"><div className="auth-kicker">ABOUT YOU</div><h1>My profile<span className="heading-period">.</span></h1><p className="page-lede">How you appear to companies and what we use to recommend roles.</p>{resumeError && <div role="alert" className="form-error company-error">{resumeError}</div>}
    <ProfilePhoto user={user} token={token} version={photoVersion} onChange={onPhotoChange} />
    <section className="settings-box"><div className="settings-box-head"><div><h2>Personal details</h2><p>From your JobSphere account</p></div><span className="verified-pill"><ShieldCheck size={14} /> Verified</span></div><div className="setting-field"><span>Name</span><strong>{user.name}</strong></div><div className="setting-field"><span>Email address</span><strong>{user.email}</strong></div><div className="setting-field"><span>Account type</span><strong>Job seeker</strong></div></section>
    <section className="settings-box"><div className="settings-box-head"><div><h2>Professional summary</h2><p>From your resume</p></div><button className="more-button" onClick={onEditResume}>Edit <ArrowRight size={14} /></button></div><div className="setting-field"><span>Headline</span><strong>{show(resume.headline)}</strong></div><div className="setting-field"><span>Education</span><strong>{show(resume.education)}</strong></div><div className="setting-field"><span>Skills</span><strong>{show(resume.skills)}</strong></div><div className="setting-field"><span>Fields of interest</span><strong>{show(resume.fields)}</strong></div></section>
    <section className="settings-box"><div className="settings-box-head"><div><h2>Job preferences</h2><p>Used for recommendations and job alerts</p></div></div><div className="setting-field"><span>Looking for</span><strong>{!resumeLoaded ? 'Loading…' : resume.preferred_kind === 'job' ? 'Jobs' : resume.preferred_kind === 'internship' ? 'Internships' : 'Jobs and internships'}</strong></div><div className="setting-field"><span>Job types</span><strong>{show(resume.preferred_job_types)}</strong></div><div className="setting-field"><span>Locations</span><strong>{show(resume.preferred_locations)}</strong></div></section>
  </div>;
}

function MyResume({ token }) {
  const { resume, setResume, resumeLoaded, resumeError } = useResume(token);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  async function save(event) {
    event.preventDefault();
    setMessage(''); setError(''); setSaving(true);
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(form.entries());
    try {
      const saved = await request('/api/my/resume', {
        headline: values.headline,
        education: values.education,
        skills: splitSkills(values.skills),
        experience: values.experience,
        fields: splitSkills(values.fields),
        preferred_kind: values.preferred_kind,
        preferred_job_types: form.getAll('preferred_job_types'),
        preferred_locations: splitSkills(values.preferred_locations),
      }, token, 'PUT');
      setResume({ ...emptyResume, ...saved });
      setMessage('Resume saved. Your recommendations and job alerts now use these details.');
    } catch (saveError) { setError(saveError.message); } finally { setSaving(false); }
  }
  return <div className="content-page"><div className="auth-kicker">PUT YOUR BEST FOOT FORWARD</div><h1>My resume / CV<span className="heading-period">.</span></h1><p className="page-lede">Save your details once. We use them to prefill applications, recommend roles and send job alerts.</p>{message && <div className="success-notice" role="status"><Check size={16} />{message}</div>}{(error || resumeError) && <div role="alert" className="form-error company-error">{error || resumeError}</div>}
    {!resumeLoaded ? <div className="workspace-loading">Loading your resume…</div> : <form className="resume-form" onSubmit={save}>
      <section className="settings-box"><div className="settings-box-head"><div><h2>Resume details</h2><p>Prefilled into every application</p></div></div>
        <label>Headline<input name="headline" maxLength="140" defaultValue={resume.headline} placeholder="e.g. Junior frontend developer" /></label>
        <label>Education<input name="education" maxLength="250" defaultValue={resume.education} placeholder="e.g. BSc Computer Science, University of Colombo" /></label>
        <label>Skills<input name="skills" defaultValue={resume.skills.join(', ')} placeholder="Comma-separated, e.g. React, SQL, communication" /></label>
        <label>Experience<textarea name="experience" rows="4" maxLength="1000" defaultValue={resume.experience} placeholder="A short summary of relevant experience" /></label>
        <p className="resume-note">Attach your CV file (PDF, DOC, or DOCX) when you submit each application.</p>
      </section>
      <section className="settings-box"><div className="settings-box-head"><div><h2>Job preferences</h2><p>Used for recommendations and job alerts</p></div></div>
        <label>Fields of interest<input name="fields" defaultValue={resume.fields.join(', ')} placeholder="e.g. web development, data, design" /></label>
        <label>Looking for<select name="preferred_kind" defaultValue={resume.preferred_kind}><option value="any">Jobs and internships</option><option value="job">Jobs</option><option value="internship">Internships</option></select></label>
        <fieldset className="check-group"><legend>Job types</legend>{JOB_TYPES.map(type => <label key={type} className="check-option"><input type="checkbox" name="preferred_job_types" value={type} defaultChecked={resume.preferred_job_types.includes(type)} />{type}</label>)}</fieldset>
        <label>Preferred locations<input name="preferred_locations" defaultValue={resume.preferred_locations.join(', ')} placeholder="e.g. Colombo, Remote" /></label>
      </section>
      <button className="button button-green small-action" disabled={saving}>{saving ? 'Saving…' : 'Save resume'} <Check size={14} /></button>
    </form>}
  </div>;
}

function SeekerDashboard({ user, greeting, token, onNavigate }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { request('/api/my/dashboard', null, token).then(setData).catch(loadError => setError(loadError.message)); }, [token]);
  const metrics = data?.metrics || {};
  const value = key => data ? metrics[key] ?? 0 : '…';
  const next = data?.next_interview;
  const statusTotal = data ? Object.values(data.status_counts).reduce((sum, count) => sum + count, 0) : 0;
  const cards = [
    ['Applications', value('total_applications'), data ? `${metrics.active_applications} still active` : 'Loading', ClipboardList, 'my-applications'],
    ['Upcoming interviews', value('upcoming_interviews'), next ? `Next: ${new Date(next.scheduled_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}` : 'None scheduled', CalendarDays, 'my-interviews'],
    ['Recommended roles', value('recommended'), 'Matched to your profile', Star, 'recommended'],
    ['Saved jobs', value('saved_jobs'), 'Bookmarked to apply later', Bookmark, 'saved'],
  ];
  const activityIcons = { application: FileText, application_update: Check, interview: CalendarDays, job_alert: Star, saved: Bookmark, resume: FileUser };
  return <>
    <div className="welcome-row"><div><div className="auth-kicker">JOB SEEKER WORKSPACE</div><h1>{dayGreeting()}, {greeting}<span className="heading-period">.</span></h1><p>{data && metrics.unread_notifications ? `You have ${metrics.unread_notifications} unread notification${metrics.unread_notifications === 1 ? '' : 's'}.` : 'Here’s where your job search stands today.'}</p></div><button className="button button-dark dashboard-cta" onClick={() => onNavigate('recommended')}>Explore matches <ArrowRight size={16} /></button></div>
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    <div className="metric-grid metric-grid-company">{cards.map(([label, number, note, Icon, target]) => <button className="metric metric-link" key={label} onClick={() => onNavigate(target)}><div className="metric-top"><span>{label}</span><Icon size={18} /></div><strong>{number}</strong><small>{note}</small></button>)}</div>
    <div className="dashboard-lower">
      <section className="activity-panel"><div className="panel-heading"><div><span className="auth-kicker">JOB RECOMMENDATIONS</span><h2>Picked for you</h2></div><button className="more-button" onClick={() => onNavigate('recommended')}>View all <ArrowRight size={15} /></button></div>
        {!data ? <div className="activity-empty">Loading recommendations…</div> : data.recommendations.length ? data.recommendations.map((posting, index) => <button className="activity-row activity-button" key={posting.id} onClick={() => onNavigate('recommended')}><span className={`activity-avatar activity-${index % 3}`}>{(posting.company_name || posting.title).slice(0, 2).toUpperCase()}</span><span className="activity-text"><strong>{posting.title}</strong><small>{posting.company_name} · {posting.location} · {posting.kind}</small></span><span className="match-score">{posting.match_score}%</span><ArrowRight size={15} className="activity-arrow" /></button>) : <div className="activity-empty">No matches yet. Add skills and preferences to your resume to see recommended roles.</div>}
      </section>
      <aside className="tip-panel">{next ? <><div className="tip-orbit"><CalendarDays size={22} /></div><span className="auth-kicker">NEXT INTERVIEW</span><h3>{next.posting_title || 'Upcoming interview'}</h3><p>{new Date(next.scheduled_at).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' })} · {next.format}</p><button className="tip-link" onClick={() => onNavigate('my-interviews')}>See interview details <ArrowRight size={15} /></button></> : <><div className="tip-orbit"><Sparkles size={22} /></div><span className="auth-kicker">PROFILE STRENGTH · {value('profile_strength')}{data ? '%' : ''}</span><div className="strength-bar"><span style={{ width: `${metrics.profile_strength || 0}%` }} /></div><h3>{metrics.profile_strength === 100 ? 'Your profile is complete.' : 'A complete profile gets better matches.'}</h3><p>{metrics.profile_strength === 100 ? 'Keep your skills current so recommendations stay relevant.' : 'Add your skills, education, interests and preferences so we can match you with the right roles.'}</p><button className="tip-link" onClick={() => onNavigate('resume')}>Update my resume <ArrowRight size={15} /></button></>}<span className="tip-decoration">J.</span></aside>
    </div>
    <div className="seeker-dash-row">
      <section className="activity-panel"><div className="panel-heading"><div><span className="auth-kicker">APPLICATION STATISTICS</span><h2>Where your applications stand</h2></div></div>
        {!data ? <div className="activity-empty">Loading…</div> : statusTotal ? <div className="status-bars">{Object.entries(data.status_counts).map(([status, count]) => <div className="status-bar-row" key={status}><span>{STATUS_LABELS[status] || status}</span><div className="status-bar-track"><i className={`status-bar-fill fill-${status}`} style={{ width: `${(count / statusTotal) * 100}%` }} /></div><strong>{count}</strong></div>)}</div> : <div className="activity-empty">You haven’t applied anywhere yet. Your application statistics will appear here.</div>}
      </section>
      <section className="activity-panel"><div className="panel-heading"><div><span className="auth-kicker">RECENT ACTIVITY</span><h2>What’s happened lately</h2></div><button className="more-button" onClick={() => onNavigate('notifications')}>All updates <ArrowRight size={15} /></button></div>
        {!data ? <div className="activity-empty">Loading…</div> : data.activity.length ? data.activity.map((item, index) => { const Icon = activityIcons[item.kind] || Bell; return <div className="activity-row" key={`${item.created_at}-${index}`}><span className={`activity-avatar activity-${index % 3}`}><Icon size={14} /></span><span className="activity-text"><strong>{item.title}</strong><small>{item.message}</small></span><span className="activity-time">{timeAgo(item.created_at)}</span></div>; }) : <div className="activity-empty">No activity yet. Applications, saved jobs, alerts and interview updates will show up here.</div>}
      </section>
    </div>
  </>;
}

const NOTIFICATION_KINDS = { job_alert: 'Job alerts', application_update: 'Application updates', application: 'Applications', interview: 'Interviews', system: 'System' };
const NOTIFICATION_TARGETS = { job_alert: 'recommended', application_update: 'my-applications', interview: 'my-interviews' };

function Notifications({ token, role, onUnreadCount, onNavigate }) {
  const [notifications, setNotifications] = useState([]);
  const [tab, setTab] = useState('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  function apply(items) { setNotifications(items); onUnreadCount(items.filter(item => !item.read).length); }
  useEffect(() => {
    request('/api/notifications', null, token).then(apply).catch(loadError => setError(loadError.message)).finally(() => setLoading(false));
  }, [token]);
  async function markRead(notification) {
    try { await request(`/api/notifications/${notification.id}/read`, null, token, 'PATCH'); apply(await request('/api/notifications', null, token)); }
    catch (actionError) { setError(actionError.message); }
  }
  async function markAllRead() {
    try { await request('/api/notifications/read-all', null, token, 'PATCH'); apply(await request('/api/notifications', null, token)); }
    catch (actionError) { setError(actionError.message); }
  }
  async function open(notification) {
    if (!notification.read) await markRead(notification);
    onNavigate(NOTIFICATION_TARGETS[notification.kind]);
  }
  const icons = { application: FileText, application_update: Check, interview: CalendarDays, job_alert: Star, system: Sparkles };
  const unread = notifications.filter(item => !item.read).length;
  const kinds = Object.keys(NOTIFICATION_KINDS).filter(kind => notifications.some(item => item.kind === kind));
  const visible = tab === 'all' ? notifications : tab === 'unread' ? notifications.filter(item => !item.read) : notifications.filter(item => item.kind === tab);
  const seeker = role === 'applier';
  return <div className="content-page"><div className="notifications-heading"><div><div className="auth-kicker">STAY IN THE LOOP</div><h1>Notifications<span className="heading-period">.</span></h1><p className="page-lede">{seeker ? 'Job alerts, application updates and interview invitations.' : 'New applications, interview updates, and important account notices.'}</p></div>{unread > 0 && <button className="button button-outline small-action" onClick={markAllRead}>Mark all as read</button>}</div>
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    {!loading && notifications.length > 0 && <div className="seeker-tabs" role="tablist">{[['all', 'All', notifications.length], ['unread', 'Unread', unread], ...kinds.map(kind => [kind, NOTIFICATION_KINDS[kind], notifications.filter(item => item.kind === kind).length])].map(([id, label, count]) => <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>{label} <i>{count}</i></button>)}</div>}
    {loading ? <div className="workspace-loading">Loading notifications…</div> : <div className="notification-list">{visible.length ? visible.map(notification => { const Icon = icons[notification.kind] || Bell; const target = seeker && NOTIFICATION_TARGETS[notification.kind]; return <article className={`notification-item ${notification.read ? 'notification-read' : ''}`} key={notification.id}><span className="notification-icon"><Icon size={18} /></span><div><strong>{notification.title}</strong><p>{notification.message}</p><small>{timeAgo(notification.created_at)}</small></div><div className="notification-actions">{target && <button className="mark-read-button" onClick={() => open(notification)}>View</button>}{!notification.read && <button className="mark-read-button" onClick={() => markRead(notification)}>Mark read</button>}</div></article>; }) : <EmptyState title={tab === 'all' ? 'You’re all caught up' : 'Nothing here'} copy={seeker ? 'Job alerts, application updates and interview invitations will appear here.' : 'New application alerts, interview updates, and system notifications will appear here.'} />}</div>}
  </div>;
}

/* ---------- Help & support ---------- */

const HELP_CONTENT = {
  applier: {
    lede: 'Answers to common questions about finding roles, applying and keeping your account safe.',
    quickLinks: [
      ['find-jobs', 'Find jobs', 'Search open roles by title, location, salary and skills.', Search],
      ['recommended', 'Recommended jobs', 'See roles matched to your skills and preferences.', Star],
      ['my-applications', 'My applications', 'Check the status of every application.', ClipboardList],
      ['resume', 'Update my resume', 'Improve your matches and speed up applying.', FileUser],
    ],
    faqs: [
      ['Getting started', 'How do I apply for a job or internship?', 'Open Find Jobs or Find Internships, choose a role and open “Apply with your details and CV”. Your education, skills and experience are filled in from My Resume / CV. Attach your CV (PDF, DOC or DOCX) and select Submit application. You can apply to each role once.'],
      ['Getting started', 'Why should I complete My Resume / CV?', 'Your resume details are used to prefill every application, to rank your Recommended Jobs and to send you job alerts. Adding skills, education, fields of interest and job preferences gives you the best matches. Your profile strength on the Dashboard shows how complete it is.'],
      ['Recommendations', 'How are recommended jobs chosen?', 'Each open role is scored out of 100: your skills (up to 50 points), fields of interest (10), education (10) and preferences such as jobs or internships, job type and location (30). Roles that only match your preferences, without any skill, interest or education match, are not recommended.'],
      ['Recommendations', 'Why am I not getting job alerts?', 'Job alerts are sent when a company publishes a role that is at least a 40% match for you. Save your resume with skills and preferences first; alerts only cover roles published after that. Alerts appear under Notifications.'],
      ['Applications', 'What do the application statuses mean?', 'Submitted: the company has received it. Reviewing: they are looking at it. Shortlisted: you are on their shortlist. Interview: you have been invited to interview. Not selected: the company has decided not to continue this time. You get a notification when it changes.'],
      ['Applications', 'Can I edit or withdraw an application?', 'Not yet. Once submitted, an application can’t be edited or withdrawn in JobSphere. If you need to change something, contact the company directly or send us a support request below.'],
      ['Interviews', 'Where do I find interview details?', 'Open Interviews to see each invitation with the date, time, format (for example, video call) and any notes from the company. You also get an Interview invitation notification when one is scheduled.'],
      ['Saved jobs', 'How do saved jobs work?', 'Select the bookmark on any job or internship to save it to Saved Jobs. Saved jobs are stored with your account, so they are there on any device. A role disappears from Saved Jobs if the company pauses or closes it.'],
      ['Profile', 'Who can see my profile photo?', 'You, and companies you have applied to. They see it on your application, on their shortlist and on interview details. Other companies can’t see it. You can change or remove it any time on My Profile.'],
      ['Account & security', 'I forgot my password. What do I do?', 'On the sign-in page select Forgot password?, choose email or mobile number and enter the 6-digit code we send you. Codes expire after 10 minutes. Mobile codes need a Sri Lankan number (+94) saved on your account.'],
      ['Account & security', 'How do I change my password or mobile number?', 'Go to Settings. Changing your password needs a verification code sent to your email or phone, plus your current password. Changing your mobile number needs your password. After a password change, other signed-in devices are signed out.'],
      ['Account & security', 'How do I delete my account?', 'Go to Settings → Delete account and confirm with your password. This permanently deletes your profile, resume, photo, saved jobs and applications, and can’t be undone.'],
    ],
  },
  company: {
    lede: 'Answers to common questions about posting roles, reviewing candidates and managing your company account.',
    quickLinks: [
      ['jobs', 'Post a job', 'Create a job posting or update an existing one.', BriefcaseBusiness],
      ['applications', 'Review applications', 'See every candidate and update their status.', FileText],
      ['shortlisted', 'Shortlisted candidates', 'Compare up to three candidates side by side.', Check],
      ['company-profile', 'Company profile', 'Update your details and logo.', Building2],
    ],
    faqs: [
      ['Postings', 'How do I post a job or internship?', 'Open Job Postings or Internship Postings and select Create posting. Add the role title, location, type, salary or allowance range, required skills and a description of at least 20 characters. Choose Publish now to make it visible straight away, or Save as draft to finish it later.'],
      ['Postings', 'What is the difference between draft, published, paused and closed?', 'Draft: only you can see it. Published: job seekers can find it and apply. Paused: hidden from job seekers for now, and you can publish it again later. Closed: the role is filled or no longer open. Change the status from the dropdown on each posting.'],
      ['Postings', 'How do candidates find my postings?', 'Published roles appear in Find Jobs and Find Internships, where job seekers can filter by title, location, salary, type, skills, duration and eligibility. Job seekers whose resume is a strong match (40% or more) also get a job alert the first time a role is published.'],
      ['Postings', 'How can I get better matched candidates?', 'List the real required skills, a clear location and type, and a salary or allowance range. Recommendations compare these with each job seeker’s skills, education and preferences, so specific postings reach the right people.'],
      ['Candidates', 'How do I review applications?', 'Open Applications to see each candidate’s education, skills, experience and CV, and search or filter by status. Changing a status to Shortlisted, Interview or Rejected notifies the candidate.'],
      ['Candidates', 'How do I compare candidates?', 'In Shortlisted Candidates, tick up to three candidates to compare their role, education, skills, experience and CV side by side.'],
      ['Interviews', 'How do I schedule an interview?', 'From a shortlisted candidate, select Schedule interview and choose the date, time and format, with optional notes. The candidate gets an invitation and sees the details under their Interviews. Afterwards, record the outcome and feedback on the Interviews page.'],
      ['Company profile', 'How do I add or change our logo?', 'Go to Company Profile and select Change logo (PNG, JPEG or WebP, up to 5 MB). Your logo appears on your profile and in the top-right corner of your workspace.'],
      ['Company profile', 'What does Analytics & Reports show?', 'Application trends for the last 30 days and how each posting is performing: applications, shortlisted candidates and interviews.'],
      ['Account & security', 'I forgot my password. What do I do?', 'On the sign-in page select Forgot password?, choose email or mobile number and enter the 6-digit code we send you. Codes expire after 10 minutes. Mobile codes need a Sri Lankan number (+94) saved on your account.'],
      ['Account & security', 'How do I change our password or mobile number?', 'Go to Settings. Changing the password needs a verification code sent to your email or phone, plus the current password. After a password change, other signed-in devices are signed out.'],
      ['Account & security', 'How do I delete our company account?', 'Go to Settings → Delete account and confirm with your password. This permanently deletes your company profile, logo, postings, applications and interviews, and can’t be undone.'],
    ],
  },
  admin: {
    lede: 'Answers to common questions about your administrator account.',
    quickLinks: [['notifications', 'Notifications', 'Review account and system notices.', Bell], ['settings', 'Settings', 'Manage your password and preferences.', Settings]],
    faqs: [
      ['Account & security', 'How do I change the administrator password?', 'Go to Settings → Change password. You’ll need a verification code sent to your email (or phone, if you add one) and your current password.'],
      ['Account & security', 'I forgot my password. What do I do?', 'On the sign-in page select Forgot password? and enter the code we send to your email.'],
    ],
  },
};

const REQUEST_STATUS_LABELS = { open: 'Open', in_progress: 'In progress', resolved: 'Resolved' };

function HelpSupport({ user, token, onNavigate }) {
  const content = HELP_CONTENT[user.role] || HELP_CONTENT.admin;
  const [query, setQuery] = useState('');
  const [openFaq, setOpenFaq] = useState(null);
  const [info, setInfo] = useState(null);
  const [requests, setRequests] = useState([]);
  const [openRequest, setOpenRequest] = useState(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    request('/api/support/info', null, token).then(setInfo).catch(() => setInfo({ categories: {} }));
    request('/api/support/requests', null, token).then(setRequests).catch(() => {});
  }, [token]);

  const needle = query.trim().toLowerCase();
  const faqs = content.faqs.filter(([topic, question, answer]) => !needle || `${topic} ${question} ${answer}`.toLowerCase().includes(needle));
  const topics = [...new Set(faqs.map(([topic]) => topic))];

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    setBusy(true); setMessage(''); setError('');
    try {
      const created = await request('/api/support/requests', values, token);
      setRequests(current => [created, ...current]);
      setMessage(`Thanks — we received your request ${created.reference}. We’ll reply to ${user.email}.`);
      form.reset();
    } catch (submitError) { setError(submitError.message); } finally { setBusy(false); }
  }

  const categories = Object.entries(info?.categories || {}).filter(([id]) => user.role === 'company' ? id !== 'applications' : user.role === 'applier' ? id !== 'postings' : !['applications', 'postings', 'interviews'].includes(id));
  return <div className="content-page help-page">
    <div className="auth-kicker">WE’RE HERE TO HELP</div><h1>Help & support<span className="heading-period">.</span></h1><p className="page-lede">{content.lede}</p>

    <div className="help-quick-links">{content.quickLinks.map(([target, title, copy, Icon]) => <button key={target} className="help-quick-link" onClick={() => onNavigate(target)}><span className="help-quick-icon"><Icon size={18} /></span><span><strong>{title}</strong><small>{copy}</small></span><ArrowRight size={15} /></button>)}</div>

    <section className="settings-box help-faq">
      <div className="settings-box-head"><div><h2>Frequently asked questions</h2><p>Search or browse by topic.</p></div><CircleHelp size={18} /></div>
      <label className="help-search"><Search size={15} /><input value={query} onChange={event => { setQuery(event.target.value); setOpenFaq(null); }} placeholder="Search help, e.g. password, interview, status" aria-label="Search help articles" /></label>
      {faqs.length ? topics.map(topic => <div className="faq-topic" key={topic}><h3>{topic}</h3>{faqs.filter(([itemTopic]) => itemTopic === topic).map(([, question, answer]) => <div className={`faq-item ${openFaq === question ? 'open' : ''}`} key={question}><button className="faq-question" aria-expanded={openFaq === question} onClick={() => setOpenFaq(openFaq === question ? null : question)}><span>{question}</span><ChevronDown size={16} /></button>{openFaq === question && <p className="faq-answer">{answer}</p>}</div>)}</div>) : <p className="help-empty">No answers match “{query}”. Try another word, or send us a message below.</p>}
    </section>

    <section className="settings-box help-contact">
      <div className="settings-box-head"><div><h2>Contact support</h2><p>Didn’t find what you need? Send us a message and we’ll reply by email.</p></div><Mail size={18} /></div>
      {(info?.email || info?.phone || info?.hours) && <div className="help-contact-details">
        {info.email && <a href={`mailto:${info.email}`}><Mail size={15} />{info.email}</a>}
        {info.phone && <a href={`tel:${info.phone.replace(/\s/g, '')}`}><Phone size={15} />{info.phone}</a>}
        {info.hours && <span><Clock size={15} />{info.hours}</span>}
      </div>}
      {message && <div className="success-notice" role="status"><Check size={16} />{message}</div>}
      {error && <div role="alert" className="form-error company-error">{error}</div>}
      <form className="help-form" onSubmit={submit}>
        <label>Topic<select name="category" required defaultValue=""><option value="" disabled>Choose a topic</option>{categories.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
        <label>Subject<input name="subject" required minLength="4" maxLength="140" placeholder="A short summary of the issue" /></label>
        <label className="form-full">Message<textarea name="message" required minLength="15" maxLength="3000" rows="5" placeholder="Tell us what happened and what you expected. Include the role or candidate name if it’s about a specific one." /></label>
        <p className="form-full help-form-note">We’ll reply to <strong>{user.email}</strong>. Never include your password or verification codes.</p>
        <button className="button button-green small-action" disabled={busy}>{busy ? 'Sending…' : 'Send message'} <ArrowRight size={14} /></button>
      </form>
    </section>

    {requests.length > 0 && <section className="settings-box">
      <div className="settings-box-head"><div><h2>Your support requests</h2><p>Requests you’ve sent from this account.</p></div></div>
      <div className="help-requests">{requests.map(item => { const open = openRequest === item.id; const replies = item.replies?.length || 0; return <div className={`help-request-wrap ${open ? 'open' : ''}`} key={item.id}><button className="help-request" aria-expanded={open} onClick={() => setOpenRequest(open ? null : item.id)}><div><strong>{item.subject}</strong><small>{item.reference} · {info?.categories?.[item.category] || item.category} · {timeAgo(item.created_at)}{replies ? ` · ${replies} ${replies === 1 ? 'reply' : 'replies'}` : ''}</small></div><span className={`status-pill status-${item.status === 'resolved' ? 'completed' : item.status === 'in_progress' ? 'reviewing' : 'new'}`}>{REQUEST_STATUS_LABELS[item.status] || item.status}</span><ChevronDown size={15} /></button>{open && <SupportThread item={{ ...item, name: 'You' }} />}</div>; })}</div>
    </section>}
  </div>;
}

/* ---------- Admin support inbox ---------- */

const ROLE_LABELS = { applier: 'Job seeker', company: 'Company', admin: 'Administrator' };
const supportStatusClass = status => status === 'resolved' ? 'completed' : status === 'in_progress' ? 'reviewing' : 'new';

function SupportThread({ item }) {
  return <div className="support-thread">
    <div className="support-message from-user"><div className="support-message-head"><strong>{item.name}</strong><small>{new Date(item.created_at).toLocaleString()}</small></div><p>{item.message}</p></div>
    {(item.replies || []).map((reply, index) => <div className="support-message from-support" key={index}><div className="support-message-head"><strong>{reply.name || 'JobSphere Support'}</strong><small>{new Date(reply.created_at).toLocaleString()}</small></div><p>{reply.message}</p></div>)}
  </div>;
}

function SupportInbox({ token, initialSearch = '', focusId }) {
  const [data, setData] = useState({ items: [], counts: {} });
  const [status, setStatus] = useState(initialSearch ? '' : 'open');
  const [search, setSearch] = useState(initialSearch || '');
  const [openId, setOpenId] = useState(focusId || null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  useFocusScroll(focusId, !loading);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const debouncedSearch = useDebounced(search);

  async function load() {
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
    try { setData(await request(`/api/admin/support/requests?${params}`, null, token)); setError(''); }
    catch (loadError) { setError(loadError.message); }
    finally { setLoading(false); }
  }
  useEffect(() => { setLoading(true); load(); }, [token, status, debouncedSearch]);

  async function reply(item, form) {
    const values = new FormData(form);
    setBusy(true); setNotice(''); setError('');
    try {
      await request(`/api/admin/support/requests/${item.id}/replies`, { message: values.get('message'), status: values.get('resolve') ? 'resolved' : 'in_progress' }, token);
      setNotice(`Reply sent to ${item.name} (${item.email}).`);
      form.reset();
      await load();
    } catch (replyError) { setError(replyError.message); } finally { setBusy(false); }
  }
  async function changeStatus(item, nextStatus) {
    setBusy(true); setNotice(''); setError('');
    try { await request(`/api/admin/support/requests/${item.id}`, { status: nextStatus }, token, 'PATCH'); setNotice(`${item.reference} marked ${REQUEST_STATUS_LABELS[nextStatus].toLowerCase()}.`); await load(); }
    catch (statusError) { setError(statusError.message); } finally { setBusy(false); }
  }

  const total = Object.values(data.counts || {}).reduce((sum, count) => sum + count, 0);
  const tabs = [['open', 'Open'], ['in_progress', 'In progress'], ['resolved', 'Resolved'], ['', 'All']];
  return <div className="company-page support-inbox">
    <div className="company-page-heading"><div><div className="auth-kicker">HELP & SUPPORT</div><h1>Support inbox<span className="heading-period">.</span></h1><p className="page-lede">Requests from job seekers and companies. Replies are sent to the user by notification and email.</p></div></div>
    {notice && <div className="success-notice" role="status"><Check size={16} />{notice}</div>}
    {error && <div role="alert" className="form-error company-error">{error}</div>}
    <div className="seeker-tabs" role="tablist">{tabs.map(([id, label]) => <button key={label} role="tab" aria-selected={status === id} className={status === id ? 'active' : ''} onClick={() => { setStatus(id); setOpenId(null); }}>{label} <i>{id ? data.counts?.[id] || 0 : total}</i></button>)}</div>
    <div className="application-filters"><label><Search size={16} /><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by reference, subject, name, email or company" /></label></div>
    {loading ? <div className="workspace-loading">Loading requests…</div> : data.items.length ? <div className="record-list">{data.items.map(item => {
      const open = openId === item.id;
      return <article className={`record-card support-card ${open ? 'is-open' : ''}`} key={item.id} data-focus-id={item.id}>
        <span className="record-icon"><Mail size={18} /></span>
        <div className="record-main">
          <button className="support-card-toggle" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
            <div className="record-title-line"><h2>{item.subject}</h2><span className={`status-pill status-${supportStatusClass(item.status)}`}>{REQUEST_STATUS_LABELS[item.status] || item.status}</span></div>
            <p>{item.name}{item.company_name ? ` · ${item.company_name}` : ''} · {ROLE_LABELS[item.role] || item.role} · {item.email}</p>
            <small>{item.reference} · {timeAgo(item.created_at)}{item.replies?.length ? ` · ${item.replies.length} ${item.replies.length === 1 ? 'reply' : 'replies'}` : ''}</small>
          </button>
          {open && <div className="support-detail">
            <SupportThread item={item} />
            <form className="support-reply-form" onSubmit={event => { event.preventDefault(); reply(item, event.currentTarget); }}>
              <label>Reply to {item.name}<textarea name="message" rows="4" required minLength="2" maxLength="3000" placeholder="Write your reply. It's sent to the user's notifications and email." /></label>
              <div className="support-reply-actions">
                <label className="check-option"><input type="checkbox" name="resolve" defaultChecked={false} />Mark as resolved</label>
                <button className="button button-green small-action" disabled={busy}>{busy ? 'Sending…' : 'Send reply'} <ArrowRight size={14} /></button>
                {item.status !== 'resolved' ? <button type="button" className="text-button" disabled={busy} onClick={() => changeStatus(item, 'resolved')}>Resolve without reply</button> : <button type="button" className="text-button" disabled={busy} onClick={() => changeStatus(item, 'open')}>Reopen</button>}
              </div>
            </form>
          </div>}
        </div>
      </article>;
    })}</div> : <EmptyState title={search ? 'No requests match your search' : status === 'open' ? 'No open requests' : 'No requests here'} copy={status === 'open' && !search ? 'New support requests from job seekers and companies will appear here.' : 'Try another status or search.'} />}
  </div>;
}

function SettingsPanel({ user, token, onDelete }) {
  const [phone, setPhone] = useState(user.phone || '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [deleteMode, setDeleteMode] = useState(false);
  const [emailNotifications, setEmailNotifications] = useState(true);
  useEffect(() => {
    request('/api/account/preferences', null, token).then(preferences => setEmailNotifications(preferences.email_notifications)).catch(() => {});
  }, [token]);
  async function deleteAccount(event) {
    event.preventDefault();
    if (!window.confirm('Delete your account and its associated data? This cannot be undone.')) return;
    try {
      await request('/api/account', Object.fromEntries(new FormData(event.currentTarget).entries()), token, 'DELETE');
      onDelete();
    } catch (actionError) { setError(actionError.message); }
  }
  return <div className="content-page"><div className="auth-kicker">YOUR SPACE</div><h1>Settings<span className="heading-period">.</span></h1><p className="page-lede">Manage your account details, notifications, and security.</p>{message && <div className="success-notice"><Check size={16} />{message}</div>}{error && <div role="alert" className="form-error company-error">{error}</div>}<section className="settings-box"><div className="settings-box-head"><div><h2>Account details</h2><p>Your profile information</p></div><span className="verified-pill"><ShieldCheck size={14} /> Verified</span></div><div className="setting-field"><span>Name</span><strong>{user.name}</strong></div><div className="setting-field"><span>Email address</span><strong>{user.email}</strong></div><div className="setting-field"><span>Mobile number</span><strong>{phone ? formatPhone(phone) : 'Not added'}</strong></div><div className="setting-field"><span>Account type</span><strong>{user.role === 'admin' ? 'Administrator' : user.role === 'company' ? 'Company' : 'Job & internship applier'}</strong></div></section><section className="settings-box preference-box"><div className="settings-box-head"><div><h2>Email notifications</h2><p>Receive relevant account and opportunity updates.</p></div><label className="toggle"><input type="checkbox" checked={emailNotifications} aria-label="Email notifications" onChange={async event => { const enabled = event.target.checked; setEmailNotifications(enabled); try { await request('/api/account/preferences', { email_notifications: enabled }, token, 'PUT'); } catch (actionError) { setEmailNotifications(!enabled); setError(actionError.message); } }} /><span /></label></div></section><PhoneSettings token={token} phone={phone} onSaved={setPhone} /><ChangePassword token={token} email={user.email} phone={phone} onChanged={onDelete} />{user.role !== 'admin' && <section className="settings-box danger-zone"><div className="settings-box-head"><div><h2>Delete account</h2><p>Delete your account and associated {user.role === 'company' ? 'company recruitment' : 'profile'} data permanently.</p></div><Trash2 size={18} /></div>{deleteMode ? <form className="delete-confirm-form" onSubmit={deleteAccount}><label>Confirm with your password<PasswordInput name="password" required autoComplete="current-password" /></label><button className="button button-danger">Confirm account deletion</button><button type="button" className="text-button" onClick={() => setDeleteMode(false)}>Cancel</button></form> : <button className="button button-danger" onClick={() => setDeleteMode(true)}>Delete account</button>}</section>}</div>;
}

export default function App() {
  const [route, go] = useRoute();
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem('jobsphere_user') || 'null'); } catch { return null; }
  });
  const [token, setToken] = useState(() => localStorage.getItem('jobsphere_token'));
  const signedIn = Boolean(user && token);
  const path = route.path;

  useEffect(() => {
    if (!token || !user) return;
    request('/api/auth/me', null, token).then(setUser).catch(() => {
      localStorage.removeItem('jobsphere_token');
      localStorage.removeItem('jobsphere_user');
      setToken(null);
      setUser(null);
    });
  }, []);

  // Guards: the workspace needs a session; sign-in pages aren't needed once signed in.
  useEffect(() => {
    if (path.startsWith('/app') && !signedIn) go(path.length > 5 && path !== '/app/dashboard' ? `/login?next=${encodeURIComponent(path)}` : '/login', { replace: true });
    else if (['/login', '/signup', '/forgot-password'].includes(path) && signedIn) go(safeNext(route.params.get('next')), { replace: true });
    else if (path === '/app') go('/app/dashboard', { replace: true });
  }, [path, signedIn, go]);

  useEffect(() => {
    if (!path.startsWith('/app')) document.title = `JobSphere | ${PAGE_TITLES[path] || PAGE_TITLES['/']}`;
    window.scrollTo(0, 0);
  }, [path]);

  function openAuth(mode, role) {
    if (signedIn) { go('/app/dashboard'); return; }
    go(`/${mode === 'signup' ? 'signup' : 'login'}${role ? `?role=${role}` : ''}`);
  }
  // Only allow returning to pages inside the workspace (never an outside URL).
  function safeNext(next) { return next && /^\/app\/[a-z-]+$/.test(next) ? next : '/app/dashboard'; }
  function acceptAuth(result) {
    localStorage.setItem('jobsphere_token', result.access_token);
    localStorage.setItem('jobsphere_user', JSON.stringify(result.user));
    setToken(result.access_token);
    setUser(result.user);
    // Replace the sign-in page in history so Back doesn't return to the login form.
    go(safeNext(route.params.get('next')), { replace: true });
  }
  function logout() {
    localStorage.removeItem('jobsphere_token');
    localStorage.removeItem('jobsphere_user');
    setToken(null);
    setUser(null);
    go('/', { replace: true });
  }

  if (path.startsWith('/app/') && signedIn) return <Dashboard user={user} section={path.slice(5)} onNavigate={(next, options) => go(`/app/${next}`, options)} onLogout={logout} />;
  if (['/login', '/signup', '/forgot-password'].includes(path) && !signedIn) return <AuthPage key={route.params.get('role') || 'auth'} mode={path === '/signup' ? 'signup' : path === '/forgot-password' ? 'forgot' : 'login'} initialRole={route.params.get('role') || 'applier'} onModeChange={mode => { const next = route.params.get('next'); go(`${mode === 'signup' ? '/signup' : mode === 'forgot' ? '/forgot-password' : '/login'}${next ? `?next=${encodeURIComponent(next)}` : ''}`); }} onBack={() => go('/')} onSuccess={acceptAuth} />;
  if (path.startsWith('/app') || ['/login', '/signup', '/forgot-password'].includes(path)) return null; // redirecting
  return <Home onAuth={openAuth} />;
}
