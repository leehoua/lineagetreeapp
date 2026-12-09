import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import AuthPage from './pages/AuthPage.jsx';
import TreePage from './pages/TreePage.jsx';
import { themeVars } from './themes.js';

function Gate() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="app app--center" style={themeVars('classic')}>
        <div className="spinner" />
      </div>
    );
  }
  // key on user id so switching accounts fully resets the tree view
  return user ? <TreePage key={user.id} /> : <AuthPage />;
}

export default function App() {
  return (
    <AuthProvider>
      <Gate />
    </AuthProvider>
  );
}
