// Developer conveniences (the sign-in code shown on screen, the "add money instantly" button) are on while developing
// (__DEV__) and in STAGING builds, where there is no SMS provider and the money is fake. A production build has neither:
// EAS only sets EXPO_PUBLIC_STAGING in the "preview" profile (eas.json), and the production server never returns a code.
export const DEV_TOOLS = __DEV__ || process.env.EXPO_PUBLIC_STAGING === '1';
