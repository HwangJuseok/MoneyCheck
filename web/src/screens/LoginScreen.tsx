// Signed-out screen (App phase 'login'): the landing page with the sign-in block (screens/landing/LoginPanel.tsx,
// moved there unchanged). The name stays so App.tsx and the style preview keep importing it.

import { LandingPage } from './landing/LandingPage'

export function LoginScreen() {
  return <LandingPage />
}
