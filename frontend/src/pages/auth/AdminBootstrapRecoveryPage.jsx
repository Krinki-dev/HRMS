import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import api from '../../services/api';

export default function AdminBootstrapRecoveryPage() {
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const workspace = params.get('workspace') || '';
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (token) window.history.replaceState(null, document.title, window.location.pathname);
  }, [token]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!token || !workspace) {
      setError('This recovery link is incomplete. Request a new recovery link.');
      return;
    }
    if (password.length < 12 || password.length > 128
        || !/[a-z]/.test(password) || !/[A-Z]/.test(password)
        || !/[0-9]/.test(password) || !/[^A-Za-z0-9]/.test(password)) {
      setError('Use 12–128 characters with uppercase, lowercase, a number and a special character.');
      return;
    }
    if (password !== confirmPassword) {
      setError('The passwords do not match.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/v1/platform/admin-bootstrap/complete', { token, password });
      setCompleted(true);
      toast.success('Administrator password set successfully.');
    } catch (requestError) {
      setError(requestError.response?.data?.message || 'This recovery link is invalid, expired, or no longer eligible.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Recover administrator access</h1>
          <p className="text-gray-500 text-sm mt-2">Set a new password to complete secure workspace recovery.</p>
        </div>
        {completed ? (
          <div className="text-center space-y-4">
            <p className="text-gray-700 text-sm">Your workspace recovery is complete. You can now sign in.</p>
            <Link to="/login" className="block w-full bg-primary text-white font-semibold py-2.5 rounded-lg">Back to Login</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="bootstrap-password" className="block text-sm font-medium text-gray-700 mb-1">New password</label>
              <input id="bootstrap-password" type="password" autoComplete="new-password" value={password}
                onChange={(event) => setPassword(event.target.value)} required minLength={12} maxLength={128}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm" />
            </div>
            <div>
              <label htmlFor="bootstrap-confirm" className="block text-sm font-medium text-gray-700 mb-1">Confirm password</label>
              <input id="bootstrap-confirm" type="password" autoComplete="new-password" value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)} required minLength={12} maxLength={128}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm" />
            </div>
            <p className="text-xs text-gray-500">The secure link expires after 20 minutes and can be used only once. Password must contain 12–128 characters, including uppercase, lowercase, a number and a special character.</p>
            {error && <div role="alert" className="text-sm text-red-600">{error}</div>}
            <button type="submit" disabled={loading || !token || !workspace}
              className="w-full bg-primary hover:bg-primary-dark text-white font-semibold py-2.5 rounded-lg disabled:opacity-60">
              {loading ? 'Recovering workspace…' : 'Set password and recover workspace'}
            </button>
            <div className="text-center"><Link to="/login" className="text-sm text-gray-500 hover:text-primary">Back to Login</Link></div>
          </form>
        )}
      </div>
    </div>
  );
}
