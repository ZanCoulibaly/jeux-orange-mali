@echo off
rem Test local : base de test Firebase (emulateur) + site sur http://localhost:5000 (aucune donnee envoyee en ligne)
cd /d "%~dp0"
set SITE_URL=http://localhost:5000
node build.js || goto :eof
rem firebase-tools 13 : compatible Java 11 a 17 (les versions recentes exigent Java 21)
start "Base de test" cmd /c npx -y firebase-tools@13.35.1 emulators:start --only firestore,auth --project jeux-orange-mali --import=./emulator-data --export-on-exit
start "" http://localhost:5000/memoire
call npx -y wrangler pages dev dist --port 5000
pause
