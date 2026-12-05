import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell, { AuthField } from '../components/auth/AuthShell';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate  = useNavigate();
  const [form, setForm]         = useState({ email: '', password: '' });
  const [showPassword, setShow] = useState(false);
  const [error, setError]       = useState('');
  const [loading, setLoading]   = useState(false);

  const validate = () => {
    if (!form.email || !form.password) return 'All fields are required';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) return 'Invalid email address';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = validate();
    if (err) { setError(err); return; }
    setError('');
    setLoading(true);
    try {
      await login(form.email, form.password);
      navigate('/');
    } catch (err) {
      setError(err.response?.data?.message || 'Login failed');
    } finally {
      setLoading(false);
    }
  };

  const set = (field) => (e) => { setForm(f => ({ ...f, [field]: e.target.value })); setError(''); };

  return (
    <AuthShell mode="signin" heading="Welcome back" busy={loading} error={error} onSubmit={handleSubmit}
      cta={loading ? 'Signing in…' : 'Sign in'}>
      <AuthField id="email" label="Email address" type="email" autoComplete="email"
        placeholder="you@example.com" value={form.email} onChange={set('email')} />
      <AuthField id="password" label="Password" type="password" autoComplete="current-password"
        placeholder="Enter your password" value={form.password} onChange={set('password')}
        shown={showPassword} onToggle={() => setShow(v => !v)} />
    </AuthShell>
  );
}
