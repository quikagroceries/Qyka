# Qyka Rider (Expo)

The rider's app: collect a paid order at the market hub, ride it to the customer, and hand it over with their code.
Split out of `../quika_mobile`, which is now the app for customers and agents. Like `../qyka_shopkeeper` (Qyka Hub), it is
a copy: the apps no longer share code, so a design change in one has to be made in the others by hand.

## Run it

`npm install`, then `npx expo start --clear`, and open it in a development build.
The backend address comes from `EXPO_PUBLIC_API_URL` (`.env.local` in development, `eas.json` for builds).

## Sign-in

Phone or email, then a one-time code. Signing in never starts an application by itself: riders (and people who have
applied to ride) land on their dashboard; anyone else, including someone brand new, sees "Qyka Rider is for riders" with an
Apply to ride button.

## Layout

- `src/app/sign-in.tsx`: the only signed-out screen.
- `src/app/(app)/index.tsx`: sends riders and applicants to the rider dashboard; everyone else sees "this app is for riders".
- `src/app/(app)/rider`: the Jobs, Earnings and Account tabs (locked while an application is waiting).
- `src/app/(app)/apply.tsx`: the rider registration.
- `src/app/(app)/notifications.tsx`, `payouts.tsx`: opened from the header, Account and Earnings.
- `src/lib/home.ts`: who lands where. `src/components`, `src/lib`: copies of the shared pieces from `quika_mobile`.

## Identity

- Name **Qyka Rider**, iOS bundle id and Android package `com.qyka.rider`, link scheme `qykarider://`.
- It needs its own EAS project: run `npx eas-cli@latest init` once in this folder (it adds the project id to `app.json`).

## Firebase (push on Android)

`google-services.json` here is a copy of the main app's and only lists `com.qyka.app`. Add an Android app with the package
`com.qyka.rider` in the Firebase console (project `qyka-c9d7f`), download the new file, put it next to `app.json`, and store
it in EAS as a file variable:

```
npx eas-cli@latest env:create --name GOOGLE_SERVICES_JSON --type file --value ./google-services.json \
  --visibility secret --environment development --environment preview --environment production
```
