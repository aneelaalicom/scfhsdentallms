import { useState } from 'react';
import { LoginPage } from './components/LoginPage';
import { McqExamPage } from './components/McqExamPage';
import { logoutRequest } from './services/api';

interface AuthState {
  token: string;
  username: string;
}

export default function App() {
  // Keep bearer token strictly in React memory (never localStorage or sessionStorage).
  const [auth, setAuth] = useState<AuthState | null>(null);

  function handleAuthenticated(token: string, username: string) {
    setAuth({ token, username });
  }

  async function handleLogout() {
    const activeToken = auth?.token;
    setAuth(null);
    if (activeToken) {
      try {
        await logoutRequest(activeToken);
      } catch {
        // Session state is already cleared client-side.
      }
    }
  }

  function handleUnauthorized() {
    setAuth(null);
  }

  if (!auth) {
    return <LoginPage onAuthenticated={handleAuthenticated} />;
  }

  return (
    <McqExamPage
      token={auth.token}
      username={auth.username}
      onLogout={() => void handleLogout()}
      onUnauthorized={handleUnauthorized}
    />
  );
}
