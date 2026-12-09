import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  const logout = useCallback(() => {
    setToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    if (getToken()) {
      api('/me')
        .then(({ user }) => setUser(user))
        .catch(() => setToken(null))
        .finally(() => setLoading(false));
    }
    const onUnauthorized = () => logout();
    window.addEventListener('lineage:unauthorized', onUnauthorized);
    return () => window.removeEventListener('lineage:unauthorized', onUnauthorized);
  }, [logout]);

  const login = async (email, password) => {
    const { token, user } = await api('/auth/login', { method: 'POST', body: { email, password } });
    setToken(token);
    setUser(user);
  };

  const register = async (fields) => {
    const { token, user } = await api('/auth/register', { method: 'POST', body: fields });
    setToken(token);
    setUser(user);
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
