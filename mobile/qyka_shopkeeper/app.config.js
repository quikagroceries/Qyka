// The app's config is app.json plus anything that must come from the environment rather than be committed.
// The Android map needs a Google "Maps SDK for Android" key at BUILD time; set GOOGLE_MAPS_ANDROID_API_KEY in the
// environment (or in EAS secrets) when building. Expo Go has its own map key, so development in Expo Go needs none.
//
// google-services.json (Firebase, for push on Android) isn't committed either. Locally it sits next to this file; an
// EAS build gets it from the file variable GOOGLE_SERVICES_JSON (eas env:create --type file, see README).
module.exports = ({ config }) => ({
  ...config,
  android: {
    ...config.android,
    googleServicesFile: process.env.GOOGLE_SERVICES_JSON || config.android?.googleServicesFile,
    config: {
      ...config.android?.config,
      googleMaps: { apiKey: process.env.GOOGLE_MAPS_ANDROID_API_KEY || config.android?.config?.googleMaps?.apiKey || '' },
    },
  },
});
