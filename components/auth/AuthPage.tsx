"use client";
import type { Lang } from "@/lib/language";
import { useI18n } from "@/lib/i18n";

import { translate } from "@/lib/translations";


import Link from 'next/link';
import { PublicLink } from '@/components/axly/PublicLink';
import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, ChevronLeft, ChevronRight, Eye, EyeOff, Loader2, LockKeyhole, Sparkles } from 'lucide-react';
import { AxlyLogo } from '@/components/axly/AxlyMascot';
import styles from './auth.module.css';
import { readApi } from '@/lib/api-request';
import { trackSuccessfulRegistration } from '@/lib/analytics-client';

const stories = (lang: Lang) => [
  { title: translate(lang, "components.auth.AuthPage.great.ideas.are.shared"), text: translate(lang, "components.auth.AuthPage.find.your.team.s.best.prompts.get.inspired") },
  { title: translate(lang, "components.auth.AuthPage.your.next.breakthrough.is.here"), text: translate(lang, "components.auth.AuthPage.explore.the.library.discover.new.ways.to.work") },
  { title: translate(lang, "components.auth.AuthPage.one.prompt.can.change.everything"), text: translate(lang, "components.auth.AuthPage.share.your.expertise.exchange.ideas.with.your.team") },
];

const DEV_LOGIN_STORAGE_KEY = 'axly:dev-login';

function Showcase({ slide, onSlide }: { slide: number; onSlide: (index: number) => void }) {
  const { lang } = useI18n();

  return <aside className={styles.showcase} aria-label={translate(lang, "components.auth.AuthPage.discover.axly")}>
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
        <span className={styles.cardEyebrow}><span className={styles.sparkIcon}><Sparkles size={16} /></span> {" "}{translate(lang, "components.auth.AuthPage.the.power.of.the.community")}</span>
        <strong>{translate(lang, "components.auth.AuthPage.one.idea")}<br />{translate(lang, "components.auth.AuthPage.a.thousand.possibilities")}</strong>
        <span className={styles.smallCardFooter}><span className={styles.brandDot} /> {" "}{translate(lang, "components.auth.AuthPage.your.prompt.library")}</span>
      </div>
      <div className={styles.promptCard}>
        <div className={styles.promptTop}><span className={styles.cardEyebrow}>{translate(lang, "components.auth.AuthPage.prompt.of.the.day")}</span><span className={styles.promptTag}>{translate(lang, "components.auth.AuthPage.creativity")}</span></div>
        <h3>{translate(lang, "components.auth.AuthPage.what.if.we.saw.things")}<br />{translate(lang, "components.auth.AuthPage.differently")}</h3>
        <p>{translate(lang, "components.auth.AuthPage.suggest.three.original.angles.to.present")}<br className={styles.desktopBreak} /> {" "}{translate(lang, "components.auth.AuthPage.this.idea.to.our.team")}</p>
        <div className={styles.promptBottom}><span className={styles.avatars}><span>AM</span><span>JL</span><span>SC</span></span><span>{translate(lang, "components.auth.AuthPage.imagined.together")}</span><span className={styles.circleArrow}><ArrowRight size={16} /></span></div>
      </div>
      <div className={styles.savedCard}><span className={styles.checkIcon}><Check size={20} /></span><div><strong>{translate(lang, "components.auth.AuthPage.a.gem.worth.keeping")}</strong><span>{translate(lang, "components.auth.AuthPage.find.it.in.your.favorites")}</span></div></div>
    </div>
    <div className={styles.story}>
      <span className={styles.storyEyebrow}>{translate(lang, "components.auth.AuthPage.your.team.s.prompt.playground")}</span>
      <h2>{stories(lang)[slide].title}</h2>
      <p>{stories(lang)[slide].text}</p>
      <div className={styles.carousel}>
        <button type="button" aria-label={translate(lang, "components.auth.AuthPage.previous.slide")} onClick={() => onSlide((slide + stories(lang).length - 1) % stories(lang).length)}><ChevronLeft size={20} /></button>
        <div className={styles.dots}>{stories(lang).map((story, index) => <button key={story.title} type="button" aria-label={translate(lang, 'ui.auth.slide', { number: index + 1 })} aria-pressed={index === slide} onClick={() => onSlide(index)} className={index === slide ? styles.activeDot : ''} />)}</div>
        <button type="button" aria-label={translate(lang, "components.auth.AuthPage.next.slide")} onClick={() => onSlide((slide + 1) % stories(lang).length)}><ChevronRight size={20} /></button>
      </div>
    </div>
  </aside>;
}

type Credentials = { email: FormDataEntryValue | null; password: FormDataEntryValue | null; name: FormDataEntryValue | null; remember: boolean };

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { lang } = useI18n();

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
  const [verification, setVerification] = useState<{ email: string; sent: boolean; credentials: Credentials } | null>(null);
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
      setNotice(translate(lang, "components.auth.AccountRecoveryPage.your.password.has.been.changed.sign.in.again"));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    readApi<{setupRequired:boolean}>(fetch,'/api/auth/register', { signal: controller.signal }).then(data => setSetup(data.setupRequired === true)).catch(error => {
      if (error.name !== 'AbortError') setError(translate(lang, "components.auth.AuthPage.the.server.is.unavailable.try.again.in.a"));
    });
    return () => controller.abort();
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(''); setBusy(true);
    const form = new FormData(event.currentTarget);
    const body: Credentials = { email: form.get('email'), password: form.get('password'), name: form.get('name'), remember: register || form.get('remember') === 'on' };
    try {
      if (register && !accountCreated) {
        const created = await readApi<{ emailVerificationSent?: boolean }>(fetch,'/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
        setAccountCreated(true);
        trackSuccessfulRegistration();
        // Tell the member about the verification email before signing them in.
        setVerification({ email: String(body.email ?? ''), sent: created.emailVerificationSent === true, credentials: body });
        return;
      }
      await signIn(body);
    } catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.auth.AuthPage.unable.to.sign.in.try.again")); }
    finally { setBusy(false); }
  }

  async function signIn(body: Credentials) {
    await readApi(fetch,'/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (devLogin) {
      try { localStorage.setItem(DEV_LOGIN_STORAGE_KEY, JSON.stringify({ email: body.email, password: body.password })); } catch { /* Login still succeeds without storage. */ }
    }
    const next = new URLSearchParams(window.location.search).get('next') ?? '/';
    window.location.assign(next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') ? next : '/');
  }

  async function continueToApp() {
    if (!verification || busy) return;
    setError(''); setBusy(true);
    try { await signIn(verification.credentials); }
    catch (e) { setError(e instanceof Error ? e.message : translate(lang, "components.auth.AuthPage.unable.to.sign.in.try.again")); }
    finally { setBusy(false); }
  }

  return <main className={`${styles.page}${register ? ` ${styles.registration}` : ''}`}>
    <section className={styles.formPanel} aria-labelledby="auth-title">
      <div className={styles.formInner}>
        <PublicLink href="/" className={styles.brand} aria-label={translate(lang, "AxlyApp.axly.home")}><AxlyLogo compact /><span>Axly<span className={styles.brandPeriod}>.</span></span></PublicLink>
        <div className={styles.formContent}>
          <span className={styles.eyebrow}>{register ? translate(lang, "components.auth.AuthPage.your.next.great.idea.starts.here") : translate(lang, "components.auth.AuthPage.your.space.your.ideas.your.team")}</span>
          <h1 id="auth-title">{verification ? translate(lang, "components.auth.AuthPage.check.your.email.inbox") : register ? translate(lang, "components.auth.AuthPage.let.s.get.to.know.each.other") : translate(lang, "components.auth.AuthPage.welcome.back")}</h1>
          {!verification && <p className={styles.intro}>{register ? translate(lang, "components.auth.AuthPage.already.on.the.team") : translate(lang, "components.auth.AuthPage.no.account.yet")}<Link href={register ? '/login' : '/register'}>{register ? translate(lang, "AxlyApp.sign.in") : translate(lang, "components.auth.AuthPage.create.an.account")}</Link></p>}
          {setup && !verification && <p className={styles.setupNote}>{register ? translate(lang, "components.auth.AuthPage.welcome.this.first.account.will.be.an.administrator") : <>{translate(lang, "components.auth.AuthPage.your.workspace.is.ready")}{" "}<Link href="/register">{translate(lang, "components.auth.AuthPage.create.the.first.administrator.account")}</Link></>}</p>}
          {verification ? <div className={styles.form} role="status">
            <p className={styles.setupNote}><Check size={16} aria-hidden /> {" "}{translate(lang, "components.auth.AuthPage.your.account.has.been.created")}</p>
            {verification.sent
              ? <p className={styles.intro}>{translate(lang, "components.auth.AuthPage.a.verification.email.has.just.been.sent.to")}{" "}<strong>{verification.email}</strong>{translate(lang, "components.auth.AuthPage.click.its.link.to.confirm.your.address.you")}</p>
              : <p className={styles.intro}>{translate(lang, "components.auth.AuthPage.the.verification.email.could.not.be.sent.right")}</p>}
            <p className={styles.help}>{translate(lang, "components.auth.AuthPage.meanwhile.you.can.already.explore.axly.copy.prompts")}</p>
            {error && <p role="alert" className={styles.error}>{error}</p>}
            <button type="button" className={styles.submit} onClick={() => void continueToApp()} disabled={busy}>{busy ? <><Loader2 size={18} className={styles.spinner} /> {" "}{translate(lang, "components.auth.AuthPage.just.a.moment")}</> : <>{translate(lang, "components.auth.AuthPage.continue.to.axly")}<ArrowRight size={18} /></>}</button>
          </div> : <form method="post" onSubmit={submit} className={styles.form}>
            <fieldset disabled={busy}>
              {register && <div className={styles.field}><label htmlFor="auth-name">{translate(lang, "AccountsView.full.name")}</label><input id="auth-name" name="name" placeholder={translate(lang, "components.auth.AuthPage.your.first.and.last.name")} required minLength={2} maxLength={80} autoComplete="name" /></div>}
              <div className={styles.field}><label htmlFor="auth-email">{translate(lang, "AccountsView.email.address")}</label><input id="auth-email" name="email" type="email" placeholder={translate(lang, "components.auth.AuthPage.you.company.com")} required maxLength={254} autoComplete="username" autoCapitalize="none" spellCheck={false} value={email} onChange={event => setEmail(event.target.value)} /></div>
              <div className={styles.field}>
                <label htmlFor="auth-password">{translate(lang, "components.auth.AuthPage.password")}</label>
                <div className={styles.passwordField}><input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} placeholder={register ? translate(lang, "components.auth.AuthPage.choose.a.password") : translate(lang, "components.auth.AuthPage.your.password")} required minLength={register && !accountCreated ? 12 : 1} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} aria-describedby={register ? 'password-help' : undefined} value={password} onChange={event => setPassword(event.target.value)} /><button type="button" aria-label={showPassword ? translate(lang, "components.auth.AuthPage.hide.password") : translate(lang, "components.auth.AuthPage.show.password")} aria-pressed={showPassword} onClick={() => setShowPassword(!showPassword)}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></div>
                {register && <p id="password-help" className={styles.help}>{translate(lang, "components.auth.AuthPage.at.least.12.characters.to.protect.your.ideas")}</p>}
              </div>
              {!register && <label className={styles.remember}><input type="checkbox" name="remember" defaultChecked /><span>{translate(lang, "components.auth.AuthPage.remember.me.for.7.days")}</span></label>}
              {!register && <Link href="/forgot-password" className={styles.backLink}>{translate(lang, "components.auth.AuthPage.forgot.password")}</Link>}
              {notice && <p role="status" className={styles.help}>{notice}</p>}
              {devLogin && <p className={styles.help}>{translate(lang, "components.auth.AuthPage.dev.mode.credentials.are.remembered.in.this.browser")}{" "}{savedDevLogin && <button type="button" onClick={clearDevLogin}>{translate(lang, "components.auth.AuthPage.clear.saved.credentials")}</button>}</p>}
              {error && <p role="alert" className={styles.error}>{accountCreated ? translate(lang, "components.auth.AuthPage.your.account.has.been.created.481f06") : ''}{error}</p>}
              <button type="submit" className={styles.submit}>{busy ? <><Loader2 size={18} className={styles.spinner} /> {" "}{translate(lang, "components.auth.AuthPage.just.a.moment")}</> : <>{register && !accountCreated ? translate(lang, "components.auth.AuthPage.create.my.account") : translate(lang, "AxlyApp.sign.in")}<ArrowRight size={18} /></>}</button>
            </fieldset>
          </form>}
          <div className={styles.secure}><LockKeyhole size={14} /><span>{translate(lang, "components.auth.AuthPage.your.ideas.are.in.good.hands")}</span></div>
          {register && <Link href="/login" className={styles.backLink}><ArrowLeft size={15} /> {" "}{translate(lang, "components.auth.AccountRecoveryPage.back.to.sign.in")}</Link>}
        </div>
        <footer className={styles.footer}><span>© {new Date().getUTCFullYear()} Axly</span><span>{translate(lang, "components.auth.AuthPage.a.space.to.do.better.together")}</span></footer>
      </div>
    </section>
    <Showcase slide={slide} onSlide={setSlide} />
  </main>;
}
