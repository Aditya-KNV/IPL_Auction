import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell, { AuthField } from '../components/auth/AuthShell';
import GavelIntro, { hammerRect } from '../components/auth/GavelIntro';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate  = useNavigate();
  const [form, setForm]         = useState({ identifier: '', password: '' });
  const [showPassword, setShow] = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);
  const [intro, setIntro]       = useState(null); // the gavel animation, once signed in

  const validate = () => {
    if (!form.identifier.trim() || !form.password) return 'All fields are required';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = validate();
    if (err) { setError(err); return; }
    setError('');
    setLoading(true);
    try {
      await login(form.identifier, form.password);
      setIntro({ from: hammerRect() });
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const set = (field) => (e) => { setForm(f => ({ ...f, [field]: e.target.value })); setError(''); };

  return (
    <AuthShell mode="signin" heading="Welcome back" busy={loading || !!intro} error={error} onSubmit={handleSubmit}
      cta={loading || intro ? 'Signing in…' : 'Sign in'}>
      <AuthField id="identifier" label="Username" type="text" autoComplete="username"
        placeholder="Your username" value={form.identifier} onChange={set('identifier')} />
      <AuthField id="password" label="Password" type="password" autoComplete="current-password"
        placeholder="Enter your password" value={form.password} onChange={set('password')}
        shown={showPassword} onToggle={() => setShow(v => !v)} />
      {intro && <GavelIntro from={intro.from} onDone={() => navigate('/')} />}
    </AuthShell>
  );
}
