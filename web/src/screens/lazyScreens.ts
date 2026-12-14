// Full screens shown only before the main screen (login, age check, 7-day suspension, first 가계부 setup), each
// in its own chunk: a signed-in user who goes straight to the main screen never downloads them.
// App.tsx starts loading one only when its phase comes up (see useLazyScreen there).

import { lazyView } from '../sheets/lazyView'

export const loginScreenView = lazyView(
  () => import('./LoginScreen'),
  (m) => m.LoginScreen,
)
export const ageGateScreenView = lazyView(
  () => import('./AgeGateScreen'),
  (m) => m.AgeGateScreen,
)
export const ageSuspendedScreenView = lazyView(
  () => import('./AgeSuspendedScreen'),
  (m) => m.AgeSuspendedScreen,
)
export const onboardingScreenView = lazyView(
  () => import('./Onboarding'),
  (m) => m.Onboarding,
)
