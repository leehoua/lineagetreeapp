import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../api.js';
import { uploadPersonPhoto } from '../utils/photos.js';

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

  /**
   * Create the account (with the "About you" details), then add the optional photo to the new
   * tree before showing it. A failed photo upload never blocks the sign-up: it can be added later.
   * Returns { photoFailed } so the page can mention it.
   */
  const register = async (fields, photoFile) => {
    const { token, user } = await api('/auth/register', { method: 'POST', body: fields });
    setToken(token);
    let photoFailed = false;
    if (photoFile) {
      try {
        const url = await uploadPersonPhoto(photoFile);
        const { tree } = await api('/tree');
        tree.people[tree.rootId] = { ...tree.people[tree.rootId], photo: url };
        await api('/tree', { method: 'PUT', body: { tree } });
      } catch (err) {
        console.warn('Profile photo upload failed:', err);
        photoFailed = true;
      }
    }
    setUser(user);
    return { photoFailed };
  };

  return (
    <AuthContext.Provider value={{ user, setUser, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
