# CS262-SoftwareEngineering-TeamG
A product in development for CS 262 - Software Engineering
<br><br>[Link to Team Contract](https://github.com/tpv8/CS262-SoftwareEngineering-TeamG/blob/7d60b9f4ccc204b4507acd7b96c3cf4adaec68c4/TEAM_CONTRACT.md)

<br><br>**Group Members**:
- Joshua Rogan
- Josh Julian
- Faith Liz Nsengiyumva
- Ty Veldhouse
- Jonathan Barrantes Segovia

<br>
Vision statement
<br>
CalvinFinder is for anyone visiting or navigating Calvin University who needs an easier way to find classes, buildings, and points of interest. CalvinFinder is a mobile app that makes exploring campus more convenient by helping users locate places both inside and outside buildings. Unlike previous attempts at campus navigation apps, our product combines classroom locations with points of interest such as vending machines, printers, and more, all in one accessible platform.

## Client

The client app (Calvin Finder, an Expo / React Native prototype) lives in [client/](client/).
See [client/README.md](client/README.md) for setup, screens, and testing instructions.

### Quickstart

From the repository root, you can run:

```bash
# Start the Expo development server
npm start

# Run the test suite
npm test

# Run linting
npm run lint
```

Or navigate directly into the `client/` folder:

```bash
cd client
npm install
npx expo start
```

## Server and database

The Express API lives in [server/](server/) and reads campus data from the Supabase
database in [supabase/](supabase/). See [server/README.md](server/README.md) for setup
(Docker, `npx supabase start`, and `server/.env`) and
[supabase/README.md](supabase/README.md) for the schema and seed data.
## Running on a phone

Before starting the API for the first time (or after a clean checkout), install
its dependencies from the lockfile (or just do it in the server directory):

```bash
npm ci --prefix server
```

Start the Express API and Expo as usual:

1. Run `npm start --prefix server` from the repository root.
2. Run `npm start` from the repository root and scan the QR code with Expo Go.

In Expo Go, API requests use the same Metro endpoint that serves the app.
Metro forwards `/api/v1` requests to the local Express server on port 3000, so
the phone does not need direct access to port 3000. This also works on campus
Wi-Fi when the phone can load the project in Expo Go.

For a quick health check, open `http://<laptop-ip>:8081/api/v1/health` on the
phone while Metro is running; it should return `{"status":"ok"}`. The Express
server must be running on the same computer as Metro.

To use a separately hosted API instead, set `EXPO_PUBLIC_API_URL` in
`client/.env.local` (see [client/.env.example](client/.env.example)) and restart
Expo.

**Android emulator:** works without setup. If Metro runs with `--localhost`,
the app uses `10.0.2.2`, the emulator's address for your laptop.

**iOS simulator:** works without setup; it shares your laptop's network.

**Firewall prompts:** the first time the server starts, Windows (Windows
Defender Firewall) or macOS may ask whether to allow incoming connections for
Node.js. Allow it on private networks, or the phone will be blocked. If you
dismissed the prompt, allow Node.js in the firewall settings.

## User Stories
User stories and software requirements specification can be accessed as pdfs in /docs
