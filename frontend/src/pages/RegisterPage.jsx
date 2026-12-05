import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AuthShell, { AuthField } from '../components/auth/AuthShell';

const FIELDS = [
  { key: 'username',        label: 'Username',         type: 'text',     placeholder: 'e.g. rohit_45',    auto: 'username'    },
  { key: 'email',           label: 'Email address',    type: 'email',    placeholder: 'you@example.com',  auto: 'email'       },
  { key: 'password',        label: 'Password',         type: 'password', placeholder: 'Min. 6 characters',auto: 'new-password', toggle: true },
  { key: 'confirmPassword', label: 'Confirm password', type: 'password', placeholder: 'Re-enter password',auto: 'new-password', toggle: true },
];

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate     = useNavigate();

  const [form, setForm]        = useState({ username: '', email: '', password: '', confirmPassword: '' });
  const [shown, setShown]      = useState({ password: false, confirmPassword: false });
  const [errors, setErrors]    = useState({});
  const [serverErr, setSrvErr] = useState('');
  const [loading, setLoading]  = useState(false);

  const validate = () => {
    const e = {};
    if (!form.username.trim())                e.username        = 'Username is required';
    else if (form.username.trim().length < 3) e.username        = 'Min. 3 characters';
    if (!form.email)                          e.email           = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email)) e.email = 'Invalid email';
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
      await register(form.username, form.email, form.password);
      navigate('/');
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
    <AuthShell mode="signup" heading="Join the auction" busy={loading} error={serverErr} onSubmit={handleSubmit}
      cta={loading ? 'Creating account…' : 'Create account'}>
      {FIELDS.map(({ key, label, type, placeholder, auto, toggle }) => (
        <AuthField key={key} id={key} label={label} type={type} autoComplete={auto} placeholder={placeholder}
          value={form[key]} onChange={set(key)} error={errors[key]}
          shown={shown[key]}
          onToggle={toggle ? () => setShown(s => ({ ...s, [key]: !s[key] })) : undefined} />
      ))}
    </AuthShell>
  );
}
