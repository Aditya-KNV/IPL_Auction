import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell, { AuthField } from '../components/auth/AuthShell';
import GavelIntro, { hammerRect } from '../components/auth/GavelIntro';

const FIELDS = [
  { key: 'username',        label: 'Username',         type: 'text',     placeholder: 'e.g. rohit_45',    auto: 'username'    },
  { key: 'password',        label: 'Password',         type: 'password', placeholder: 'Min. 6 characters',auto: 'new-password', toggle: true },
  { key: 'confirmPassword', label: 'Confirm password', type: 'password', placeholder: 'Re-enter password',auto: 'new-password', toggle: true },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate     = useNavigate();

  const [form, setForm]        = useState({ username: '', password: '', confirmPassword: '' });
  const [shown, setShown]      = useState({ password: false, confirmPassword: false });
  const [errors, setErrors]    = useState({});
  const [serverErr, setSrvErr] = useState('');
  const [loading, setLoading]  = useState(false);
  const [why, setWhy]          = useState(false);
  const [intro, setIntro]      = useState(null); // the gavel animation, once the account exists

  const validate = () => {
    const e = {};
    if (!form.username.trim())                e.username        = 'Username is required';
    else if (form.username.trim().length < 3) e.username        = 'Min. 3 characters';
    if (!form.password)                       e.password        = 'Password is required';
    else if (form.password.length < 6)        e.password        = 'Min. 6 characters';
    if (!form.confirmPassword)                e.confirmPassword = 'Please confirm';
    else if (form.password !== form.confirmPassword) e.confirmPassword = "Passwords don't match";
    return e;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const fieldErrors = validate();
    if (Object.keys(fieldErrors).length) { setErrors(fieldErrors); return; }
    setErrors({}); setSrvErr(''); setLoading(true);
    try {
      await register(form.username, form.password);
      setIntro({ from: hammerRect() });
    } catch (err) {
      setSrvErr(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const set = (field) => (e) => {
    setForm(f => ({ ...f, [field]: e.target.value }));
    if (errors[field]) setErrors(err => ({ ...err, [field]: '' }));
    setSrvErr('');
  };

  return (
    <AuthShell mode="signup" heading="Join the auction" busy={loading || !!intro} error={serverErr} onSubmit={handleSubmit}
      cta={loading || intro ? 'Creating account…' : 'Create account'}>
      {FIELDS.map(({ key, label, type, placeholder, auto, toggle }) => (
        <AuthField key={key} id={key} label={label} type={type} autoComplete={auto} placeholder={placeholder}
          value={form[key]} onChange={set(key)} error={errors[key]}
          shown={shown[key]}
          onToggle={toggle ? () => setShown(s => ({ ...s, [key]: !s[key] })) : undefined} />
      ))}
      <div className="-mt-1">
        <button type="button" onClick={() => setWhy(v => !v)} aria-expanded={why}
          className="inline-flex items-center gap-2 text-sm font-bold underline-offset-2 hover:underline">
          <span aria-hidden="true" className="inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-current text-xs font-black leading-none">i</span>
          Why do I need an account?
        </button>
        {why && (
          <p role="note" className="mt-2 border-2 border-current px-3 py-2 text-sm font-semibold leading-snug">
            So you can switch devices in the middle of an auction. Sign in on your phone or laptop and you
            land back in your room with your team, exactly where you left off.
          </p>
        )}
      </div>
      {intro && <GavelIntro from={intro.from} onDone={() => navigate('/')} />}
    </AuthShell>
  );
}
