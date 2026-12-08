import { useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'react-hot-toast';
import api from '../../services/api';

export default function AdminBootstrapRequestPage() {
  const [email, setEmail] = useState('');
  const [workspace, setWorkspace] = useState('');
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    if (!email.trim() || !workspace.trim()) {
      setError('Enter the administrator email and workspace subdomain.');
      return;
    }
    setLoading(true);
    try {
      await api.post('/v1/platform/admin-bootstrap/request', {
        email: email.trim().toLowerCase(),
        subdomain: workspace.trim().toLowerCase(),
      });
      setSubmitted(true);
      toast.success('If the workspace is eligible, a recovery link will be sent.');
    } catch {
      // Deliberately display the same result for unknown and eligible accounts.
      setSubmitted(true);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl p-8">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-gray-900">Recover workspace administrator</h1>
          <p className="text-gray-500 text-sm mt-2">For an inactive workspace that cannot use the normal password reset flow.</p>
        </div>
        {submitted ? (
          <div className="text-center space-y-4">
            <p className="text-gray-700 text-sm">If the administrator account is eligible for recovery, a secure setup link will be sent to its registered email address. Check your inbox and spam folder.</p>
            <Link to="/login" className="text-primary text-sm hover:underline">Back to Login</Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="bootstrap-email" className="block text-sm font-medium text-gray-700 mb-1">Registered administrator email</label>
              <input id="bootstrap-email" type="email" autoComplete="email" value={email}
                onChange={(event) => setEmail(event.target.value)} required maxLength={254}
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm" />
            </div>
            <div>
              <label htmlFor="bootstrap-workspace" className="block text-sm font-medium text-gray-700 mb-1">Workspace subdomain</label>
              <input id="bootstrap-workspace" value={workspace}
                onChange={(event) => setWorkspace(event.target.value)} required maxLength={63}
                placeholder="your-company" autoComplete="organization"
                className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-sm" />
              <p className="text-xs text-gray-500 mt-1">Enter only the subdomain, not the full website address.</p>
            </div>
            {error && <div role="alert" className="text-sm text-red-600">{error}</div>}
            <button type="submit" disabled={loading}
              className="w-full bg-primary hover:bg-primary-dark text-white font-semibold py-2.5 rounded-lg disabled:opacity-60">
              {loading ? 'Submitting…' : 'Send secure recovery link'}
            </button>
            <div className="text-center"><Link to="/login" className="text-sm text-gray-500 hover:text-primary">Back to Login</Link></div>
          </form>
        )}
      </div>
    </div>
  );
}
