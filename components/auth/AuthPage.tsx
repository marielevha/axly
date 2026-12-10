"use client";

import Link from 'next/link';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, LockKeyhole, Sparkles } from 'lucide-react';
import { AxlyLogo } from '@/components/axly/AxlyMascot';
import styles from './auth.module.css';
import { readApi } from '@/lib/api-request';

const stories = [
  { title: 'Les bonnes idées se partagent.', text: 'Retrouvez les meilleurs prompts de votre équipe. Inspirez-vous, créez et faites grandir vos idées ensemble.' },
  { title: 'Votre prochain déclic est ici.', text: 'Explorez la bibliothèque, découvrez de nouvelles façons de travailler et gardez vos pépites à portée de main.' },
  { title: 'Un prompt peut tout changer.', text: 'Partagez votre savoir-faire, échangez avec votre équipe et transformez une bonne idée en ressource collective.' },
];

const DEV_LOGIN_STORAGE_KEY = 'axly:dev-login';

function Showcase({ slide, onSlide }: { slide: number; onSlide: (index: number) => void }) {
  return <aside className={styles.showcase} aria-label="Découvrez Axly">
    <div className={styles.art} aria-hidden="true">
      <svg viewBox="0 0 800 1000" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id="auth-sculpture" x1="0" y1="0" x2="1" y2="1"><stop stopColor="#FED7AA" /><stop offset=".36" stopColor="#EB6739" /><stop offset=".7" stopColor="#C24B22" /><stop offset="1" stopColor="#012D48" /></linearGradient>
          <linearGradient id="auth-rib" x1="0" y1="0" x2="1" y2=".6"><stop stopColor="#FFE7CA" /><stop offset=".45" stopColor="#EB6739" /><stop offset="1" stopColor="#743A2A" /></linearGradient>
          <linearGradient id="auth-shade" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#001E30" stopOpacity="0" /><stop offset="1" stopColor="#001E30" stopOpacity=".88" /></linearGradient>
        </defs>
        <path d="M-120 -80 C230 -160 650 -30 845 160 L860 590 C590 920 170 930 -100 680Z" fill="url(#auth-sculpture)" />
        {Array.from({ length: 75 }, (_, i) => {
          const x = -340 + i * 17;
          return <path key={i} d={`M ${x} -140 C ${x + 830} 40 ${x + 830} 260 ${x + 505} 415 S ${x + 215} 755 ${x + 200} 850`} fill="none" stroke="url(#auth-rib)" strokeWidth="11" />;
        })}
        {Array.from({ length: 75 }, (_, i) => {
          const x = -334 + i * 17;
          return <path key={i} d={`M ${x} -140 C ${x + 830} 40 ${x + 830} 260 ${x + 505} 415 S ${x + 215} 755 ${x + 200} 850`} fill="none" stroke="#012D48" strokeOpacity=".72" strokeWidth="4" />;
        })}
        <rect width="800" height="1000" fill="url(#auth-shade)" />
      </svg>
    </div>
    <div className={styles.preview} aria-hidden="true">
      <div className={styles.smallCard}>
        <span className={styles.cardEyebrow}><span className={styles.sparkIcon}><Sparkles size={16} /></span> Le pouvoir du collectif</span>
        <strong>Une idée.<br />Mille possibilités.</strong>
        <span className={styles.smallCardFooter}><span className={styles.brandDot} /> Votre bibliothèque de prompts</span>
      </div>
      <div className={styles.promptCard}>
        <div className={styles.promptTop}><span className={styles.cardEyebrow}>LE PROMPT DU JOUR</span><span className={styles.promptTag}>Créativité</span></div>
        <h3>Et si on voyait les choses<br />autrement ?</h3>
        <p>Propose trois angles originaux pour présenter<br className={styles.desktopBreak} /> cette idée à notre équipe…</p>
        <div className={styles.promptBottom}><span className={styles.avatars}><span>AM</span><span>JL</span><span>SC</span></span><span>Imaginé ensemble.</span><span className={styles.circleArrow}><ArrowRight size={16} /></span></div>
      </div>
      <div className={styles.savedCard}><span className={styles.checkIcon}><Check size={20} /></span><div><strong>Une pépite à garder.</strong><span>À retrouver dans vos favoris</span></div></div>
    </div>
    <div className={styles.story}>
      <span className={styles.storyEyebrow}>LE PROMPT PLAYGROUND DE VOTRE ÉQUIPE</span>
      <h2>{stories[slide].title}</h2>
      <p>{stories[slide].text}</p>
      <div className={styles.carousel}>
        <button type="button" aria-label="Présentation précédente" onClick={() => onSlide((slide + stories.length - 1) % stories.length)}><ChevronLeft size={20} /></button>
        <div className={styles.dots}>{stories.map((story, index) => <button key={story.title} type="button" aria-label={`Présentation ${index + 1}`} aria-pressed={index === slide} onClick={() => onSlide(index)} className={index === slide ? styles.activeDot : ''} />)}</div>
        <button type="button" aria-label="Présentation suivante" onClick={() => onSlide((slide + 1) % stories.length)}><ChevronRight size={20} /></button>
      </div>
    </div>
  </aside>;
}

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const register = mode === 'register';
  const devLogin = process.env.NODE_ENV === 'development' && !register;
  const [email, setEmail] = useState(devLogin ? 'admin@axly.local' : '');
  const [password, setPassword] = useState('');
  const [savedDevLogin, setSavedDevLogin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [setup, setSetup] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [accountCreated, setAccountCreated] = useState(false);
  const [notice, setNotice] = useState('');
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    if (!devLogin) { setEmail(''); setPassword(''); setSavedDevLogin(false); return; }
    try {
      const saved = JSON.parse(localStorage.getItem(DEV_LOGIN_STORAGE_KEY) ?? 'null');
      if (typeof saved?.email === 'string' && typeof saved?.password === 'string' && saved.email.length <= 254 && saved.password.length <= 128) {
        setEmail(saved.email); setPassword(saved.password); setSavedDevLogin(true);
      }
    } catch { /* Browser storage is optional. */ }
  }, [devLogin]);

  function clearDevLogin() {
    try { localStorage.removeItem(DEV_LOGIN_STORAGE_KEY); } catch { /* Storage can be unavailable. */ }
    setEmail(''); setPassword(''); setSavedDevLogin(false);
  }

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('password') === 'changed') {
      clearDevLogin();
      setNotice('Votre mot de passe a été changé. Reconnectez-vous avec votre nouveau mot de passe.');
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readApi<{setupRequired:boolean}>(fetch,'/api/auth/register', { signal: controller.signal }).then(data => setSetup(data.setupRequired === true)).catch(error => {
      if (error.name !== 'AbortError') setError('Le serveur est indisponible. Réessayez dans quelques instants.');
    });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(''); setBusy(true);
    const form = new FormData(event.currentTarget);
    const body = { email: form.get('email'), password: form.get('password'), name: form.get('name'), remember: register || form.get('remember') === 'on' };
    try {
      if (register && !accountCreated) {
        await readApi(fetch,'/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        setAccountCreated(true);
      }
      await readApi(fetch,'/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (devLogin) {
        try { localStorage.setItem(DEV_LOGIN_STORAGE_KEY, JSON.stringify({ email: body.email, password: body.password })); } catch { /* Login still succeeds without storage. */ }
      }
      const next = new URLSearchParams(window.location.search).get('next') ?? '/';
      window.location.assign(next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/');
    } catch (e) { setError(e instanceof Error ? e.message : 'Connexion impossible. Réessayez.'); }
    finally { setBusy(false); }
  }

  return <main className={styles.page}>
    <section className={styles.formPanel} aria-labelledby="auth-title">
      <div className={styles.formInner}>
        <Link href="/login" className={styles.brand} aria-label="Axly — connexion"><AxlyLogo compact /><span>Axly<span className={styles.brandPeriod}>.</span></span></Link>
        <div className={styles.formContent}>
          <span className={styles.eyebrow}>{register ? 'VOTRE PROCHAINE BONNE IDÉE COMMENCE ICI' : 'VOTRE ESPACE, VOS IDÉES, VOTRE ÉQUIPE'}</span>
          <h1 id="auth-title">{register ? 'Faisons connaissance.' : 'Heureux de vous revoir.'}</h1>
          <p className={styles.intro}>{register ? 'Déjà dans l’équipe ? ' : 'Pas encore de compte ? '}<Link href={register ? '/login' : '/register'}>{register ? 'Se connecter' : 'Créer un compte'}</Link></p>
          {setup && <p className={styles.setupNote}>{register ? 'Bienvenue ! Ce premier compte sera administrateur.' : <>Votre espace est prêt. <Link href="/register">Créez le premier compte administrateur.</Link></>}</p>}
          <form method="post" onSubmit={submit} className={styles.form}>
            <fieldset disabled={busy}>
              {register && <div className={styles.field}><label htmlFor="auth-name">Nom complet</label><input id="auth-name" name="name" placeholder="Votre prénom et votre nom" required minLength={2} maxLength={80} autoComplete="name" /></div>}
              <div className={styles.field}><label htmlFor="auth-email">Adresse e-mail</label><input id="auth-email" name="email" type="email" placeholder="vous@entreprise.com" required maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} /></div>
              <div className={styles.field}>
                <label htmlFor="auth-password">Mot de passe</label>
                <div className={styles.passwordField}><input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} placeholder={register ? 'Choisissez un mot de passe' : 'Votre mot de passe'} required minLength={register && !accountCreated ? 12 : 1} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} aria-describedby={register ? 'password-help' : undefined} value={password} onChange={event => setPassword(event.target.value)} /><button type="button" aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
                {register && <p id="password-help" className={styles.help}>Au moins 12 caractères pour protéger vos idées.</p>}
              </div>
              {!register && <label className={styles.remember}><input type="checkbox" name="remember" defaultChecked /><span>Rester connecté pendant 7 jours</span></label>}
              {!register && <Link href="/forgot-password" className={styles.backLink}>Mot de passe oublié ?</Link>}
              {notice && <p role="status" className={styles.help}>{notice}</p>}
              {devLogin && <p className={styles.help}>Mode dev : identifiants mémorisés dans ce navigateur après connexion. {savedDevLogin && <button type="button" onClick={clearDevLogin}>Effacer les identifiants mémorisés</button>}</p>}
              {error && <p role="alert" className={styles.error}>{accountCreated ? 'Votre compte est créé. ' : ''}{error}</p>}
              <button type="submit" className={styles.submit}>{busy ? <><Loader2 size={18} className={styles.spinner} /> Un instant…</> : <>{register && !accountCreated ? 'Créer mon compte' : 'Se connecter'}<ArrowRight size={18} /></>}</button>
            </fieldset>
          </form>
          <div className={styles.secure}><LockKeyhole size={14} /><span>Vos idées sont entre de bonnes mains.</span></div>
          {register && <Link href="/login" className={styles.backLink}><ArrowLeft size={15} /> Retour à la connexion</Link>}
        </div>
        <footer className={styles.footer}><span>© {new Date().getUTCFullYear()} Axly</span><span>Un espace pour faire mieux, ensemble.</span></footer>
      </div>
    </section>
    <Showcase slide={slide} onSlide={setSlide} />
  </main>;
}
