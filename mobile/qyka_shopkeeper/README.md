# Qyka Hub (Expo)

The shopkeeper's app: the person at a market hub who receives agents' orders and hands them to riders.
Split out of `../quika_mobile`, which is now the app for customers, agents and riders.

## Run it

`npm install`, then `npx expo start --clear`, and open it in Expo Go or a development build.
The backend address comes from `EXPO_PUBLIC_API_URL` (`.env.local` in development, `eas.json` for builds).

## Sign-in

Phone or email, then a one-time code. There is no sign-up: hub accounts are set up by Qyka.
Someone signed in without a hub is told to use the Qyka app instead.

## Layout

- `src/app/sign-in.tsx`: the only signed-out screen.
- `src/app/(app)/shopkeeper`: the Hub, Earnings and Account tabs, and an order's page.
- `src/app/(app)/notifications.tsx`, `payouts.tsx`: opened from the header, Account and Earnings.
- `src/lib/session.tsx`, `src/lib/home.ts`: who is signed in, and whether the hub is open or paused.
- `src/components`, `src/lib`: copies of the shared pieces from `quika_mobile`. The two apps no longer share code.

## Firebase (push on Android)

`google-services.json` is not committed (it's in `.gitignore`). Get it from the Firebase console (project
`qyka-c9d7f` › Project settings › Your apps) and put it next to `app.json`. EAS builds don't see ignored files, so
it's also stored in EAS as a file variable, once per app (and again whenever the file changes):

```
npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
  --visibility secret --environment development --environment preview --environment production
```
